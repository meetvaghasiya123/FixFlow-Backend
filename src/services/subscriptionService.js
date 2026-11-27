import mongoose from "mongoose";

import { env } from "../config/env.js";

import SubscriptionPlan from "../models/SubscriptionPlan.js";
import CompanySubscription from "../models/CompanySubscription.js";
import BillingInvoice from "../models/BillingInvoice.js";
import Company from "../models/Company.js";

import AppError from "../utils/AppError.js";

import {
  createRazorpayOrder,
  verifyCheckoutSignature,
  fetchRazorpayPayment,
} from "./razorpayService.js";

const fail = (message, statusCode = 400, code = "BAD_REQUEST") => {
  throw new AppError(message, { statusCode, code });
};

const requireObjectId = (value, fieldName) => {
  if (!value || !mongoose.isValidObjectId(value)) {
    fail(`A valid ${fieldName} is required.`, 400, "INVALID_OBJECT_ID");
  }

  return new mongoose.Types.ObjectId(value);
};

const requireCompany = (companyId) => {
  return requireObjectId(companyId, "company ID");
};

const getKeyId = () => {
  if (!env.RAZORPAY_KEY_ID) {
    fail("Razorpay is not configured.", 503, "PAYMENT_PROVIDER_NOT_CONFIGURED");
  }

  return env.RAZORPAY_KEY_ID;
};

const addBillingPeriod = (date, interval) => {
  const result = new Date(date);

  if (Number.isNaN(result.getTime())) {
    fail("A valid billing date is required.", 400, "INVALID_BILLING_DATE");
  }

  if (interval === "MONTHLY") {
    const originalDay = result.getDate();

    result.setDate(1);
    result.setMonth(result.getMonth() + 1);

    const lastDayOfTargetMonth = new Date(
      result.getFullYear(),
      result.getMonth() + 1,
      0,
    ).getDate();

    result.setDate(Math.min(originalDay, lastDayOfTargetMonth));

    return result;
  }

  if (interval === "YEARLY") {
    const originalMonth = result.getMonth();
    const originalDay = result.getDate();

    result.setDate(1);
    result.setFullYear(result.getFullYear() + 1);
    result.setMonth(originalMonth);

    const lastDayOfTargetMonth = new Date(
      result.getFullYear(),
      originalMonth + 1,
      0,
    ).getDate();

    result.setDate(Math.min(originalDay, lastDayOfTargetMonth));

    return result;
  }

  fail(
    "The subscription billing interval is invalid.",
    400,
    "INVALID_BILLING_INTERVAL",
  );
};

const assertCompanyCanPurchase = (company) => {
  if (!company) {
    fail("Company not found.", 404, "COMPANY_NOT_FOUND");
  }

  if (company.status !== "ACTIVE" || company.platformStatus === "SUSPENDED") {
    fail(
      "This company cannot purchase a subscription right now.",
      403,
      "COMPANY_NOT_ELIGIBLE",
    );
  }
};

const isCurrentSubscriptionPeriod = (subscription, invoice) => {
  if (!subscription?.currentPeriodStart || !invoice?.periodStart) {
    return false;
  }

  return (
    new Date(subscription.currentPeriodStart).getTime() ===
    new Date(invoice.periodStart).getTime()
  );
};

export const listActivePlans = async () => {
  return SubscriptionPlan.find({ isActive: true })
    .sort({ sortOrder: 1, pricePaise: 1 })
    .lean();
};

export const getCurrentSubscription = async ({ companyId }) => {
  const company = requireCompany(companyId);

  return CompanySubscription.findOne({ company }).populate("plan").lean();
};

