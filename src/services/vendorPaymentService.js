import mongoose from "mongoose";

import SupplierInvoice from "../models/SupplierInvoice.js";
import VendorPayment from "../models/VendorPayment.js";
import VendorPaymentCounter from "../models/VendorPaymentCounter.js";
import Vendor from "../models/Vendor.js";

import AppError from "../utils/AppError.js";

const MONEY_TOLERANCE = 0.001;

const fail = (message, statusCode, code) => {
  throw new AppError(message, { statusCode, code });
};

const roundMoney = (value) =>
  Math.round((Number(value) + Number.EPSILON) * 100) / 100;

const toId = (value) => String(value);

const runTransaction = async (callback) => {
  const session = await mongoose.startSession();

  try {
    let result;

    await session.withTransaction(async () => {
      result = await callback(session);
    });

    return result;
  } finally {
    await session.endSession();
  }
};

const assertObjectId = (value, fieldName) => {
  if (!mongoose.isValidObjectId(value)) {
    fail(`Invalid ${fieldName}.`, 400, "INVALID_ID");
  }
};

const assertUserId = (userId) => {
  assertObjectId(userId, "user ID");
};

const getInvoice = async (companyId, invoiceId, session) => {
  assertObjectId(invoiceId, "invoice ID");

  let query = SupplierInvoice.findOne({
    _id: invoiceId,
    company: companyId,
  });

  if (session) {
    query = query.session(session);
  }

  const invoice = await query;

  if (!invoice) {
    fail("Supplier invoice was not found.", 404, "SUPPLIER_INVOICE_NOT_FOUND");
  }

  return invoice;
};

const nextPaymentNumber = async (companyId, session) => {
  const counter = await VendorPaymentCounter.findOneAndUpdate(
    { company: companyId },
    { $inc: { sequence: 1 } },
    {
      new: true,
      upsert: true,
      session,
      setDefaultsOnInsert: true,
    },
  );

  if (!counter || !Number.isSafeInteger(counter.sequence)) {
    fail(
      "Could not generate a valid vendor payment number.",
      500,
      "VENDOR_PAYMENT_COUNTER_ERROR",
    );
  }

  return `VP-${String(counter.sequence).padStart(6, "0")}`;
};

const assertValidPaymentDate = (value) => {
  if (!value) {
    fail("Payment date is required.", 400, "INVALID_PAYMENT_DATE");
  }

  const paidAt = new Date(value);

  if (Number.isNaN(paidAt.getTime())) {
    fail("Payment date is invalid.", 400, "INVALID_PAYMENT_DATE");
  }

  if (paidAt.getTime() > Date.now()) {
    fail(
      "Payment date cannot be in the future.",
      400,
      "PAYMENT_DATE_IN_FUTURE",
    );
  }

  return paidAt;
};

const assertValidAmount = (value, fieldName) => {
  const amount = Number(value);

  if (
    value === null ||
    value === undefined ||
    value === "" ||
    !Number.isFinite(amount) ||
    amount <= 0 ||
    Math.abs(amount * 100 - Math.round(amount * 100)) > 1e-7
  ) {
    fail(
      `${fieldName} must be a positive amount with at most two decimal places.`,
      400,
      "INVALID_PAYMENT_AMOUNT",
    );
  }

  return roundMoney(amount);
};

const getInvoiceStatus = (amountPaid, totalAmount) => {
  const balanceDue = roundMoney(totalAmount - amountPaid);

  if (balanceDue <= 0) return "PAID";
  if (amountPaid > 0) return "PARTIALLY_PAID";

  return "POSTED";
};

// Validate the stored financial values before modifying an invoice.
const assertInvoiceBalances = (invoice) => {
  const totalAmount = Number(invoice.totalAmount);
  const amountPaid = Number(invoice.amountPaid);
  const balanceDue = Number(invoice.balanceDue);

  if (
    !Number.isFinite(totalAmount) ||
    !Number.isFinite(amountPaid) ||
    !Number.isFinite(balanceDue) ||
    totalAmount < 0 ||
    amountPaid < 0 ||
    balanceDue < 0 ||
    amountPaid > totalAmount + MONEY_TOLERANCE
  ) {
    fail(
      `Financial values are invalid for invoice ${invoice.invoiceNumber}. Reconcile the invoice first.`,
      409,
      "INVOICE_BALANCE_INCONSISTENT",
    );
  }

  const expectedBalance = roundMoney(totalAmount - amountPaid);

  if (Math.abs(expectedBalance - balanceDue) > MONEY_TOLERANCE) {
    fail(
      `The stored balance does not match the paid amount for invoice ${invoice.invoiceNumber}. Reconcile the invoice first.`,
      409,
      "INVOICE_BALANCE_INCONSISTENT",
    );
  }
};

