import mongoose from "mongoose";

const { Schema } = mongoose;

export const SUBSCRIPTION_STATUSES = Object.freeze([
  "TRIALING",
  "ACTIVE",
  "PAST_DUE",
  "CANCELLED",
  "EXPIRED",
]);

const companySubscriptionSchema = new Schema(
  {
    company: {
      type: Schema.Types.ObjectId,
      ref: "Company",
      required: true,
      unique: true,
      immutable: true,
    },

    plan: {
      type: Schema.Types.ObjectId,
      ref: "SubscriptionPlan",
      required: true,
    },

    status: {
      type: String,
      enum: SUBSCRIPTION_STATUSES,
      required: true,
      default: "TRIALING",
    },

    // provider: {
    //   type: String,
    //   enum: ["RAZORPAY"],
    //   default: "RAZORPAY",
    //   required: true,
    //   immutable: true,
    // },
    provider: {
      type: String,
      enum: ["RAZORPAY", "INTERNAL"],
      default: "RAZORPAY",
      required: true,
    },

    providerCustomerId: {
      type: String,
      trim: true,
      maxlength: 150,
      default: undefined,
    },

    providerSubscriptionId: {
      type: String,
      trim: true,
      maxlength: 150,
      default: undefined,
    },

    currentPeriodStart: {
      type: Date,
      required: true,
    },

    currentPeriodEnd: {
      type: Date,
      required: true,
      validate: {
        validator(value) {
          if (!(value instanceof Date) || Number.isNaN(value.getTime())) {
            return false;
          }

          return (
            this.currentPeriodStart instanceof Date &&
            !Number.isNaN(this.currentPeriodStart.getTime()) &&
            value > this.currentPeriodStart
          );
        },
        message: "currentPeriodEnd must be later than currentPeriodStart.",
      },
    },

    trialEndsAt: {
      type: Date,
      default: undefined,
    },

    cancelAtPeriodEnd: {
      type: Boolean,
      default: false,
      required: true,
    },

    cancelledAt: {
      type: Date,
      default: undefined,
    },

    endedAt: {
      type: Date,
      default: undefined,
    },

    lastPaymentAt: {
      type: Date,
      default: undefined,
    },

    lastPaymentFailureAt: {
      type: Date,
      default: undefined,
    },
  },
  {
    timestamps: true,
    versionKey: false,
    strict: "throw",
  },
);

// Validate the billing period when validating a document.
// Update operations should also validate dates explicitly in the service.
companySubscriptionSchema.pre("validate", function () {
  if (
    this.currentPeriodStart instanceof Date &&
    this.currentPeriodEnd instanceof Date &&
    !Number.isNaN(this.currentPeriodStart.getTime()) &&
    !Number.isNaN(this.currentPeriodEnd.getTime()) &&
    this.currentPeriodEnd <= this.currentPeriodStart
  ) {
    this.invalidate(
      "currentPeriodEnd",
      "currentPeriodEnd must be later than currentPeriodStart.",
    );
  }
});

companySubscriptionSchema.index(
  { status: 1, currentPeriodEnd: 1 },
  { name: "subscription_expiry_scan" },
);

companySubscriptionSchema.index(
  { providerSubscriptionId: 1 },
  {
    unique: true,
    partialFilterExpression: {
      providerSubscriptionId: { $type: "string" },
    },
    name: "unique_provider_subscription",
  },
);

const CompanySubscription =
  mongoose.models.CompanySubscription ||
  mongoose.model("CompanySubscription", companySubscriptionSchema);

export default CompanySubscription;
