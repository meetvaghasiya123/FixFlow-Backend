import mongoose from "mongoose";

const emailOutboxSchema = new mongoose.Schema(
  {
    company: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Company",
      required: true,
      immutable: true,
    },

    recipientUser: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
      immutable: true,
    },

    recipientEmail: {
      type: String,
      required: true,
      trim: true,
      lowercase: true,
      maxlength: 254,
    },

    subject: {
      type: String,
      required: true,
      maxlength: 200,
    },

    text: {
      type: String,
      required: true,
      maxlength: 10000,
    },

    status: {
      type: String,
      enum: ["PENDING", "PROCESSING", "SENT", "FAILED"],
      default: "PENDING",
      required: true,
    },

    attempts: {
      type: Number,
      default: 0,
      min: 0,
    },

    nextAttemptAt: {
      type: Date,
      default: Date.now,
    },

    lockedAt: {
      type: Date,
      default: undefined,
    },

    sentAt: {
      type: Date,
      default: undefined,
    },

    processingToken: {
      type: String,
      default: undefined,
      select: false,
    },

    lastError: {
      type: String,
      default: undefined,
      maxlength: 1000,
    },
  },
  {
    timestamps: true,
    versionKey: false,
  },
);

emailOutboxSchema.index(
  { status: 1, nextAttemptAt: 1, createdAt: 1 },
  { name: "email_outbox_pending" },
);

emailOutboxSchema.index(
  { status: 1, lockedAt: 1 },
  { name: "email_outbox_processing" },
);

const EmailOutbox =
  mongoose.models.EmailOutbox ||
  mongoose.model("EmailOutbox", emailOutboxSchema);

export default EmailOutbox;