// ---------------- Record payment ----------------

export const recordVendorPayment = async ({ companyId, userId, data }) => {
  assertObjectId(companyId, "company ID");
  assertUserId(userId);

  if (
    !data ||
    !Array.isArray(data.allocations) ||
    data.allocations.length === 0
  ) {
    fail(
      "At least one invoice allocation is required.",
      400,
      "PAYMENT_ALLOCATIONS_REQUIRED",
    );
  }

  const amount = assertValidAmount(data.amount, "Payment amount");
  const paidAt = assertValidPaymentDate(data.paidAt);

  const allowedMethods = [
    "BANK_TRANSFER",
    "UPI",
    "CHEQUE",
    "CASH",
    "CARD",
    "OTHER",
  ];

  if (!allowedMethods.includes(data.method)) {
    fail("Payment method is invalid.", 400, "INVALID_PAYMENT_METHOD");
  }

  const allocations = data.allocations.map((allocation) => {
    if (!allocation || typeof allocation !== "object") {
      fail(
        "Each invoice allocation must be an object.",
        400,
        "INVALID_PAYMENT_ALLOCATION",
      );
    }

    return {
      invoiceId: allocation.invoiceId,
      amount: assertValidAmount(allocation.amount, "Allocation amount"),
    };
  });

  for (const allocation of allocations) {
    assertObjectId(allocation.invoiceId, "invoice ID");
  }

  const invoiceIds = allocations.map((item) => toId(item.invoiceId));

  if (new Set(invoiceIds).size !== invoiceIds.length) {
    fail(
      "Each invoice can only appear once in a payment.",
      400,
      "DUPLICATE_INVOICE_ALLOCATION",
    );
  }

  const allocatedAmount = roundMoney(
    allocations.reduce((sum, item) => sum + item.amount, 0),
  );

  // This version does not support unallocated vendor credits or advances.
  if (Math.abs(allocatedAmount - amount) > MONEY_TOLERANCE) {
    fail(
      "The payment amount must equal the total invoice allocations.",
      400,
      "PAYMENT_ALLOCATION_MISMATCH",
    );
  }

  try {
    return await runTransaction(async (session) => {
      const invoices = await SupplierInvoice.find({
        _id: { $in: allocations.map((item) => item.invoiceId) },
        company: companyId,
      }).session(session);

      if (invoices.length !== allocations.length) {
        fail(
          "One or more supplier invoices were not found in this company.",
          404,
          "SUPPLIER_INVOICE_NOT_FOUND",
        );
      }

      const invoiceMap = new Map(
        invoices.map((invoice) => [toId(invoice._id), invoice]),
      );

      const firstInvoice = invoices[0];
      const vendorId = toId(firstInvoice.vendor);
      const currency = firstInvoice.currency;

      const vendor = await Vendor.findOne({
        _id: firstInvoice.vendor,
        company: companyId,
        status: "ACTIVE",
      }).session(session);

      if (!vendor) {
        fail("Active vendor was not found.", 404, "VENDOR_NOT_FOUND");
      }

      const paymentAllocations = [];

      for (const allocation of allocations) {
        const invoice = invoiceMap.get(toId(allocation.invoiceId));

        if (
          toId(invoice.vendor) !== vendorId ||
          invoice.currency !== currency
        ) {
          fail(
            "All invoices in one payment must belong to the same vendor and currency.",
            409,
            "PAYMENT_VENDOR_OR_CURRENCY_MISMATCH",
          );
        }

        if (!["POSTED", "PARTIALLY_PAID"].includes(invoice.status)) {
          fail(
            "Payments can only be allocated to posted, unpaid invoices.",
            409,
            "SUPPLIER_INVOICE_NOT_PAYABLE",
          );
        }

        assertInvoiceBalances(invoice);

        const balanceDue = roundMoney(invoice.totalAmount - invoice.amountPaid);

        if (
          balanceDue <= 0 ||
          allocation.amount > balanceDue + MONEY_TOLERANCE
        ) {
          fail(
            `Allocation exceeds the outstanding balance for invoice ${invoice.invoiceNumber}.`,
            409,
            "PAYMENT_EXCEEDS_BALANCE",
          );
        }

        paymentAllocations.push({
          invoice: invoice._id,
          amount: allocation.amount,
        });

        invoice.amountPaid = roundMoney(invoice.amountPaid + allocation.amount);

        // Avoid tiny floating-point discrepancies at full payment.
        if (
          Math.abs(invoice.totalAmount - invoice.amountPaid) <= MONEY_TOLERANCE
        ) {
          invoice.amountPaid = roundMoney(invoice.totalAmount);
        }

        invoice.balanceDue = roundMoney(
          invoice.totalAmount - invoice.amountPaid,
        );
        invoice.status = getInvoiceStatus(
          invoice.amountPaid,
          invoice.totalAmount,
        );
        invoice.updatedBy = userId;

        await invoice.save({ session });
      }

      const paymentNumber = await nextPaymentNumber(companyId, session);

      const [payment] = await VendorPayment.create(
        [
          {
            company: companyId,
            paymentNumber,
            vendor: firstInvoice.vendor,
            amount,
            currency,
            method: data.method,
            reference: data.reference || "",
            paidAt,
            allocations: paymentAllocations,
            notes: data.notes || "",
            status: "RECORDED",
            recordedBy: userId,
          },
        ],
        { session },
      );

      return {
        payment,
        invoices,
        allocatedAmount,
        unallocatedAmount: 0,
      };
    });
  } catch (error) {
    if (error?.code === 11000) {
      fail(
        "A payment number conflict occurred. Please retry.",
        409,
        "VENDOR_PAYMENT_NUMBER_CONFLICT",
      );
    }

    throw error;
  }
};

