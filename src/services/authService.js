import argon2 from "argon2";
import { randomBytes, createHash } from "node:crypto";

import User from "../models/User.js";
import AppError from "../utils/AppError.js";

import {
  sendVerificationEmail,
  sendPasswordResetEmail,
} from "../config/email.js";

import { revokeUserSessions } from "./sessionService.js";

const passwordHashOptions = {
  type: argon2.argon2id,
  memoryCost: 19456,
  timeCost: 2,
  parallelism: 1,
};

const TEMPORARY_PASSWORD_EXPIRY_MS = 24 * 60 * 60 * 1000;

export function generateTemporaryPassword() {
  return randomBytes(24).toString("base64url");
}

export async function hashPassword(password) {
  return argon2.hash(password, passwordHashOptions);
}

export async function verifyPassword(passwordHash, password) {
  return argon2.verify(passwordHash, password);
}

export function getTemporaryPasswordExpiry() {
  return new Date(Date.now() + TEMPORARY_PASSWORD_EXPIRY_MS);
}

export async function signupUser({ fullName, email, password }) {
  const passwordHash = await hashPassword(password);

  const verificationToken = randomBytes(32).toString("hex");

  const emailVerificationTokenHash = createHash("sha256")
    .update(verificationToken)
    .digest("hex");

  const emailVerificationTokenExpiresAt = new Date(Date.now() + 30 * 60 * 1000);

  let user;

  try {
    user = await User.create({
      fullName,
      email,
      passwordHash,
      status: "PENDING_EMAIL_VERIFICATION",
      emailVerificationTokenHash,
      emailVerificationTokenExpiresAt,
    });
  } catch (error) {
    if (error.code === 11000 && error.keyPattern?.email) {
      throw new AppError("An account with this email already exists.", {
        statusCode: 409,
        code: "EMAIL_ALREADY_EXISTS",
      });
    }

    throw error;
  }

  try {
    await sendVerificationEmail({
      email: user.email,
      token: verificationToken,
    });
  } catch (error) {
    console.error("Verification email delivery failed:", error.message);

    await User.deleteOne({
      _id: user._id,
      status: "PENDING_EMAIL_VERIFICATION",
    });

    throw new AppError(
      "We could not send the verification email. Please try again.",
      {
        statusCode: 503,
        code: "VERIFICATION_EMAIL_UNAVAILABLE",
      },
    );
  }

  return {
    id: user._id.toString(),
    fullName: user.fullName,
    email: user.email,
    status: user.status,
    createdAt: user.createdAt,
  };
}

export async function authenticateUser({ email, password }) {
  const user = await User.findOne({ email }).select(
    "+passwordHash +mustChangePassword +temporaryPasswordExpiresAt",
  );

  if (!user) {
    throw new AppError("Invalid email or password.", {
      statusCode: 401,
      code: "INVALID_CREDENTIALS",
    });
  }

  const passwordMatches = await verifyPassword(user.passwordHash, password);

  if (!passwordMatches) {
    throw new AppError("Invalid email or password.", {
      statusCode: 401,
      code: "INVALID_CREDENTIALS",
    });
  }

  if (user.status === "PENDING_EMAIL_VERIFICATION") {
    throw new AppError("Email verification is required before login.", {
      statusCode: 403,
      code: "EMAIL_VERIFICATION_REQUIRED",
    });
  }

  if (user.status !== "ACTIVE") {
    throw new AppError("This account cannot sign in.", {
      statusCode: 403,
      code: "ACCOUNT_UNAVAILABLE",
    });
  }

  // Only invitation-created accounts enter this branch.
  if (user.mustChangePassword === true) {
    if (
      !user.temporaryPasswordExpiresAt ||
      user.temporaryPasswordExpiresAt <= new Date()
    ) {
      throw new AppError(
        "Your temporary password has expired. Ask the company administrator to resend your invitation.",
        {
          statusCode: 403,
          code: "TEMPORARY_PASSWORD_EXPIRED",
        },
      );
    }
  }

  user.lastLoginAt = new Date();
  await user.save();

  return user;
}

export function toPublicUser(user) {
  return {
    id: user._id.toString(),
    fullName: user.fullName,
    email: user.email,
    status: user.status,
    platformRole: user.platformRole ?? "USER",
    emailVerifiedAt: user.emailVerifiedAt,
    createdAt: user.createdAt,
  };
}

