import mongoose from "mongoose";
import { randomUUID } from "node:crypto";

import BillingWebhookEvent from "../models/BillingWebhookEvent.js";
import BillingInvoice from "../models/BillingInvoice.js";
import CompanySubscription from "../models/CompanySubscription.js";

import AppError from "../utils/AppError.js";
import { verifyWebhookSignature } from "./razorpayService.js";

const SUPPORTED_EVENTS = new Set(["payment.captured", "payment.failed"]);

const STALE_PROCESSING_MS = 5 * 60 * 1000;

const fail = (message, statusCode, code) => {
  throw new AppError(message, { statusCode, code });
};

const markEventFailed = async (eventId, token, error) => {
  await BillingWebhookEvent.updateOne(
    {
      _id: eventId,
      status: "PROCESSING",
      processingToken: token,
    },
    {
      $set: {
        status: "FAILED",
        lastError: String(error?.message || "Webhook processing failed.").slice(
          0,
          1000,
        ),
      },
      $unset: {
        processingToken: 1,
      },
    },
  );
};

const claimWebhookEvent = async ({ eventId, eventType }) => {
  const token = randomUUID();

  try {
    const eventRecord = await BillingWebhookEvent.create({
      provider: "RAZORPAY",
      providerEventId: eventId,
      eventType,
      status: "PROCESSING",
      processingToken: token,
    });

    return {
      eventRecord,
      token,
      duplicate: false,
    };
  } catch (error) {
    if (error?.code !== 11000) {
      throw error;
    }
  }

  const existing = await BillingWebhookEvent.findOne({
    provider: "RAZORPAY",
    providerEventId: eventId,
  });

  if (!existing) {
    fail(
      "Webhook event could not be claimed. Please retry.",
      503,
      "WEBHOOK_EVENT_CLAIM_FAILED",
    );
  }

  if (existing.eventType !== eventType) {
    fail(
      "Webhook event ID was reused with a different event type.",
      400,
      "WEBHOOK_EVENT_TYPE_MISMATCH",
    );
  }

  if (existing.status === "PROCESSED") {
    return {
      eventRecord: existing,
      token: null,
      duplicate: true,
    };
  }

  const staleBefore = new Date(Date.now() - STALE_PROCESSING_MS);

  const reclaimed = await BillingWebhookEvent.findOneAndUpdate(
    {
      _id: existing._id,
      $or: [
        { status: "FAILED" },
        {
          status: "PROCESSING",
          updatedAt: { $lt: staleBefore },
        },
      ],
    },
    {
      $set: {
        status: "PROCESSING",
        processingToken: token,
      },
      $unset: {
        lastError: 1,
        processedAt: 1,
      },
    },
    { new: true },
  );

  if (!reclaimed) {
    return {
      eventRecord: existing,
      token: null,
      duplicate: true,
    };
  }

  return {
    eventRecord: reclaimed,
    token,
    duplicate: false,
  };
};

