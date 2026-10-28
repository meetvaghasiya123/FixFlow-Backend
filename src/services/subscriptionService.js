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

/**
 * Returns the currently available subscription plans.
 */
export const listActivePlans = async () => {
  return SubscriptionPlan.find({ isActive: true })
    .sort({ sortOrder: 1, pricePaise: 1 })
    .lean();
};

/**
 * Returns the company's current subscription.
 */
export const getCurrentSubscription = async ({ companyId }) => {
  const company = requireCompany(companyId);

  return CompanySubscription.findOne({ company }).populate("plan").lean();
};

/**
 * Creates a one-time Razorpay checkout order.
 *
 * Important:
 * - Creating an order does not activate a subscription.
 * - The subscription is activated only after payment verification.
 * - This is not automatic recurring billing.
 */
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

      if (!subscription) {
        [subscription] = await CompanySubscription.create(
          [
            {
              company,
              plan: plan._id,
              status: "PAST_DUE",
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

/**
 * Verifies the Razorpay checkout signature and payment.
 *
 * The invoice is marked PAID only after the provider confirms a captured
 * payment matching the invoice's order, amount and currency.
 */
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

      // Do not allow an older invoice to overwrite a newer subscription
      // period. A paid invoice can be retained in history without replacing
      // the currently applied subscription period.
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

      // A newer subscription period may have been applied by a different
      // checkout verification or a webhook. Do not overwrite it.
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

/**
 * Returns paginated billing history for a company.
 */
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

// import crypto from "node:crypto";
// import mongoose from "mongoose";

// import SubscriptionPlan from "../models/SubscriptionPlan.js";
// import CompanySubscription from "../models/CompanySubscription.js";
// import BillingInvoice from "../models/BillingInvoice.js";
// import Company from "../models/Company.js";
// import AppError from "../utils/AppError.js";

// import {
//   createRazorpayOrder,
//   verifyCheckoutSignature,
//   fetchRazorpayPayment,
// } from "./razorpayService.js";

// const fail = (message, statusCode, code) => {
//   throw new AppError(message, { statusCode, code });
// };

// const requireCompany = (companyId) => {
//   if (!mongoose.isValidObjectId(companyId)) {
//     fail("An active company is required.", 400, "INVALID_COMPANY");
//   }

//   return new mongoose.Types.ObjectId(companyId);
// };

// const requireObjectId = (value, message, code) => {
//   if (!mongoose.isValidObjectId(value)) {
//     fail(message, 400, code);
//   }

//   return new mongoose.Types.ObjectId(value);
// };

// const addBillingPeriod = (date, interval) => {
//   const result = new Date(date);

//   if (interval === "YEARLY") {
//     const day = result.getUTCDate();
//     result.setUTCDate(1);
//     result.setUTCFullYear(result.getUTCFullYear() + 1);
//     result.setUTCDate(
//       Math.min(
//         day,
//         new Date(
//           Date.UTC(result.getUTCFullYear(), result.getUTCMonth() + 1, 0),
//         ).getUTCDate(),
//       ),
//     );
//   } else if (interval === "MONTHLY") {
//     const day = result.getUTCDate();
//     result.setUTCDate(1);
//     result.setUTCMonth(result.getUTCMonth() + 1);
//     result.setUTCDate(
//       Math.min(
//         day,
//         new Date(
//           Date.UTC(result.getUTCFullYear(), result.getUTCMonth() + 1, 0),
//         ).getUTCDate(),
//       ),
//     );
//   } else {
//     fail("Unsupported billing interval.", 400, "INVALID_BILLING_INTERVAL");
//   }

//   return result;
// };

// const getKeyId = () => {
//   // Use the validated configuration object used by the Razorpay service.
//   // The environment variable is retained here for compatibility with your
//   // existing checkout response.
//   return process.env.RAZORPAY_KEY_ID;
// };

// export const listActivePlans = async () => {
//   return SubscriptionPlan.find({ isActive: true })
//     .select("-__v")
//     .sort({ sortOrder: 1, pricePaise: 1 })
//     .lean();
// };

// export const getCurrentSubscription = async ({ companyId }) => {
//   const company = requireCompany(companyId);

//   return CompanySubscription.findOne({ company }).populate("plan").lean();
// };

// export const createSubscriptionCheckout = async ({
//   companyId,
//   userId,
//   planId,
// }) => {
//   const companyObjectId = requireCompany(companyId);
//   requireObjectId(userId, "A valid user is required.", "INVALID_USER_ID");

//   const safePlanId = requireObjectId(
//     planId,
//     "Invalid subscription plan.",
//     "INVALID_PLAN_ID",
//   );

//   const [company, plan, existing] = await Promise.all([
//     Company.findById(companyObjectId).select("_id status platformStatus"),
//     SubscriptionPlan.findOne({
//       _id: safePlanId,
//       isActive: true,
//     }),
//     CompanySubscription.findOne({ company: companyObjectId }),
//   ]);

//   if (
//     !company ||
//     company.status !== "ACTIVE" ||
//     company.platformStatus === "SUSPENDED"
//   ) {
//     fail(
//       "The company is not eligible for billing.",
//       403,
//       "COMPANY_NOT_ELIGIBLE",
//     );
//   }

//   if (!plan) {
//     fail("Subscription plan not found.", 404, "PLAN_NOT_FOUND");
//   }

//   if (
//     !Number.isSafeInteger(plan.pricePaise) ||
//     plan.pricePaise <= 0 ||
//     plan.currency !== "INR"
//   ) {
//     fail(
//       "This plan cannot be purchased at its current price.",
//       400,
//       "INVALID_PLAN_PRICE",
//     );
//   }

//   if (
//     existing &&
//     ["ACTIVE", "TRIALING"].includes(existing.status) &&
//     existing.currentPeriodEnd > new Date() &&
//     String(existing.plan) === String(plan._id)
//   ) {
//     fail(
//       "This company already has an active subscription to this plan.",
//       409,
//       "SUBSCRIPTION_ALREADY_ACTIVE",
//     );
//   }

//   // Create the external order before writing the invoice. If the database
//   // transaction fails, the unused Razorpay order cannot activate a subscription.
//   const receipt = `ff_${crypto.randomUUID().replace(/-/g, "").slice(0, 24)}`;

//   const order = await createRazorpayOrder({
//     amountPaise: plan.pricePaise,
//     receipt,
//   });

//   const now = new Date();
//   const periodEnd = addBillingPeriod(now, plan.billingInterval);

//   // Do not grant another trial just because a company changes plans.
//   // A trial is created only for a company that has no subscription record.
//   const trialEndsAt =
//     !existing && plan.trialDays > 0
//       ? new Date(now.getTime() + plan.trialDays * 24 * 60 * 60 * 1000)
//       : undefined;

//   const session = await mongoose.startSession();

//   try {
//     await session.withTransaction(async () => {
//       let subscription = await CompanySubscription.findOne({
//         company: companyObjectId,
//       }).session(session);

//       if (!subscription) {
//         // A pending subscription record is necessary because invoices reference it.
//         // It must not be treated as paid access.
//         const [created] = await CompanySubscription.create(
//           [
//             {
//               company: companyObjectId,
//               plan: plan._id,
//               status: "PAST_DUE",
//               provider: "RAZORPAY",
//               currentPeriodStart: now,
//               currentPeriodEnd: periodEnd,
//               trialEndsAt: undefined,
//               cancelAtPeriodEnd: false,
//             },
//           ],
//           { session },
//         );

//         subscription = created;
//       }

//       // Existing subscription plan, status, and dates remain unchanged until
//       // payment is verified. BillingInvoice must contain a `plan` ObjectId field.
//       await BillingInvoice.create(
//         [
//           {
//             company: companyObjectId,
//             subscription: subscription._id,
//             plan: plan._id,
//             invoiceNumber: `FF-${order.id}`,
//             providerOrderId: order.id,
//             planName: plan.name,
//             amountPaise: plan.pricePaise,
//             currency: plan.currency,
//             status: "PENDING",
//             periodStart: now,
//             periodEnd,
//           },
//         ],
//         { session },
//       );
//     });
//   } catch (error) {
//     // A concurrent request may have created the unique company subscription.
//     if (error?.code === 11000) {
//       fail(
//         "A subscription checkout is being created for this company. Please retry.",
//         409,
//         "SUBSCRIPTION_CHECKOUT_CONFLICT",
//       );
//     }

//     throw error;
//   } finally {
//     await session.endSession();
//   }

//   return {
//     orderId: order.id,
//     amountPaise: order.amount,
//     currency: order.currency,
//     keyId: getKeyId(),
//     plan: {
//       id: String(plan._id),
//       name: plan.name,
//       billingInterval: plan.billingInterval,
//     },
//   };
// };

// export const verifySubscriptionCheckout = async ({
//   companyId,
//   planId,
//   orderId,
//   paymentId,
//   signature,
// }) => {
//   const company = requireCompany(companyId);

//   requireObjectId(planId, "Invalid subscription plan.", "INVALID_PLAN_ID");

//   if (
//     typeof orderId !== "string" ||
//     !orderId.trim() ||
//     typeof paymentId !== "string" ||
//     !paymentId.trim() ||
//     typeof signature !== "string" ||
//     !signature.trim()
//   ) {
//     fail(
//       "Valid payment verification details are required.",
//       400,
//       "INVALID_PAYMENT_DETAILS",
//     );
//   }

//   const safeOrderId = orderId.trim();
//   const safePaymentId = paymentId.trim();

//   if (
//     !verifyCheckoutSignature({
//       orderId: safeOrderId,
//       paymentId: safePaymentId,
//       signature,
//     })
//   ) {
//     fail(
//       "Payment signature verification failed.",
//       400,
//       "INVALID_PAYMENT_SIGNATURE",
//     );
//   }

//   // Fetch payment from Razorpay. Never trust client-submitted amount or status.
//   const payment = await fetchRazorpayPayment(safePaymentId);

//   if (payment.order_id !== safeOrderId || payment.currency !== "INR") {
//     fail(
//       "Payment details do not match the checkout order.",
//       400,
//       "PAYMENT_DETAILS_MISMATCH",
//     );
//   }

//   if (payment.status !== "captured") {
//     fail(
//       "Payment has not been captured. Please wait for confirmation.",
//       409,
//       "PAYMENT_NOT_CAPTURED",
//     );
//   }

//   const invoice = await BillingInvoice.findOne({
//     company,
//     providerOrderId: safeOrderId,
//   }).lean();

//   if (!invoice) {
//     fail("Billing order not found.", 404, "BILLING_ORDER_NOT_FOUND");
//   }

//   if (
//     !invoice.plan ||
//     String(invoice.plan) !== String(planId) ||
//     payment.amount !== invoice.amountPaise ||
//     payment.currency !== invoice.currency
//   ) {
//     fail(
//       "Payment details do not match the billing invoice.",
//       400,
//       "PAYMENT_DETAILS_MISMATCH",
//     );
//   }

//   // Idempotent retry: if this exact payment already completed this invoice,
//   // return success without extending the billing period again.
//   if (invoice.status === "PAID") {
//     if (invoice.providerPaymentId === safePaymentId) {
//       const current = await CompanySubscription.findOne({
//         _id: invoice.subscription,
//         company,
//       }).lean();

//       return {
//         paymentId: safePaymentId,
//         subscriptionStatus: current?.status ?? "ACTIVE",
//       };
//     }

//     fail(
//       "This invoice has already been paid with a different payment.",
//       409,
//       "BILLING_INVOICE_ALREADY_PAID",
//     );
//   }

//   if (invoice.status !== "PENDING") {
//     fail(
//       "This billing invoice cannot be paid in its current state.",
//       409,
//       "BILLING_INVOICE_NOT_PAYABLE",
//     );
//   }

//   const session = await mongoose.startSession();

//   try {
//     await session.withTransaction(async () => {
//       const updatedInvoice = await BillingInvoice.findOneAndUpdate(
//         {
//           _id: invoice._id,
//           company,
//           status: "PENDING",
//           providerOrderId: safeOrderId,
//         },
//         {
//           $set: {
//             providerPaymentId: safePaymentId,
//             status: "PAID",
//             paidAt: new Date(),
//           },
//         },
//         {
//           new: true,
//           runValidators: true,
//           session,
//         },
//       );

//       if (!updatedInvoice) {
//         const currentInvoice = await BillingInvoice.findOne({
//           _id: invoice._id,
//           company,
//         }).session(session);

//         if (
//           currentInvoice?.status === "PAID" &&
//           currentInvoice.providerPaymentId === safePaymentId
//         ) {
//           return;
//         }

//         fail(
//           "Billing invoice was already processed or changed.",
//           409,
//           "BILLING_INVOICE_ALREADY_PROCESSED",
//         );
//       }

//       const updatedSubscription = await CompanySubscription.findOneAndUpdate(
//         {
//           _id: invoice.subscription,
//           company,
//         },
//         {
//           $set: {
//             plan: invoice.plan,
//             status: "ACTIVE",
//             lastPaymentAt: new Date(),
//             currentPeriodStart: invoice.periodStart,
//             currentPeriodEnd: invoice.periodEnd,
//             trialEndsAt: undefined,
//             cancelAtPeriodEnd: false,
//             cancelledAt: undefined,
//             endedAt: undefined,
//           },
//         },
//         {
//           new: true,
//           runValidators: true,
//           session,
//         },
//       );

//       if (!updatedSubscription) {
//         fail(
//           "Subscription record was not found for this invoice.",
//           409,
//           "SUBSCRIPTION_NOT_FOUND",
//         );
//       }
//     });
//   } finally {
//     await session.endSession();
//   }

//   return {
//     paymentId: safePaymentId,
//     subscriptionStatus: "ACTIVE",
//   };
// };

// export const listBillingHistory = async ({ companyId, query = {} }) => {
//   const company = requireCompany(companyId);

//   const page = Number(query.page ?? 1);
//   const limit = Number(query.limit ?? 25);

//   if (
//     !Number.isSafeInteger(page) ||
//     page < 1 ||
//     !Number.isSafeInteger(limit) ||
//     limit < 1 ||
//     limit > 100
//   ) {
//     fail("Invalid billing history pagination.", 400, "INVALID_PAGINATION");
//   }

//   const [items, total] = await Promise.all([
//     BillingInvoice.find({ company })
//       .sort({ createdAt: -1, _id: -1 })
//       .skip((page - 1) * limit)
//       .limit(limit)
//       .lean(),

//     BillingInvoice.countDocuments({ company }),
//   ]);

//   return {
//     items,
//     pagination: {
//       page,
//       limit,
//       total,
//       totalPages: Math.ceil(total / limit),
//     },
//   };
// };

// // import crypto from "node:crypto";
// // import mongoose from "mongoose";

// // import SubscriptionPlan from "../models/SubscriptionPlan.js";
// // import CompanySubscription from "../models/CompanySubscription.js";
// // import BillingInvoice from "../models/BillingInvoice.js";
// // import Company from "../models/Company.js";
// // import AppError from "../utils/AppError.js";

// // import {
// //   createRazorpayOrder,
// //   verifyCheckoutSignature,
// //   fetchRazorpayPayment,
// // } from "./razorpayService.js";

// // const fail = (message, statusCode, code) => {
// //   throw new AppError(message, { statusCode, code });
// // };

// // const requireCompany = (companyId) => {
// //   if (!mongoose.isValidObjectId(companyId)) {
// //     fail("An active company is required.", 400, "INVALID_COMPANY");
// //   }

// //   return new mongoose.Types.ObjectId(companyId);
// // };

// // const addBillingPeriod = (date, interval) => {
// //   const next = new Date(date);

// //   if (interval === "YEARLY") {
// //     next.setUTCFullYear(next.getUTCFullYear() + 1);
// //   } else {
// //     next.setUTCMonth(next.getUTCMonth() + 1);
// //   }

// //   return next;
// // };

// // export const listActivePlans = async () => {
// //   return SubscriptionPlan.find({ isActive: true })
// //     .select("-__v")
// //     .sort({ sortOrder: 1, pricePaise: 1 })
// //     .lean();
// // };

// // export const getCurrentSubscription = async ({ companyId }) => {
// //   const company = requireCompany(companyId);

// //   const subscription = await CompanySubscription.findOne({
// //     company,
// //   })
// //     .populate("plan")
// //     .lean();

// //   return subscription;
// // };

// // export const createSubscriptionCheckout = async ({
// //   companyId,
// //   userId,
// //   planId,
// // }) => {
// //   const companyObjectId = requireCompany(companyId);

// //   if (!mongoose.isValidObjectId(planId)) {
// //     fail("Invalid subscription plan.", 400, "INVALID_PLAN_ID");
// //   }

// //   const [company, plan] = await Promise.all([
// //     Company.findById(companyObjectId).select("_id"),
// //     SubscriptionPlan.findOne({
// //       _id: planId,
// //       isActive: true,
// //     }),
// //   ]);

// //   if (!company) {
// //     fail("Company not found.", 404, "COMPANY_NOT_FOUND");
// //   }

// //   if (!plan) {
// //     fail("Subscription plan not found.", 404, "PLAN_NOT_FOUND");
// //   }

// //   if (!Number.isSafeInteger(plan.pricePaise) || plan.pricePaise <= 0) {
// //     fail(
// //       "This plan cannot be purchased at its current price.",
// //       400,
// //       "INVALID_PLAN_PRICE",
// //     );
// //   }

// //   const existing = await CompanySubscription.findOne({
// //     company: companyObjectId,
// //   });

// //   if (
// //     existing &&
// //     ["ACTIVE", "TRIALING"].includes(existing.status) &&
// //     existing.currentPeriodEnd > new Date() &&
// //     String(existing.plan) === String(plan._id)
// //   ) {
// //     fail(
// //       "This company already has an active subscription to this plan.",
// //       409,
// //       "SUBSCRIPTION_ALREADY_ACTIVE",
// //     );
// //   }

// //   const receipt = `ff_${crypto.randomUUID().replace(/-/g, "").slice(0, 24)}`;

// //   const order = await createRazorpayOrder({
// //     amountPaise: plan.pricePaise,
// //     receipt,
// //   });

// //   const now = new Date();
// //   const periodEnd = addBillingPeriod(now, plan.billingInterval);

// //   // A new company receives its trial when it has no prior subscription.
// //   // Existing subscriptions are not granted a new trial by switching plans.
// //   const trialEndsAt =
// //     !existing && plan.trialDays > 0
// //       ? new Date(now.getTime() + plan.trialDays * 86400000)
// //       : undefined;

// //   const session = await mongoose.startSession();

// //   try {
// //     await session.withTransaction(async () => {
// //       const subscription = await CompanySubscription.findOneAndUpdate(
// //         { company: companyObjectId },
// //         {
// //           $set: {
// //             plan: plan._id,
// //             status: "PAST_DUE",
// //             provider: "RAZORPAY",
// //             currentPeriodStart: now,
// //             currentPeriodEnd: periodEnd,
// //             trialEndsAt,
// //             cancelAtPeriodEnd: false,
// //             cancelledAt: undefined,
// //             endedAt: undefined,
// //           },
// //         },
// //         {
// //           new: true,
// //           upsert: true,
// //           runValidators: true,
// //           session,
// //           setDefaultsOnInsert: true,
// //         },
// //       );

// //       await BillingInvoice.create(
// //         [
// //           {
// //             company: companyObjectId,
// //             subscription: subscription._id,
// //             invoiceNumber: `FF-${order.id}`,
// //             providerOrderId: order.id,
// //             planName: plan.name,
// //             amountPaise: plan.pricePaise,
// //             currency: plan.currency,
// //             status: "PENDING",
// //             periodStart: now,
// //             periodEnd,
// //           },
// //         ],
// //         { session },
// //       );
// //     });
// //   } finally {
// //     await session.endSession();
// //   }

// //   return {
// //     orderId: order.id,
// //     amountPaise: order.amount,
// //     currency: order.currency,
// //     keyId: process.env.RAZORPAY_KEY_ID,
// //     plan: {
// //       id: String(plan._id),
// //       name: plan.name,
// //       billingInterval: plan.billingInterval,
// //     },
// //   };
// // };

// // export const verifySubscriptionCheckout = async ({
// //   companyId,
// //   planId,
// //   orderId,
// //   paymentId,
// //   signature,
// // }) => {
// //   const company = requireCompany(companyId);

// //   const invoice = await BillingInvoice.findOne({
// //     company,
// //     providerOrderId: orderId,
// //     status: "PENDING",
// //   });

// //   if (!invoice) {
// //     fail(
// //       "Pending billing invoice not found for this order.",
// //       404,
// //       "BILLING_ORDER_NOT_FOUND",
// //     );
// //   }

// //   const subscription = await CompanySubscription.findOne({
// //     _id: invoice.subscription,
// //     company,
// //   });

// //   if (!subscription || String(subscription.plan) !== String(planId)) {
// //     fail(
// //       "Checkout does not match the current subscription plan.",
// //       409,
// //       "SUBSCRIPTION_CHECKOUT_MISMATCH",
// //     );
// //   }

// //   const signatureValid = verifyCheckoutSignature({
// //     orderId,
// //     paymentId,
// //     signature,
// //   });

// //   if (!signatureValid) {
// //     fail(
// //       "Payment signature verification failed.",
// //       400,
// //       "INVALID_PAYMENT_SIGNATURE",
// //     );
// //   }

// //   const payment = await fetchRazorpayPayment(paymentId);

// //   if (
// //     payment.order_id !== orderId ||
// //     payment.amount !== invoice.amountPaise ||
// //     payment.currency !== invoice.currency
// //   ) {
// //     fail(
// //       "Payment details do not match the billing invoice.",
// //       400,
// //       "PAYMENT_DETAILS_MISMATCH",
// //     );
// //   }

// //   if (payment.status !== "captured") {
// //     fail(
// //       "Payment has not been captured. Please wait for confirmation.",
// //       409,
// //       "PAYMENT_NOT_CAPTURED",
// //     );
// //   }

// //   const session = await mongoose.startSession();

// //   try {
// //     await session.withTransaction(async () => {
// //       // The invoice's unique providerPaymentId index prevents the same
// //       // payment from being applied to multiple invoices.
// //       const updatedInvoice = await BillingInvoice.findOneAndUpdate(
// //         {
// //           _id: invoice._id,
// //           company,
// //           status: "PENDING",
// //           providerOrderId: orderId,
// //         },
// //         {
// //           $set: {
// //             providerPaymentId: paymentId,
// //             status: "PAID",
// //             paidAt: new Date(),
// //           },
// //         },
// //         {
// //           new: true,
// //           runValidators: true,
// //           session,
// //         },
// //       );

// //       if (!updatedInvoice) {
// //         const alreadyPaid = await BillingInvoice.findOne({
// //           _id: invoice._id,
// //           company,
// //           providerPaymentId: paymentId,
// //           status: "PAID",
// //         }).session(session);

// //         if (alreadyPaid) return;

// //         fail(
// //           "Billing invoice was already processed or changed.",
// //           409,
// //           "BILLING_INVOICE_ALREADY_PROCESSED",
// //         );
// //       }

// //       await CompanySubscription.updateOne(
// //         {
// //           _id: subscription._id,
// //           company,
// //         },
// //         {
// //           $set: {
// //             status: "ACTIVE",
// //             lastPaymentAt: new Date(),
// //             currentPeriodStart: updatedInvoice.periodStart,
// //             currentPeriodEnd: updatedInvoice.periodEnd,
// //             trialEndsAt: undefined,
// //           },
// //         },
// //         { session },
// //       );
// //     });
// //   } finally {
// //     await session.endSession();
// //   }

// //   return {
// //     paymentId,
// //     subscriptionStatus: "ACTIVE",
// //   };
// // };

// // export const listBillingHistory = async ({ companyId, query }) => {
// //   const company = requireCompany(companyId);
// //   const page = query.page;
// //   const limit = query.limit;

// //   const [items, total] = await Promise.all([
// //     BillingInvoice.find({ company })
// //       .sort({ createdAt: -1, _id: -1 })
// //       .skip((page - 1) * limit)
// //       .limit(limit)
// //       .lean(),

// //     BillingInvoice.countDocuments({ company }),
// //   ]);

// //   return {
// //     items,
// //     pagination: {
// //       page,
// //       limit,
// //       total,
// //       totalPages: Math.ceil(total / limit),
// //     },
// //   };
// // };
