import mongoose from "mongoose";

const userSchema = new mongoose.Schema(
  {
    fullName: {
      type: String,
      required: [true, "Full name is required."],
      trim: true,
      minlength: 2,
      maxlength: 100,
    },

    email: {
      type: String,
      required: [true, "Email is required."],
      trim: true,
      lowercase: true,
      maxlength: 254,
      unique: true,
    },

    passwordHash: {
      type: String,
      required: true,
      select: false,
    },

    status: {
      type: String,
      enum: ["PENDING_EMAIL_VERIFICATION", "ACTIVE", "SUSPENDED"],
      default: "PENDING_EMAIL_VERIFICATION",
      required: true,
    },

    emailVerifiedAt: {
      type: Date,
      default: null,
    },

    emailVerificationTokenHash: {
      type: String,
      select: false,
      default: undefined,
    },

    emailVerificationTokenExpiresAt: {
      type: Date,
      select: false,
      default: undefined,
    },

    passwordResetTokenHash: {
      type: String,
      select: false,
      default: undefined,
    },

    passwordResetTokenExpiresAt: {
      type: Date,
      select: false,
      default: undefined,
    },

    passwordChangedAt: {
      type: Date,
      default: null,
    },

    // Invitation-only password setup.
    // Normal signup accounts retain the default false value.
    mustChangePassword: {
      type: Boolean,
      default: false,
      required: true,
    },

    // Temporary invitation password expiry.
    // Never store the temporary password itself.
    temporaryPasswordExpiresAt: {
      type: Date,
      default: null,
      select: false,
    },

    platformRole: {
      type: String,
      enum: ["USER", "PLATFORM_ADMIN"],
      default: "USER",
      required: true,
      index: true,
    },

    lastLoginAt: {
      type: Date,
      default: null,
    },

    preferences: {
      language: {
        type: String,
        enum: ["en", "hi", "gu"],
        default: "en",
      },

      timezone: {
        type: String,
        default: "Asia/Kolkata",
        trim: true,
        maxlength: 100,
      },

      dateFormat: {
        type: String,
        enum: ["DD/MM/YYYY", "MM/DD/YYYY", "YYYY-MM-DD"],
        default: "DD/MM/YYYY",
      },

      timeFormat: {
        type: String,
        enum: ["12h", "24h"],
        default: "12h",
      },

      theme: {
        type: String,
        enum: ["light", "dark", "system"],
        default: "system",
      },

      dashboardLandingPage: {
        type: String,
        enum: ["dashboard", "tickets", "work-orders", "assets"],
        default: "dashboard",
      },
    },
  },
  {
    timestamps: true,
    versionKey: false,
  },
);

const User = mongoose.model("User", userSchema);

export default User;
