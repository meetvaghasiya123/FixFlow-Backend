import mongoose from "mongoose";

const subscriptionPlanSchema = new mongoose.Schema(
  {
    code: {
      type: String,
      required: true,
      unique: true,
      uppercase: true,
      trim: true,
      immutable: true,
      maxlength: 50,
    },

    name: {
      type: String,
      required: true,
      trim: true,
      maxlength: 100,
    },

    description: {
      type: String,
      trim: true,
      maxlength: 1000,
      default: "",
    },

    currency: {
      type: String,
      enum: ["INR"],
      default: "INR",
      required: true,
      immutable: true,
    },

    pricePaise: {
      type: Number,
      required: true,
      min: 0,
    },

    billingInterval: {
      type: String,
      enum: ["MONTHLY", "YEARLY"],
      required: true,
    },

    trialDays: {
      type: Number,
      min: 0,
      max: 90,
      default: 0,
    },

    limits: {
      members: { type: Number, min: 1, required: true },
      assets: { type: Number, min: 1, required: true },
      workOrdersPerMonth: { type: Number, min: 1, required: true },
    },

    features: {
      preventiveMaintenance: { type: Boolean, default: false },
      inventoryManagement: { type: Boolean, default: false },
      advancedReports: { type: Boolean, default: false },
    },

    isActive: {
      type: Boolean,
      default: true,
      required: true,
    },

    sortOrder: {
      type: Number,
      default: 0,
    },
  },
  {
    timestamps: true,
    versionKey: false,
  },
);

subscriptionPlanSchema.index({ isActive: 1, sortOrder: 1 });

const SubscriptionPlan =
  mongoose.models.SubscriptionPlan ||
  mongoose.model("SubscriptionPlan", subscriptionPlanSchema);

export default SubscriptionPlan;