// ---------------- List payments for an invoice ----------------

export const listInvoicePayments = async ({ companyId, invoiceId, query }) => {
  assertObjectId(companyId, "company ID");
  assertObjectId(invoiceId, "invoice ID");

  const invoice = await SupplierInvoice.findOne({
    _id: invoiceId,
    company: companyId,
  })
    .select(
      "_id invoiceNumber vendor totalAmount amountPaid balanceDue currency status",
    )
    .lean();

  if (!invoice) {
    fail("Supplier invoice was not found.", 404, "SUPPLIER_INVOICE_NOT_FOUND");
  }

  const filter = {
    company: companyId,
    "allocations.invoice": invoice._id,
  };

  const page = Math.max(1, Number(query?.page) || 1);
  const limit = Math.min(100, Math.max(1, Number(query?.limit) || 20));

  const [payments, total] = await Promise.all([
    VendorPayment.find(filter)
      .sort({ paidAt: -1, _id: -1 })
      .skip((page - 1) * limit)
      .limit(limit)
      .populate("recordedBy", "fullName email")
      .populate("voidedBy", "fullName email")
      .lean(),

    VendorPayment.countDocuments(filter),
  ]);

  return {
    invoice,
    payments,
    pagination: {
      page,
      limit,
      total,
      totalPages: Math.ceil(total / limit),
    },
  };
};

// ---------------- List vendor payments ----------------

export const listVendorPayments = async ({ companyId, query }) => {
  assertObjectId(companyId, "company ID");

  const page = Math.max(1, Number(query?.page) || 1);
  const limit = Math.min(100, Math.max(1, Number(query?.limit) || 20));

  const filter = { company: companyId };

  if (query?.vendorId) {
    assertObjectId(query.vendorId, "vendor ID");
    filter.vendor = query.vendorId;
  }

  if (query?.status) {
    if (!["RECORDED", "VOID"].includes(query.status)) {
      fail("Payment status is invalid.", 400, "INVALID_PAYMENT_STATUS");
    }

    filter.status = query.status;
  }

  const [payments, total] = await Promise.all([
    VendorPayment.find(filter)
      .sort({ paidAt: -1, _id: -1 })
      .skip((page - 1) * limit)
      .limit(limit)
      .populate("vendor", "name code")
      .populate("allocations.invoice", "invoiceNumber status")
      .populate("recordedBy", "fullName email")
      .populate("voidedBy", "fullName email")
      .lean(),

    VendorPayment.countDocuments(filter),
  ]);

  return {
    payments,
    pagination: {
      page,
      limit,
      total,
      totalPages: Math.ceil(total / limit),
    },
  };
};