export const createSubscriptionCheckout = async ({
  companyId,
  userId,
  planId,
}) => {
  const company = requireCompany(companyId);
  const user = requireObjectId(userId, "user ID");
  const planObjectId = requireObjectId(planId, "plan ID");

  const [companyRecord, plan] = await Promise.all([
    Company.findById(company).select("_id status platformStatus").lean(),
    SubscriptionPlan.findOne({
      _id: planObjectId,
      isActive: true,
    }).lean(),
  ]);

  assertCompanyCanPurchase(companyRecord);

  if (!plan) {
    fail(
      "The selected subscription plan is unavailable.",
      404,
      "PLAN_NOT_FOUND",
    );
  }

  if (
    !Number.isSafeInteger(plan.pricePaise) ||
    plan.pricePaise <= 0 ||
    plan.currency !== "INR"
  ) {
    fail(
      "The selected plan has an invalid payment configuration.",
      400,
      "INVALID_PLAN_PRICE",
    );
  }

  if (!["MONTHLY", "YEARLY"].includes(plan.billingInterval)) {
    fail(
      "The selected plan has an invalid billing interval.",
      400,
      "INVALID_BILLING_INTERVAL",
    );
  }

  const now = new Date();

  const existingSubscription = await CompanySubscription.findOne({
    company,
  }).lean();

  if (
    existingSubscription &&
    ["ACTIVE", "TRIALING"].includes(existingSubscription.status) &&
    existingSubscription.currentPeriodEnd &&
    new Date(existingSubscription.currentPeriodEnd) > now &&
    String(existingSubscription.plan) === String(plan._id)
  ) {
    fail(
      "This company already has an active subscription for the selected plan.",
      409,
      "SUBSCRIPTION_ALREADY_ACTIVE",
    );
  }

  // Do not create multiple known pending checkouts for one company.
  // Abandoned orders must be reconciled/expired before the customer retries.
  const pendingInvoice = await BillingInvoice.findOne({
    company,
    status: "PENDING",
  })
    .select("_id invoiceNumber createdAt")
    .lean();

  if (pendingInvoice) {
    fail(
      "A subscription checkout is already pending. Complete or reconcile that payment before starting another checkout.",
      409,
      "PENDING_CHECKOUT_EXISTS",
    );
  }

  const periodStart = now;
  const periodEnd = addBillingPeriod(periodStart, plan.billingInterval);

  const order = await createRazorpayOrder({
    amountPaise: plan.pricePaise,
    receipt: `FF-${company.toString().slice(-8)}-${Date.now()}`,
  });

  if (
    !order?.id ||
    order.amount !== plan.pricePaise ||
    order.currency !== "INR"
  ) {
    fail(
      "The payment provider returned an invalid order.",
      502,
      "INVALID_PAYMENT_ORDER",
    );
  }

  const session = await mongoose.startSession();

  let invoice;

  try {
    await session.withTransaction(async () => {
      // Recheck company and pending checkout inside the transaction to reduce
      // races between concurrent checkout requests.
      const freshCompany = await Company.findById(company)
        .select("_id status platformStatus")
        .session(session)
        .lean();

      assertCompanyCanPurchase(freshCompany);

      const concurrentPendingInvoice = await BillingInvoice.findOne({
        company,
        status: "PENDING",
      })
        .session(session)
        .lean();

      if (concurrentPendingInvoice) {
        fail(
          "A subscription checkout is already pending.",
          409,
          "PENDING_CHECKOUT_EXISTS",
        );
      }

      let subscription = await CompanySubscription.findOne({ company }).session(
        session,
      );

      // if (!subscription) {
      //   [subscription] = await CompanySubscription.create(
      //     [
      //       {
      //         company,
      //         plan: plan._id,
      //         status: "PAST_DUE",
      //         currentPeriodStart: periodStart,
      //         currentPeriodEnd: periodEnd,
      //       },
      //     ],
      //     { session },
      //   );
      // }
      if (!subscription) {
        [subscription] = await CompanySubscription.create(
          [
            {
              company,
              plan: plan._id,
              status: "PAST_DUE",
              provider: "RAZORPAY",
              currentPeriodStart: periodStart,
              currentPeriodEnd: periodEnd,
            },
          ],
          { session },
        );
      }

      const invoiceNumber = `FF-${order.id}`;

      [invoice] = await BillingInvoice.create(
        [
          {
            company,
            subscription: subscription._id,
            plan: plan._id,
            invoiceNumber,
            providerOrderId: order.id,
            planName: plan.name,
            amountPaise: plan.pricePaise,
            currency: "INR",
            status: "PENDING",
            periodStart,
            periodEnd,
          },
        ],
        { session },
      );
    });
  } finally {
    await session.endSession();
  }

  return {
    invoiceId: invoice._id,
    invoiceNumber: invoice.invoiceNumber,
    orderId: order.id,
    amount: order.amount,
    currency: order.currency,
    keyId: getKeyId(),
    plan: {
      id: plan._id,
      code: plan.code,
      name: plan.name,
      billingInterval: plan.billingInterval,
      pricePaise: plan.pricePaise,
      currency: plan.currency,
    },
  };
};

