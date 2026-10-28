import nodemailer from "nodemailer";

import EmailOutbox from "../models/EmailOutbox.js";
import env from "../config/env.js";

const MAX_ATTEMPTS = 5;
const STALE_LOCK_MINUTES = 10;

const escapeHtml = (value) =>
  String(value)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");

const createTransporter = () => {
  if (
    !env.SMTP_HOST ||
    !env.SMTP_PORT ||
    !env.SMTP_USER ||
    !env.SMTP_PASS ||
    !env.EMAIL_FROM
  ) {
    throw new Error("SMTP configuration is incomplete.");
  }

  return nodemailer.createTransport({
    host: env.SMTP_HOST,
    port: Number(env.SMTP_PORT),
    secure: env.SMTP_SECURE === true || env.SMTP_SECURE === "true",
    auth: {
      user: env.SMTP_USER,
      pass: env.SMTP_PASS,
    },
  });
};

const recoverStaleEmails = async () => {
  const staleBefore = new Date(Date.now() - STALE_LOCK_MINUTES * 60 * 1000);

  await EmailOutbox.updateMany(
    {
      status: "PROCESSING",
      lockedAt: { $lt: staleBefore },
    },
    [
      {
        $set: {
          status: {
            $cond: [{ $gte: ["$attempts", MAX_ATTEMPTS] }, "FAILED", "PENDING"],
          },
          nextAttemptAt: new Date(),
          lastError: "Recovered a stale email-processing lock.",
        },
      },
      { $unset: "lockedAt" },
    ],
  );
};

const claimNextEmail = async () => {
  return EmailOutbox.findOneAndUpdate(
    {
      status: "PENDING",
      nextAttemptAt: { $lte: new Date() },
      attempts: { $lt: MAX_ATTEMPTS },
    },
    {
      $set: {
        status: "PROCESSING",
        lockedAt: new Date(),
      },
      $inc: { attempts: 1 },
    },
    {
      new: true,
      sort: { nextAttemptAt: 1, createdAt: 1 },
    },
  );
};

const markFailed = async (email, error) => {
  const exhausted = email.attempts >= MAX_ATTEMPTS;

  const delayMs = Math.min(
    60 * 60 * 1000,
    30 * 1000 * 2 ** Math.max(0, email.attempts - 1),
  );

  await EmailOutbox.updateOne(
    {
      _id: email._id,
      status: "PROCESSING",
    },
    {
      $set: {
        status: exhausted ? "FAILED" : "PENDING",
        nextAttemptAt: new Date(Date.now() + delayMs),
        lastError: String(error?.message ?? "Email delivery failed.")
          .replace(/[\r\n]/g, " ")
          .slice(0, 1000),
      },
      $unset: { lockedAt: 1 },
    },
  );
};

export const processPendingEmails = async ({ maxEmails = 25 } = {}) => {
  if (!Number.isInteger(maxEmails) || maxEmails < 1 || maxEmails > 100) {
    throw new TypeError("maxEmails must be an integer between 1 and 100.");
  }

  await recoverStaleEmails();

  const transporter = createTransporter();

  let sent = 0;
  let failed = 0;

  for (let i = 0; i < maxEmails; i += 1) {
    const email = await claimNextEmail();

    if (!email) break;

    try {
      const safeText = String(email.text);

      await transporter.sendMail({
        from: env.EMAIL_FROM,
        to: email.recipientEmail,
        subject: email.subject,
        text: safeText,
        html: `<div style="font-family:Arial,sans-serif;line-height:1.6"><p>${escapeHtml(
          safeText,
        ).replace(
          /\n/g,
          "<br>",
        )}</p><hr><small>FixFlow notifications</small></div>`,
      });

      await EmailOutbox.updateOne(
        {
          _id: email._id,
          status: "PROCESSING",
        },
        {
          $set: {
            status: "SENT",
            sentAt: new Date(),
          },
          $unset: {
            lockedAt: 1,
            lastError: 1,
          },
        },
      );

      sent += 1;
    } catch (error) {
      await markFailed(email, error);
      failed += 1;
    }
  }

  return { sent, failed };
};
