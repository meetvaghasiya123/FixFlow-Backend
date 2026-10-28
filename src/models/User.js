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
  },
  {
    timestamps: true,
    versionKey: false,
  },
);

const User = mongoose.model("User", userSchema);

export default User;