export async function verifyEmailToken({ token }) {
  const tokenHash = createHash("sha256").update(token).digest("hex");

  const user = await User.findOneAndUpdate(
    {
      emailVerificationTokenHash: tokenHash,
      emailVerificationTokenExpiresAt: { $gt: new Date() },
      status: "PENDING_EMAIL_VERIFICATION",
    },
    {
      $set: {
        status: "ACTIVE",
        emailVerifiedAt: new Date(),
      },
      $unset: {
        emailVerificationTokenHash: 1,
        emailVerificationTokenExpiresAt: 1,
      },
    },
    {
      returnDocument: "after",
      runValidators: true,
    },
  );

  if (!user) {
    throw new AppError(
      "This verification link is invalid, expired, or already used.",
      {
        statusCode: 400,
        code: "INVALID_OR_EXPIRED_VERIFICATION_TOKEN",
      },
    );
  }

  return {
    id: user._id.toString(),
    fullName: user.fullName,
    email: user.email,
    status: user.status,
    emailVerifiedAt: user.emailVerifiedAt,
  };
}

export async function resendVerificationEmail({ email }) {
  const user = await User.findOne({
    email,
    status: "PENDING_EMAIL_VERIFICATION",
  }).select("+emailVerificationTokenHash +emailVerificationTokenExpiresAt");

  if (!user) return;

  const verificationToken = randomBytes(32).toString("hex");

  const tokenHash = createHash("sha256")
    .update(verificationToken)
    .digest("hex");

  const expiresAt = new Date(Date.now() + 30 * 60 * 1000);

  user.emailVerificationTokenHash = tokenHash;
  user.emailVerificationTokenExpiresAt = expiresAt;

  await user.save();

  try {
    await sendVerificationEmail({
      email: user.email,
      token: verificationToken,
    });
  } catch (error) {
    console.error("Resend verification email failed:", error.message);
  }
}

export async function requestPasswordReset({ email }) {
  const user = await User.findOne({
    email,
    status: "ACTIVE",
  });

  if (!user) return;

  const token = randomBytes(32).toString("hex");

  const tokenHash = createHash("sha256").update(token).digest("hex");

  user.passwordResetTokenHash = tokenHash;
  user.passwordResetTokenExpiresAt = new Date(Date.now() + 15 * 60 * 1000);

  await user.save();

  try {
    await sendPasswordResetEmail({
      email: user.email,
      token,
    });
  } catch (error) {
    user.passwordResetTokenHash = undefined;
    user.passwordResetTokenExpiresAt = undefined;

    await user.save();

    console.error("Password reset email delivery failed:", error.message);
  }
}

export async function resetPassword({ token, newPassword }) {
  const tokenHash = createHash("sha256").update(token).digest("hex");

  const user = await User.findOne({
    passwordResetTokenHash: tokenHash,
    passwordResetTokenExpiresAt: { $gt: new Date() },
    status: "ACTIVE",
  }).select(
    "+passwordResetTokenHash +passwordResetTokenExpiresAt +passwordHash",
  );

  if (!user) {
    throw new AppError(
      "This password reset link is invalid, expired, or already used.",
      {
        statusCode: 400,
        code: "INVALID_OR_EXPIRED_RESET_TOKEN",
      },
    );
  }

  user.passwordHash = await hashPassword(newPassword);
  user.passwordChangedAt = new Date();
  user.passwordResetTokenHash = undefined;
  user.passwordResetTokenExpiresAt = undefined;

  // A normal password reset also resolves any outstanding forced change.
  user.mustChangePassword = false;
  user.temporaryPasswordExpiresAt = null;

  await user.save();

  await revokeUserSessions(user._id.toString());

  return {
    id: user._id.toString(),
    email: user.email,
    passwordChangedAt: user.passwordChangedAt,
  };
}

export async function completeInvitationPasswordChange({
  userId,
  newPassword,
}) {
  const now = new Date();
  const user = await User.findOneAndUpdate(
    {
      _id: userId,
      status: "ACTIVE",
      mustChangePassword: true,
      temporaryPasswordExpiresAt: { $gt: now },
    },
    {
      $set: {
        passwordHash: await hashPassword(newPassword),
        passwordChangedAt: now,
        mustChangePassword: false,
        temporaryPasswordExpiresAt: null,
      },
    },
    {
      returnDocument: "after",
      runValidators: true,
    },
  );

  if (!user) {
    const existingUser = await User.findById(userId).select(
      "+mustChangePassword +temporaryPasswordExpiresAt",
    );

    if (!existingUser || existingUser.status !== "ACTIVE") {
      throw new AppError("Your account is not available.", {
        statusCode: 401,
        code: "ACCOUNT_UNAVAILABLE",
      });
    }

    if (existingUser.mustChangePassword !== true) {
      throw new AppError("Password setup is not required for this account.", {
        statusCode: 409,
        code: "PASSWORD_CHANGE_NOT_REQUIRED",
      });
    }

    throw new AppError(
      "Your temporary password has expired. Ask the company administrator to resend your invitation.",
      {
        statusCode: 403,
        code: "TEMPORARY_PASSWORD_EXPIRED",
      },
    );
  }

  return {
    id: user._id.toString(),
    email: user.email,
    passwordChangedAt: user.passwordChangedAt,
  };
}
