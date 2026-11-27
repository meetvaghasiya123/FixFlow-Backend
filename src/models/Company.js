import mongoose from "mongoose";

const companySchema = new mongoose.Schema(
  {
    name: {
      type: String,
      required: [true, "Company name is required."],
      trim: true,
      minlength: 2,
      maxlength: 120,
    },

    slug: {
      type: String,
      required: [true, "Company slug is required."],
      trim: true,
      lowercase: true,
      minlength: 2,
      maxlength: 80,
      match: [
        /^[a-z0-9]+(?:-[a-z0-9]+)*$/,
        "Company slug can contain lowercase letters, numbers, and single hyphens.",
      ],
    },

    status: {
      type: String,
      enum: ["ACTIVE", "SUSPENDED", "DELETED"],
      default: "ACTIVE",
      required: true,
    },

    createdBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
      immutable: true,
    },

    timezone: {
      type: String,
      default: "UTC",
      trim: true,
      maxlength: 100,
    },

    settings: {
      defaultCurrency: {
        type: String,
        default: "INR",
        uppercase: true,
        trim: true,
        minlength: 3,
        maxlength: 3,
      },
    },

    platformStatus: {
      type: String,
      enum: ["ACTIVE", "SUSPENDED"],
      default: "ACTIVE",
      required: true,
      index: true,
    },

    platformSuspensionReason: {
      type: String,
      trim: true,
      maxlength: 1000,
      default: null,
    },

    platformSuspendedAt: {
      type: Date,
      default: null,
    },

    platformSuspendedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      default: null,
    },
    onboardingSessionId: {
      type: String,
      default: undefined,
      immutable: true,
      select: false,
    },
  },
  {
    timestamps: true,
    versionKey: false,
  },
);

// A company URL slug must be unique across FixFlow.
companySchema.index({ slug: 1 }, { unique: true });

// Useful when listing companies created by a user.
companySchema.index({ createdBy: 1, createdAt: -1 });

companySchema.index(
  { onboardingSessionId: 1 },
  {
    unique: true,
    sparse: true,
  },
);

const Company = mongoose.model("Company", companySchema);

export default Company;
