import crypto from "node:crypto";
import Razorpay from "razorpay";

import { env } from "../config/env.js";

const getRazorpay = () => {
  if (!env.RAZORPAY_KEY_ID || !env.RAZORPAY_KEY_SECRET) {
    throw new Error("Razorpay API credentials are not configured.");
  }

  return new Razorpay({
    key_id: env.RAZORPAY_KEY_ID,
    key_secret: env.RAZORPAY_KEY_SECRET,
  });
};

export const createRazorpayOrder = async ({ amountPaise, receipt }) => {
  const razorpay = getRazorpay();

  return razorpay.orders.create({
    amount: amountPaise,
    currency: "INR",
    receipt,
    notes: {
      application: "FixFlow",
    },
  });
};

export const verifyCheckoutSignature = ({ orderId, paymentId, signature }) => {
  const secret = env.RAZORPAY_KEY_SECRET;

  if (!secret) {
    throw new Error("Razorpay API credentials are not configured.");
  }

  const expected = crypto
    .createHmac("sha256", secret)
    .update(`${orderId}|${paymentId}`)
    .digest();

  let provided;

  try {
    provided = Buffer.from(signature, "hex");
  } catch {
    return false;
  }

  return (
    provided.length === expected.length &&
    crypto.timingSafeEqual(provided, expected)
  );
};

export const verifyWebhookSignature = ({ rawBody, signature }) => {
  const secret = env.RAZORPAY_WEBHOOK_SECRET;

  if (!secret || !Buffer.isBuffer(rawBody) || !signature) {
    return false;
  }

  const expected = crypto.createHmac("sha256", secret).update(rawBody).digest();

  let provided;

  try {
    provided = Buffer.from(signature, "hex");
  } catch {
    return false;
  }

  return (
    provided.length === expected.length &&
    crypto.timingSafeEqual(provided, expected)
  );
};

export const fetchRazorpayPayment = async (paymentId) => {
  const razorpay = getRazorpay();
  return razorpay.payments.fetch(paymentId);
};
