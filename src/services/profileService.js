import argon2 from "argon2";

import User from "../models/User.js";
import AppError from "../utils/AppError.js";

import { revokeUserSessions } from "./sessionService.js";

const passwordHashOptions = {
  type: argon2.argon2id,
  memoryCost: 19456,
  timeCost: 2,
  parallelism: 1,
};

async function getActiveUser(userId, options = {}) {
  const query = User.findById(userId);

  if (options.includePasswordHash) {
    query.select("+passwordHash");
  }

  const user = await query;

  if (!user || user.status !== "ACTIVE") {
    throw new AppError("Authentication required.", {
      statusCode: 401,
      code: "UNAUTHENTICATED",
    });
  }

  return user;
}

function serializeProfile(user) {
  return {
    id: user._id.toString(),
    fullName: user.fullName,
    email: user.email,
    status: user.status,
    platformRole: user.platformRole,
    emailVerifiedAt: user.emailVerifiedAt,
    passwordChangedAt: user.passwordChangedAt,
    lastLoginAt: user.lastLoginAt,
    preferences: user.preferences,
    createdAt: user.createdAt,
    updatedAt: user.updatedAt,
  };
}

export async function getProfile({ userId }) {
  const user = await getActiveUser(userId);

  return serializeProfile(user);
}

export async function updateProfile({ userId, input }) {
  const user = await getActiveUser(userId);

  user.fullName = input.fullName;

  await user.save();

  return serializeProfile(user);
}

export async function changePassword({ userId, currentPassword, newPassword }) {
  const user = await getActiveUser(userId, {
    includePasswordHash: true,
  });

  const passwordMatches = await argon2.verify(
    user.passwordHash,
    currentPassword,
  );

  if (!passwordMatches) {
    throw new AppError("Current password is incorrect.", {
      statusCode: 400,
      code: "CURRENT_PASSWORD_INVALID",
    });
  }

  // Prevent changing the password to the existing password.
  const samePassword = await argon2.verify(user.passwordHash, newPassword);

  if (samePassword) {
    throw new AppError(
      "New password must be different from the current password.",
      {
        statusCode: 400,
        code: "PASSWORD_UNCHANGED",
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
    passwordChangedAt: user.passwordChangedAt,
  };
}

export async function getProfileSecurity({ userId }) {
  const user = await getActiveUser(userId);

  return {
    email: user.email,
    emailVerified: Boolean(user.emailVerifiedAt),
    emailVerifiedAt: user.emailVerifiedAt,
    accountStatus: user.status,
    passwordChangedAt: user.passwordChangedAt,
    lastLoginAt: user.lastLoginAt,
    accountCreatedAt: user.createdAt,
  };
}