export const verifySubscriptionCheckout = async ({
  companyId,
  userId,
  planId,
  orderId,
  paymentId,
  signature,
}) => {
  const company = requireCompany(companyId);
  requireObjectId(userId, "user ID");

  const planObjectId = requireObjectId(planId, "plan ID");

  if (
    typeof orderId !== "string" ||
    !orderId.trim() ||
    orderId.length > 200 ||
    typeof paymentId !== "string" ||
    !paymentId.trim() ||
    paymentId.length > 200 ||
    typeof signature !== "string" ||
    !/^[a-f\d]{64}$/i.test(signature)
  ) {
    fail(
      "Valid Razorpay checkout details are required.",
      400,
      "INVALID_CHECKOUT_DETAILS",
    );
  }

  const normalizedOrderId = orderId.trim();
  const normalizedPaymentId = paymentId.trim();

  const signatureIsValid = verifyCheckoutSignature({
    orderId: normalizedOrderId,
    paymentId: normalizedPaymentId,
    signature,
  });

  if (!signatureIsValid) {
    fail(
      "The Razorpay checkout signature is invalid.",
      400,
      "INVALID_PAYMENT_SIGNATURE",
    );
  }

  const payment = await fetchRazorpayPayment(normalizedPaymentId);

  if (
    !payment ||
    payment.id !== normalizedPaymentId ||
    payment.order_id !== normalizedOrderId ||
    payment.currency !== "INR" ||
    payment.status !== "captured" ||
    !Number.isSafeInteger(payment.amount)
  ) {
    fail(
      "The payment could not be verified as captured.",
      400,
      "PAYMENT_NOT_CAPTURED",
    );
  }

  const session = await mongoose.startSession();

  let result;

  try {
    await session.withTransaction(async () => {
      const invoice = await BillingInvoice.findOne({
        company,
        providerOrderId: normalizedOrderId,
      }).session(session);

      if (!invoice) {
        fail(
          "The billing invoice for this checkout was not found.",
          404,
          "BILLING_INVOICE_NOT_FOUND",
        );
      }

      if (String(invoice.plan) !== String(planObjectId)) {
        fail(
          "The selected plan does not match the billing invoice.",
          409,
          "CHECKOUT_PLAN_MISMATCH",
        );
      }

      if (
        invoice.amountPaise !== payment.amount ||
        invoice.currency !== payment.currency
      ) {
        fail(
          "The payment amount or currency does not match the invoice.",
          409,
          "PAYMENT_AMOUNT_MISMATCH",
        );
      }

      const subscription = await CompanySubscription.findOne({
        _id: invoice.subscription,
        company,
      }).session(session);

      if (!subscription) {
        fail(
          "The company subscription associated with this invoice was not found.",
          404,
          "SUBSCRIPTION_NOT_FOUND",
        );
      }

      if (invoice.status === "REFUNDED") {
        fail(
          "A refunded invoice cannot activate a subscription.",
          409,
          "INVOICE_ALREADY_REFUNDED",
        );
      }

      if (
        invoice.status === "PAID" &&
        invoice.providerPaymentId !== normalizedPaymentId
      ) {
        fail(
          "This invoice has already been paid using another payment.",
          409,
          "INVOICE_ALREADY_PAID",
        );
      }

      if (!["PENDING", "PAID"].includes(invoice.status)) {
        fail(
          "This invoice is not eligible for payment verification.",
          409,
          "INVOICE_NOT_PAYABLE",
        );
      }

      const paymentUsedElsewhere = await BillingInvoice.exists({
        providerPaymentId: normalizedPaymentId,
        _id: { $ne: invoice._id },
      }).session(session);

      if (paymentUsedElsewhere) {
        fail(
          "This payment is already associated with another invoice.",
          409,
          "PAYMENT_ALREADY_USED",
        );
      }

      if (invoice.status === "PENDING") {
        const paidInvoice = await BillingInvoice.findOneAndUpdate(
          {
            _id: invoice._id,
            company,
            status: "PENDING",
          },
          {
            $set: {
              status: "PAID",
              providerPaymentId: normalizedPaymentId,
              paidAt: new Date(),
            },
          },
          {
            new: true,
            runValidators: true,
            session,
          },
        );

        if (!paidInvoice) {
          fail(
            "The invoice changed while payment was being verified. Please retry.",
            409,
            "INVOICE_STATE_CONFLICT",
          );
        }
      } else if (invoice.providerPaymentId !== normalizedPaymentId) {
        fail(
          "The payment does not match the payment recorded on this invoice.",
          409,
          "PAYMENT_ID_MISMATCH",
        );
      }
      const subscriptionUpdate = await CompanySubscription.findOneAndUpdate(
        {
          _id: invoice.subscription,
          company,
          $or: [
            { currentPeriodStart: { $exists: false } },
            { currentPeriodStart: null },
            { currentPeriodStart: { $lte: invoice.periodStart } },
          ],
        },
        {
          $set: {
            provider: "RAZORPAY",
            plan: invoice.plan,
            status: "ACTIVE",
            currentPeriodStart: invoice.periodStart,
            currentPeriodEnd: invoice.periodEnd,
            lastPaymentAt: payment.created_at
              ? new Date(payment.created_at * 1000)
              : new Date(),
            trialEndsAt: null,
            cancelAtPeriodEnd: false,
            cancelledAt: null,
            endedAt: null,
          },
          $unset: {
            lastPaymentFailureAt: 1,
          },
        },
        {
          new: true,
          runValidators: true,
          session,
        },
      );

      if (subscriptionUpdate) {
        result = {
          invoiceId: invoice._id,
          invoiceNumber: invoice.invoiceNumber,
          paymentId: normalizedPaymentId,
          invoiceStatus: "PAID",
          subscriptionStatus: subscriptionUpdate.status,
          planId: subscriptionUpdate.plan,
          currentPeriodStart: subscriptionUpdate.currentPeriodStart,
          currentPeriodEnd: subscriptionUpdate.currentPeriodEnd,
          subscriptionUpdated: true,
          superseded: false,
        };

        return;
      }

      const latestSubscription = await CompanySubscription.findOne({
        _id: invoice.subscription,
        company,
      })
        .session(session)
        .lean();

      if (
        latestSubscription?.currentPeriodStart &&
        new Date(latestSubscription.currentPeriodStart).getTime() >
          new Date(invoice.periodStart).getTime()
      ) {
        result = {
          invoiceId: invoice._id,
          invoiceNumber: invoice.invoiceNumber,
          paymentId: normalizedPaymentId,
          invoiceStatus: "PAID",
          subscriptionStatus: latestSubscription.status,
          planId: latestSubscription.plan,
          currentPeriodStart: latestSubscription.currentPeriodStart,
          currentPeriodEnd: latestSubscription.currentPeriodEnd,
          subscriptionUpdated: false,
          superseded: true,
        };

        return;
      }

      fail(
        "The subscription could not be updated. Please retry verification.",
        409,
        "SUBSCRIPTION_UPDATE_CONFLICT",
      );
    });
  } finally {
    await session.endSession();
  }

  return result;
};

