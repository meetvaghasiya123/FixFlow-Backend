import mongoose from "mongoose";

import SupplierInvoice from "../models/SupplierInvoice.js";
import VendorPayment from "../models/VendorPayment.js";
import VendorPaymentCounter from "../models/VendorPaymentCounter.js";
import PurchaseOrder from "../models/PurchaseOrder.js";
import Vendor from "../models/Vendor.js";

import AppError from "../utils/AppError.js";

const fail = (message, statusCode, code) => {
  throw new AppError(message, { statusCode, code });
};

const roundMoney = (value) => Math.round((value + Number.EPSILON) * 100) / 100;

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

const getInvoice = async (companyId, invoiceId, session) => {
  const invoice = await SupplierInvoice.findOne({
    _id: invoiceId,
    company: companyId,
  }).session(session || null);

  if (!invoice) {
    fail("Supplier invoice was not found.", 404, "SUPPLIER_INVOICE_NOT_FOUND");
  }

  return invoice;
};

const nextPaymentNumber = async (companyId, session) => {
  const counter = await VendorPaymentCounter.findOneAndUpdate(
    { company: companyId },
    { $inc: { sequence: 1 } },
    { new: true, upsert: true, session },
  );

  return `VP-${String(counter.sequence).padStart(6, "0")}`;
};

// ---------------- Create invoice ----------------

export const createSupplierInvoice = async ({ companyId, userId, data }) => {
  try {
    return await runTransaction(async (session) => {
      const [vendor, order] = await Promise.all([
        Vendor.findOne({
          _id: data.vendorId,
          company: companyId,
          status: "ACTIVE",
        }).session(session),

        PurchaseOrder.findOne({
          _id: data.purchaseOrderId,
          company: companyId,
        }).session(session),
      ]);

      if (!vendor) {
        fail("Active vendor was not found.", 404, "VENDOR_NOT_FOUND");
      }

      if (!order || String(order.vendor) !== String(vendor._id)) {
        fail(
          "Purchase order does not belong to this vendor and company.",
          400,
          "PURCHASE_ORDER_VENDOR_MISMATCH",
        );
      }

      if (
        !["ORDERED", "PARTIALLY_RECEIVED", "RECEIVED"].includes(order.status)
      ) {
        fail(
          "An invoice can only be created for an ordered purchase order.",
          409,
          "PURCHASE_ORDER_NOT_INVOICABLE",
        );
      }

      const orderLines = new Map(
        order.items.map((line) => [String(line._id), line]),
      );

      const existingInvoices = await SupplierInvoice.find({
        company: companyId,
        purchaseOrder: order._id,
        status: { $ne: "VOID" },
      })
        .select("lines status")
        .session(session)
        .lean();

      const alreadyInvoiced = new Map();

      for (const invoice of existingInvoices) {
        for (const line of invoice.lines) {
          const key = String(line.purchaseOrderLineId);
          alreadyInvoiced.set(
            key,
            (alreadyInvoiced.get(key) || 0) + line.quantity,
          );
        }
      }

      const invoiceLines = data.lines.map((input) => {
        const orderLine = orderLines.get(String(input.purchaseOrderLineId));

        if (!orderLine) {
          fail(
            "An invoice line does not belong to this purchase order.",
            400,
            "PURCHASE_ORDER_LINE_INVALID",
          );
        }

        const received = Number(orderLine.receivedQuantity || 0);
        const invoiced = alreadyInvoiced.get(String(orderLine._id)) || 0;
        const availableToInvoice = received - invoiced;

        if (input.quantity > availableToInvoice + 1e-9) {
          fail(
            `Invoice quantity exceeds the received, uninvoiced quantity for ${orderLine.sku}.`,
            409,
            "INVOICE_QUANTITY_EXCEEDS_RECEIVED",
          );
        }

        const unitCost = roundMoney(input.unitCost);
        const lineTotal = roundMoney(input.quantity * unitCost);

        if (!Number.isFinite(lineTotal)) {
          fail("Invoice amount is invalid.", 400, "INVALID_INVOICE_AMOUNT");
        }

        return {
          purchaseOrderLineId: orderLine._id,
          item: orderLine.item,
          sku: orderLine.sku,
          itemName: orderLine.itemName,
          quantity: input.quantity,
          unitCost,
          lineTotal,
        };
      });

      const subtotal = roundMoney(
        invoiceLines.reduce((sum, line) => sum + line.lineTotal, 0),
      );
      const taxAmount = roundMoney(data.taxAmount || 0);
      const shippingAmount = roundMoney(data.shippingAmount || 0);
      const totalAmount = roundMoney(subtotal + taxAmount + shippingAmount);

      if (
        ![subtotal, taxAmount, shippingAmount, totalAmount].every(
          Number.isFinite,
        )
      ) {
        fail("Invoice amount is invalid.", 400, "INVALID_INVOICE_AMOUNT");
      }

      const invoiceDate = new Date(data.invoiceDate);
      const dueDate = new Date(data.dueDate);

      if (
        Number.isNaN(invoiceDate.getTime()) ||
        Number.isNaN(dueDate.getTime()) ||
        dueDate < invoiceDate
      ) {
        fail("Invoice dates are invalid.", 400, "INVALID_INVOICE_DATES");
      }

      const [invoice] = await SupplierInvoice.create(
        [
          {
            company: companyId,
            vendor: vendor._id,
            purchaseOrder: order._id,
            invoiceNumber: data.invoiceNumber.trim(),
            currency: order.currency || "INR",
            invoiceDate,
            dueDate,
            lines: invoiceLines,
            subtotal,
            taxAmount,
            shippingAmount,
            totalAmount,
            amountPaid: 0,
            balanceDue: totalAmount,
            status: "DRAFT",
            notes: data.notes || "",
            createdBy: userId,
            updatedBy: userId,
          },
        ],
        { session },
      );

      return invoice;
    });
  } catch (error) {
    if (error?.code === 11000) {
      fail(
        "This supplier invoice number already exists for this vendor.",
        409,
        "SUPPLIER_INVOICE_NUMBER_EXISTS",
      );
    }

    throw error;
  }
};