export const processRazorpayWebhook = async ({
  rawBody,
  signature,
  eventId,
}) => {
  if (!Buffer.isBuffer(rawBody) || rawBody.length === 0) {
    fail("Raw webhook request body is required.", 400, "INVALID_WEBHOOK_BODY");
  }

  if (
    typeof signature !== "string" ||
    !verifyWebhookSignature({ rawBody, signature })
  ) {
    fail("Invalid webhook signature.", 400, "INVALID_WEBHOOK_SIGNATURE");
  }

  if (
    typeof eventId !== "string" ||
    eventId.trim().length === 0 ||
    eventId.trim().length > 200
  ) {
    fail(
      "Missing or invalid webhook event ID.",
      400,
      "INVALID_WEBHOOK_EVENT_ID",
    );
  }

  let payload;

  try {
    payload = JSON.parse(rawBody.toString("utf8"));
  } catch {
    fail("Invalid webhook JSON.", 400, "INVALID_WEBHOOK_JSON");
  }

  const eventType = payload?.event;

  if (typeof eventType !== "string" || !SUPPORTED_EVENTS.has(eventType)) {
    return {
      received: true,
      ignored: true,
    };
  }

  const payment = payload?.payload?.payment?.entity;

  if (
    !payment ||
    typeof payment.id !== "string" ||
    !payment.id.trim() ||
    typeof payment.order_id !== "string" ||
    !payment.order_id.trim() ||
    !Number.isSafeInteger(payment.amount) ||
    payment.amount < 0 ||
    typeof payment.currency !== "string" ||
    !payment.currency.trim()
  ) {
    fail(
      "Webhook payment entity is incomplete or invalid.",
      400,
      "INVALID_WEBHOOK_PAYMENT",
    );
  }

  if (eventType === "payment.captured" && payment.status !== "captured") {
    fail(
      "Captured webhook does not contain a captured payment.",
      400,
      "INVALID_CAPTURED_PAYMENT_STATUS",
    );
  }

  if (eventType === "payment.failed" && payment.status !== "failed") {
    fail(
      "Failed webhook does not contain a failed payment.",
      400,
      "INVALID_FAILED_PAYMENT_STATUS",
    );
  }

  const normalizedEventId = eventId.trim();

  const { eventRecord, token, duplicate } = await claimWebhookEvent({
    eventId: normalizedEventId,
    eventType,
  });

  if (duplicate) {
    return {
      received: true,
      duplicate: true,
      retryRequired: eventRecord.status !== "PROCESSED",
    };
  }

  const session = await mongoose.startSession();

  try {
    await session.withTransaction(async () => {
      const invoice = await BillingInvoice.findOne({
        providerOrderId: payment.order_id,
      }).session(session);

      if (!invoice) {
        fail(
          "Billing invoice for webhook order was not found.",
          404,
          "BILLING_INVOICE_NOT_FOUND",
        );
      }

      if (
        payment.amount !== invoice.amountPaise ||
        payment.currency !== invoice.currency
      ) {
        fail(
          "Webhook payment amount or currency mismatch.",
          400,
          "WEBHOOK_PAYMENT_MISMATCH",
        );
      }

      const subscription = await CompanySubscription.findOne({
        _id: invoice.subscription,
        company: invoice.company,
      }).session(session);

      if (!subscription) {
        fail(
          "Subscription for webhook invoice was not found.",
          404,
          "SUBSCRIPTION_NOT_FOUND",
        );
      }

      if (eventType === "payment.captured") {
        if (invoice.status === "REFUNDED") {
          fail(
            "A refunded invoice cannot be marked as paid again.",
            409,
            "INVOICE_ALREADY_REFUNDED",
          );
        }

        if (
          invoice.status === "PAID" &&
          invoice.providerPaymentId !== payment.id
        ) {
          fail(
            "Invoice is already associated with a different payment.",
            409,
            "INVOICE_PAYMENT_CONFLICT",
          );
        }

        const paymentAlreadyUsed = await BillingInvoice.exists({
          providerPaymentId: payment.id,
          _id: { $ne: invoice._id },
        }).session(session);

        if (paymentAlreadyUsed) {
          fail(
            "This payment is already associated with another invoice.",
            409,
            "PAYMENT_ALREADY_APPLIED",
          );
        }

        if (invoice.status !== "PAID") {
          if (!["PENDING", "FAILED"].includes(invoice.status)) {
            fail(
              "Invoice cannot transition to paid from its current state.",
              409,
              "INVALID_INVOICE_TRANSITION",
            );
          }

          invoice.status = "PAID";
          invoice.providerPaymentId = payment.id;
          invoice.paidAt = new Date();

          await invoice.save({ session });
        }

        // Do not let an older checkout replace a newer subscription period.
        const invoiceIsNotOlder =
          !subscription.currentPeriodStart ||
          invoice.periodStart >= subscription.currentPeriodStart;

        if (invoiceIsNotOlder) {
          subscription.plan = invoice.plan;
          subscription.status = "ACTIVE";
          subscription.lastPaymentAt = invoice.paidAt || new Date();
          subscription.currentPeriodStart = invoice.periodStart;
          subscription.currentPeriodEnd = invoice.periodEnd;
          subscription.trialEndsAt = undefined;
          subscription.cancelAtPeriodEnd = false;
          subscription.cancelledAt = undefined;
          subscription.endedAt = undefined;

          await subscription.save({ session });
        }
      } else if (eventType === "payment.failed") {
        // A late failure must not downgrade an already-paid invoice.
        if (invoice.status === "PENDING") {
          invoice.status = "FAILED";
          await invoice.save({ session });

          // Do not downgrade an existing subscription because a new
          // checkout or plan-change payment failed.
          subscription.lastPaymentFailureAt = new Date();
          await subscription.save({ session });
        }
      }

      // Fencing check: an older worker cannot finish after its event
      // has been reclaimed with a different token.
      const eventUpdate = await BillingWebhookEvent.updateOne(
        {
          _id: eventRecord._id,
          status: "PROCESSING",
          processingToken: token,
        },
        {
          $set: {
            status: "PROCESSED",
            processedAt: new Date(),
          },
          $unset: {
            lastError: 1,
            processingToken: 1,
          },
        },
        { session },
      );

      if (eventUpdate.modifiedCount !== 1) {
        fail(
          "Webhook processing claim was lost. Please retry.",
          503,
          "WEBHOOK_PROCESSING_CLAIM_LOST",
        );
      }
    });

    return {
      received: true,
      processed: true,
    };
  } catch (error) {
    try {
      await markEventFailed(eventRecord._id, token, error);
    } catch {
      // Preserve the original processing error.
    }

    throw error;
  } finally {
    await session.endSession();
  }
};