// ---------------- Retrieve one payment ----------------

export const getVendorPayment = async ({ companyId, paymentId }) => {
  assertObjectId(companyId, "company ID");
  assertObjectId(paymentId, "payment ID");

  const payment = await VendorPayment.findOne({
    _id: paymentId,
    company: companyId,
  })
    .populate("vendor", "name code")
    .populate(
      "allocations.invoice",
      "invoiceNumber totalAmount amountPaid balanceDue status",
    )
    .populate("recordedBy", "fullName email")
    .populate("voidedBy", "fullName email")
    .lean();

  if (!payment) {
    fail("Vendor payment was not found.", 404, "VENDOR_PAYMENT_NOT_FOUND");
  }

  return payment;
};

// ---------------- Void payment ----------------

export const voidVendorPayment = async ({
  companyId,
  userId,
  paymentId,
  reason,
}) => {
  assertObjectId(companyId, "company ID");
  assertUserId(userId);
  assertObjectId(paymentId, "payment ID");

  const cleanReason = String(reason || "").trim();

  if (!cleanReason) {
    fail(
      "A reason is required to void a vendor payment.",
      400,
      "PAYMENT_VOID_REASON_REQUIRED",
    );
  }

  if (cleanReason.length > 1000) {
    fail(
      "Payment void reason cannot exceed 1000 characters.",
      400,
      "INVALID_PAYMENT_VOID_REASON",
    );
  }

  return runTransaction(async (session) => {
    const payment = await VendorPayment.findOne({
      _id: paymentId,
      company: companyId,
    }).session(session);

    if (!payment) {
      fail("Vendor payment was not found.", 404, "VENDOR_PAYMENT_NOT_FOUND");
    }

    if (payment.status !== "RECORDED") {
      fail(
        "Only recorded payments can be voided.",
        409,
        "VENDOR_PAYMENT_INVALID_TRANSITION",
      );
    }

    for (const allocation of payment.allocations) {
      const invoice = await SupplierInvoice.findOne({
        _id: allocation.invoice,
        company: companyId,
      }).session(session);

      if (!invoice) {
        fail(
          "An allocated supplier invoice could not be found.",
          409,
          "PAYMENT_INVOICE_MISSING",
        );
      }

      if (invoice.status === "VOID") {
        fail(
          "A payment allocated to a voided invoice cannot be reversed automatically. Reconcile the invoice first.",
          409,
          "PAYMENT_ALLOCATED_TO_VOID_INVOICE",
        );
      }

      assertInvoiceBalances(invoice);

      const amountPaid = roundMoney(invoice.amountPaid);
      const allocationAmount = roundMoney(allocation.amount);

      if (amountPaid + MONEY_TOLERANCE < allocationAmount) {
        fail(
          "Invoice payment totals are inconsistent. Reconcile before voiding this payment.",
          409,
          "INVOICE_PAYMENT_TOTAL_MISMATCH",
        );
      }

      invoice.amountPaid = roundMoney(amountPaid - allocationAmount);

      if (Math.abs(invoice.amountPaid) <= MONEY_TOLERANCE) {
        invoice.amountPaid = 0;
      }

      invoice.balanceDue = roundMoney(invoice.totalAmount - invoice.amountPaid);

      if (
        invoice.amountPaid < 0 ||
        invoice.balanceDue < 0 ||
        invoice.amountPaid > invoice.totalAmount + MONEY_TOLERANCE
      ) {
        fail(
          "Invoice balances are inconsistent. Reconcile before voiding this payment.",
          409,
          "INVOICE_BALANCE_INCONSISTENT",
        );
      }

      invoice.status = getInvoiceStatus(
        invoice.amountPaid,
        invoice.totalAmount,
      );
      invoice.updatedBy = userId;

      await invoice.save({ session });
    }

    payment.status = "VOID";
    payment.voidedBy = userId;
    payment.voidedAt = new Date();
    payment.voidReason = cleanReason;

    await payment.save({ session });

    return payment;
  });
};