// ---------------- List and retrieve ----------------

export const listSupplierInvoices = async ({ companyId, query }) => {
  const { page, limit, status, vendorId, purchaseOrderId, overdueOnly } = query;

  const filter = { company: companyId };

  if (status) filter.status = status;
  if (vendorId) filter.vendor = vendorId;
  if (purchaseOrderId) filter.purchaseOrder = purchaseOrderId;

  if (overdueOnly === "true") {
    filter.status = { $in: ["POSTED", "PARTIALLY_PAID"] };
    filter.dueDate = { $lt: new Date() };
    filter.balanceDue = { $gt: 0 };
  }

  const [invoices, total] = await Promise.all([
    SupplierInvoice.find(filter)
      .sort({ dueDate: 1, _id: 1 })
      .skip((page - 1) * limit)
      .limit(limit)
      .populate("vendor", "name code")
      .populate("purchaseOrder", "orderNumber")
      .lean(),
    SupplierInvoice.countDocuments(filter),
  ]);

  return {
    invoices,
    pagination: {
      page,
      limit,
      total,
      totalPages: Math.ceil(total / limit),
    },
  };
};

export const getSupplierInvoice = async ({ companyId, invoiceId }) => {
  const invoice = await SupplierInvoice.findOne({
    _id: invoiceId,
    company: companyId,
  })
    .populate("vendor", "name code email phone")
    .populate("purchaseOrder", "orderNumber status")
    .populate("createdBy", "fullName email")
    .populate("postedBy", "fullName email")
    .lean();

  if (!invoice) {
    fail("Supplier invoice was not found.", 404, "SUPPLIER_INVOICE_NOT_FOUND");
  }

  return invoice;
};

// ---------------- Post and void ----------------

