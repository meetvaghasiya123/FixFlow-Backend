import argon2 from "argon2";

import User from "../models/User.js";
import AppError from "../utils/AppError.js";
import { randomBytes, createHash } from "node:crypto";
import { sendVerificationEmail } from "../config/email.js";
import { sendPasswordResetEmail } from "../config/email.js";
import { revokeUserSessions } from "./sessionService.js";

const passwordHashOptions = {
  type: argon2.argon2id,
  memoryCost: 19456,
  timeCost: 2,
  parallelism: 1,
};

// export async function signupUser({ fullName, email, password }) {
//   const passwordHash = await argon2.hash(password, passwordHashOptions);

//   try {
//     const user = await User.create({
//       fullName,
//       email,
//       passwordHash,
//       status: "PENDING_EMAIL_VERIFICATION",
//     });

//     return {
//       id: user._id.toString(),
//       fullName: user.fullName,
//       email: user.email,
//       status: user.status,
//       createdAt: user.createdAt,
//     };
//   } catch (error) {
//     if (error.code === 11000 && error.keyPattern?.email) {
//       throw new AppError("An account with this email already exists.", {
//         statusCode: 409,
//         code: "EMAIL_ALREADY_EXISTS",
//       });
//     }

//     throw error;
//   }
// }

export async function signupUser({ fullName, email, password }) {
  const passwordHash = await argon2.hash(password, passwordHashOptions);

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
    // Don't log the verification token or email credentials.
    console.error("Verification email delivery failed:", error.message);

    // Remove the account so it cannot remain stuck without a verification email.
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
  const user = await User.findOne({ email }).select("+passwordHash");

  if (!user) {
    throw new AppError("Invalid email or password.", {
      statusCode: 401,
      code: "INVALID_CREDENTIALS",
    });
  }

  const passwordMatches = await argon2.verify(user.passwordHash, password);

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
      new: true,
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

  // Use the same outward response whether or not the account exists.
  if (!user) {
    return;
  }

  const verificationToken = randomBytes(32).toString("hex");

  const tokenHash = createHash("sha256")
    .update(verificationToken)
    .digest("hex");

  const expiresAt = new Date(Date.now() + 30 * 60 * 1000);

  // Rotate the token before sending the new email.
  user.emailVerificationTokenHash = tokenHash;
  user.emailVerificationTokenExpiresAt = expiresAt;
  await user.save();

  try {
    await sendVerificationEmail({
      email: user.email,
      token: verificationToken,
    });
  } catch (error) {
    // Never log the raw verification token or SMTP credentials.
    console.error("Resend verification email failed:", error.message);
    // Keep the response generic to avoid exposing whether an account exists.
  }
}

export async function requestPasswordReset({ email }) {
  const user = await User.findOne({
    email,
    status: "ACTIVE",
  });

  // Always return the same outward response.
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
    // Invalidate the token if email delivery fails.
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

  user.passwordHash = await argon2.hash(newPassword, passwordHashOptions);

  user.passwordChangedAt = new Date();
  user.passwordResetTokenHash = undefined;
  user.passwordResetTokenExpiresAt = undefined;

  await user.save();
  await revokeUserSessions(user._id.toString());

  return {
    id: user._id.toString(),
    email: user.email,
    passwordChangedAt: user.passwordChangedAt,
  };
}