export const listBillingHistory = async ({
  companyId,
  page = 1,
  limit = 20,
}) => {
  const company = requireCompany(companyId);

  const parsedPage = Number(page);
  const parsedLimit = Number(limit);

  if (!Number.isInteger(parsedPage) || parsedPage < 1) {
    fail("Page must be a positive integer.", 400, "INVALID_PAGE");
  }

  if (!Number.isInteger(parsedLimit) || parsedLimit < 1 || parsedLimit > 100) {
    fail("Limit must be an integer between 1 and 100.", 400, "INVALID_LIMIT");
  }

  const skip = (parsedPage - 1) * parsedLimit;

  const [invoices, total] = await Promise.all([
    BillingInvoice.find({ company })
      .sort({ createdAt: -1, _id: -1 })
      .skip(skip)
      .limit(parsedLimit)
      .populate("plan", "code name billingInterval")
      .lean(),

    BillingInvoice.countDocuments({ company }),
  ]);

  return {
    invoices,
    pagination: {
      page: parsedPage,
      limit: parsedLimit,
      total,
      totalPages: Math.ceil(total / parsedLimit),
      hasNextPage: parsedPage * parsedLimit < total,
      hasPreviousPage: parsedPage > 1,
    },
  };
};

export const activateFreeSubscription = async ({ companyId, planId }) => {
  const company = requireCompany(companyId);
  const planObjectId = requireObjectId(planId, "plan ID");

  const [companyRecord, plan] = await Promise.all([
    Company.findById(company).select("_id status platformStatus").lean(),

    SubscriptionPlan.findOne({
      _id: planObjectId,
      code: "NEWLY",
      isActive: true,
    }).lean(),
  ]);

  assertCompanyCanPurchase(companyRecord);

  if (!plan || plan.pricePaise !== 0 || plan.currency !== "INR") {
    fail("The selected free plan is unavailable.", 404, "FREE_PLAN_NOT_FOUND");
  }

  const now = new Date();

  // Free access does not expire automatically.
  const freePeriodEnd = new Date("9999-12-31T23:59:59.999Z");

  const session = await mongoose.startSession();

  let subscription;

  try {
    await session.withTransaction(async () => {
      const freshCompany = await Company.findById(company)
        .select("_id status platformStatus")
        .session(session)
        .lean();

      assertCompanyCanPurchase(freshCompany);

      // Do not switch plans while a paid checkout is still pending.
      const pendingInvoice = await BillingInvoice.findOne({
        company,
        status: "PENDING",
      })
        .session(session)
        .lean();

      if (pendingInvoice) {
        fail(
          "A pending payment exists. Complete or reconcile it before selecting the free plan.",
          409,
          "PENDING_CHECKOUT_EXISTS",
        );
      }

      // const existingSubscription = await CompanySubscription.findOne({
      //   company: company._id,
      // }).session(session);
      const existingSubscription = await CompanySubscription.findOne({
        company,
      }).session(session);

      if (
        existingSubscription &&
        existingSubscription.status === "ACTIVE" &&
        existingSubscription.currentPeriodEnd > now
      ) {
        const existingPlanId = String(existingSubscription.plan);
        const requestedPlanId = String(plan._id);

        const isSameActiveFreePlan =
          existingSubscription.provider === "INTERNAL" &&
          existingPlanId === requestedPlanId;

        // // A retry must not reset the original subscription start date.
        // if (isSameActiveFreePlan) {
        //   return existingSubscription;
        // }
        if (isSameActiveFreePlan) {
          subscription = existingSubscription;
          return;
        }

        throw new AppError(
          "An active subscription already exists for this company.",
          {
            statusCode: 409,
            code: "ACTIVE_SUBSCRIPTION_EXISTS",
          },
        );
      }

      subscription = await CompanySubscription.findOneAndUpdate(
        { company },
        {
          $set: {
            plan: plan._id,
            status: "ACTIVE",
            provider: "INTERNAL",
            currentPeriodStart: now,
            currentPeriodEnd: freePeriodEnd,
            cancelAtPeriodEnd: false,
            cancelledAt: null,
            endedAt: null,
            trialEndsAt: null,
          },
          $unset: {
            providerCustomerId: 1,
            providerSubscriptionId: 1,
            lastPaymentAt: 1,
            lastPaymentFailureAt: 1,
          },
          $setOnInsert: {
            company,
          },
        },
        {
          new: true,
          upsert: true,
          runValidators: true,
          session,
        },
      );
    });
  } finally {
    await session.endSession();
  }

  return {
    subscription,
    plan: {
      id: plan._id,
      code: plan.code,
      name: plan.name,
      pricePaise: plan.pricePaise,
      currency: plan.currency,
      limits: plan.limits,
      features: plan.features,
    },
  };
};