export const postSupplierInvoice = async ({ companyId, userId, invoiceId }) => {
  return runTransaction(async (session) => {
    const invoice = await getInvoice(companyId, invoiceId, session);

    if (invoice.status !== "DRAFT") {
      fail(
        "Only draft invoices can be posted.",
        409,
        "SUPPLIER_INVOICE_INVALID_TRANSITION",
      );
    }

    invoice.status = invoice.totalAmount === 0 ? "PAID" : "POSTED";
    invoice.postedBy = userId;
    invoice.postedAt = new Date();
    invoice.updatedBy = userId;

    await invoice.save({ session });

    return invoice;
  });
};

export const voidSupplierInvoice = async ({
  companyId,
  userId,
  invoiceId,
  reason,
}) => {
  return runTransaction(async (session) => {
    const invoice = await getInvoice(companyId, invoiceId, session);

    if (invoice.status !== "DRAFT" && invoice.amountPaid > 0) {
      fail(
        "An invoice with recorded payments cannot be voided. Reconcile the payments first.",
        409,
        "INVOICE_HAS_PAYMENTS",
      );
    }

    if (!["DRAFT", "POSTED"].includes(invoice.status)) {
      fail(
        "This invoice cannot be voided in its current state.",
        409,
        "SUPPLIER_INVOICE_INVALID_TRANSITION",
      );
    }

    invoice.status = "VOID";
    invoice.voidedBy = userId;
    invoice.voidedAt = new Date();
    invoice.voidReason = reason;
    invoice.updatedBy = userId;

    await invoice.save({ session });

    return invoice;
  });
};

// ---------------- Payments ----------------

export const recordVendorPayment = async ({
  companyId,
  userId,
  invoiceId,
  data,
}) => {
  try {
    return await runTransaction(async (session) => {
      const invoice = await getInvoice(companyId, invoiceId, session);

      if (!["POSTED", "PARTIALLY_PAID"].includes(invoice.status)) {
        fail(
          "Payments can only be recorded against posted, unpaid invoices.",
          409,
          "SUPPLIER_INVOICE_NOT_PAYABLE",
        );
      }

      const amount = roundMoney(data.amount);
      const balanceDue = roundMoney(invoice.totalAmount - invoice.amountPaid);

      if (!Number.isFinite(amount) || amount <= 0) {
        fail("Payment amount is invalid.", 400, "INVALID_PAYMENT_AMOUNT");
      }

      if (amount > balanceDue + 1e-9) {
        fail(
          "Payment exceeds the outstanding invoice balance.",
          409,
          "PAYMENT_EXCEEDS_BALANCE",
        );
      }

      const paymentNumber = await nextPaymentNumber(companyId, session);

      const [payment] = await VendorPayment.create(
        [
          {
            company: companyId,
            paymentNumber,
            invoice: invoice._id,
            vendor: invoice.vendor,
            amount,
            currency: invoice.currency,
            method: data.method,
            reference: data.reference || "",
            paidAt: new Date(data.paidAt),
            notes: data.notes || "",
            recordedBy: userId,
          },
        ],
        { session },
      );

      invoice.amountPaid = roundMoney(invoice.amountPaid + amount);
      invoice.balanceDue = roundMoney(invoice.totalAmount - invoice.amountPaid);
      invoice.status = invoice.balanceDue <= 0 ? "PAID" : "PARTIALLY_PAID";
      invoice.updatedBy = userId;

      await invoice.save({ session });

      return { payment, invoice };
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

export const listInvoicePayments = async ({ companyId, invoiceId, query }) => {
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
    invoice: invoice._id,
  };

  const [payments, total] = await Promise.all([
    VendorPayment.find(filter)
      .sort({ paidAt: -1, _id: -1 })
      .skip((query.page - 1) * query.limit)
      .limit(query.limit)
      .populate("recordedBy", "fullName email")
      .lean(),
    VendorPayment.countDocuments(filter),
  ]);

  return {
    invoice,
    payments,
    pagination: {
      page: query.page,
      limit: query.limit,
      total,
      totalPages: Math.ceil(total / query.limit),
    },
  };
};
