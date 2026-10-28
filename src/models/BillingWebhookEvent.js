import mongoose from "mongoose";

const billingWebhookEventSchema = new mongoose.Schema(
  {
    provider: {
      type: String,
      enum: ["RAZORPAY"],
      required: true,
      immutable: true,
      default: "RAZORPAY",
    },

    providerEventId: {
      type: String,
      required: true,
      immutable: true,
      trim: true,
      minlength: 1,
      maxlength: 200,
    },

    eventType: {
      type: String,
      required: true,
      immutable: true,
      trim: true,
      minlength: 1,
      maxlength: 150,
    },

    status: {
      type: String,
      enum: ["PROCESSING", "PROCESSED", "FAILED"],
      required: true,
      default: "PROCESSING",
    },

    processedAt: {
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
      trim: true,
      maxlength: 1000,
      default: undefined,
    },
  },
  {
    timestamps: true,
    versionKey: false,
    strict: "throw",
  },
);

// Prevents the same Razorpay event from being recorded more than once.
billingWebhookEventSchema.index(
  {
    provider: 1,
    providerEventId: 1,
  },
  {
    unique: true,
    name: "unique_provider_webhook_event",
  },
);

// Supports finding events by processing status and age when investigating
// stuck or failed webhook deliveries.
billingWebhookEventSchema.index(
  {
    status: 1,
    updatedAt: 1,
  },
  {
    name: "webhook_status_updated_at",
  },
);

const BillingWebhookEvent =
  mongoose.models.BillingWebhookEvent ||
  mongoose.model("BillingWebhookEvent", billingWebhookEventSchema);

export default BillingWebhookEvent;

// import mongoose from "mongoose";

// const billingWebhookEventSchema = new mongoose.Schema(
//   {
//     provider: {
//       type: String,
//       enum: ["RAZORPAY"],
//       required: true,
//       immutable: true,
//     },

//     providerEventId: {
//       type: String,
//       required: true,
//       immutable: true,
//     },

//     eventType: {
//       type: String,
//       required: true,
//       immutable: true,
//     },

//     status: {
//       type: String,
//       enum: ["PROCESSING", "PROCESSED", "FAILED"],
//       default: "PROCESSING",
//       required: true,
//     },

//     processedAt: {
//       type: Date,
//       default: undefined,
//     },

//     lastError: {
//       type: String,
//       maxlength: 1000,
//       default: undefined,
//     },
//   },
//   {
//     timestamps: true,
//     versionKey: false,
//   },
// );

// billingWebhookEventSchema.index(
//   { provider: 1, providerEventId: 1 },
//   { unique: true, name: "unique_provider_webhook_event" },
// );

// const BillingWebhookEvent =
//   mongoose.models.BillingWebhookEvent ||
//   mongoose.model("BillingWebhookEvent", billingWebhookEventSchema);

// export default BillingWebhookEvent;
