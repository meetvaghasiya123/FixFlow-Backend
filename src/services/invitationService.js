import { randomBytes, createHash } from "node:crypto";
import mongoose from "mongoose";

import Invitation from "../models/Invitation.js";
import Company from "../models/Company.js";
import User from "../models/User.js";
import Membership from "../models/Membership.js";

import AppError from "../utils/AppError.js";
import { sendInvitationEmail } from "../config/email.js";

import {
  generateTemporaryPassword,
  hashPassword,
  getTemporaryPasswordExpiry,
} from "./authService.js";

const INVITATION_EXPIRY_MS = 7 * 24 * 60 * 60 * 1000;

const hashToken = (token) => createHash("sha256").update(token).digest("hex");

function createInvitationError(message, statusCode, code) {
  return new AppError(message, { statusCode, code });
}

function invalidateInvitationSecrets() {
  return {
    $unset: {
      tokenHash: 1,
      temporaryPasswordHash: 1,
      temporaryPasswordExpiresAt: 1,
    },
  };
}

// CREATE INVITATION
export async function createInvitation({
  companyId,
  inviterId,
  inviterRole,
  email,
  role,
}) {
  // Only OWNER can invite another ADMIN.
  if (role === "ADMIN" && inviterRole !== "OWNER") {
    throw createInvitationError(
      "Only the company owner can invite an admin.",
      403,
      "INVITATION_ROLE_NOT_ALLOWED",
    );
  }

  const company = await Company.findOne({
    _id: companyId,
    status: "ACTIVE",
  })
    .select("_id name")
    .lean();

  if (!company) {
    throw createInvitationError("Company not found.", 404, "COMPANY_NOT_FOUND");
  }

  const normalizedEmail = email.trim().toLowerCase();
  const now = new Date();

  await Invitation.updateMany(
    {
      company: companyId,
      email: normalizedEmail,
      status: "PENDING",
      expiresAt: { $lte: now },
    },
    {
      $set: { status: "EXPIRED" },
      ...invalidateInvitationSecrets(),
    },
  );

  const existingInvitation = await Invitation.findOne({
    company: companyId,
    email: normalizedEmail,
    status: "PENDING",
    expiresAt: { $gt: now },
  })
    .select("_id")
    .lean();

  if (existingInvitation) {
    throw createInvitationError(
      "A pending invitation already exists for this email.",
      409,
      "INVITATION_ALREADY_PENDING",
    );
  }

  // Determine whether this email already belongs to a FixFlow account.
  const existingUser = await User.findOne({
    email: normalizedEmail,
  })
    .select("_id")
    .lean();

  let temporaryPassword = null;
  let temporaryPasswordHash = null;
  let temporaryPasswordExpiresAt = null;

  // Only new accounts receive a temporary password.
  if (!existingUser) {
    temporaryPassword = generateTemporaryPassword();
    temporaryPasswordHash = await hashPassword(temporaryPassword);
    temporaryPasswordExpiresAt = getTemporaryPasswordExpiry();
  }

  const token = randomBytes(32).toString("hex");
  const tokenHash = hashToken(token);
  const expiresAt = new Date(now.getTime() + INVITATION_EXPIRY_MS);

  let invitation;

  try {
    invitation = await Invitation.create({
      company: companyId,
      email: normalizedEmail,
      role,
      invitedBy: inviterId,
      tokenHash,
      temporaryPasswordHash,
      temporaryPasswordExpiresAt,
      expiresAt,
      status: "PENDING",
    });
  } catch (error) {
    if (error.code === 11000) {
      throw createInvitationError(
        "A pending invitation already exists for this email.",
        409,
        "INVITATION_ALREADY_PENDING",
      );
    }

    throw error;
  }

  try {
    await sendInvitationEmail({
      email: normalizedEmail,
      companyName: company.name,
      role,
      token,
      expiresAt,
      temporaryPassword,
    });
  } catch {
    await Invitation.updateOne(
      {
        _id: invitation._id,
        status: "PENDING",
      },
      {
        $set: {
          status: "REVOKED",
          revokedAt: new Date(),
        },
        ...invalidateInvitationSecrets(),
      },
    );

    throw createInvitationError(
      "The invitation email could not be sent.",
      502,
      "INVITATION_EMAIL_FAILED",
    );
  }

  return {
    id: invitation._id.toString(),
    email: invitation.email,
    role: invitation.role,
    status: invitation.status,
    expiresAt: invitation.expiresAt,
    createdAt: invitation.createdAt,
  };
}

// ACCEPT INVITATION - EXISTING ACCOUNT
export async function acceptInvitation({ userId, token }) {
  const tokenHash = hashToken(token);
  const now = new Date();

  const session = await mongoose.startSession();

  try {
    let result;

    await session.withTransaction(async () => {
      const user = await User.findOne({
        _id: userId,
        status: "ACTIVE",
        emailVerifiedAt: { $ne: null },
      })
        .select("_id email status emailVerifiedAt")
        .session(session)
        .lean();

      if (!user) {
        throw createInvitationError(
          "An active account with a verified email is required.",
          403,
          "VERIFIED_ACCOUNT_REQUIRED",
        );
      }

      const invitation = await Invitation.findOne({
        tokenHash,
        status: "PENDING",
        expiresAt: { $gt: now },
      })
        .select("+tokenHash")
        .session(session);

      if (!invitation) {
        throw createInvitationError(
          "The invitation is invalid, expired, revoked, or already used.",
          400,
          "INVITATION_INVALID",
        );
      }

      if (user.email.toLowerCase() !== invitation.email.toLowerCase()) {
        throw createInvitationError(
          "This invitation was sent to a different email address.",
          403,
          "INVITATION_EMAIL_MISMATCH",
        );
      }

      if (invitation.temporaryPasswordHash) {
        throw createInvitationError(
          "This invitation requires the new-account acceptance process.",
          400,
          "NEW_ACCOUNT_ACCEPTANCE_REQUIRED",
        );
      }

      const company = await Company.findOne({
        _id: invitation.company,
        status: "ACTIVE",
      })
        .select("_id name slug")
        .session(session)
        .lean();

      if (!company) {
        throw createInvitationError(
          "Company not found.",
          404,
          "COMPANY_NOT_FOUND",
        );
      }

      let membership = await Membership.findOne({
        user: user._id,
        company: company._id,
      }).session(session);

      if (membership) {
        if (
          membership.status === "ACTIVE" ||
          membership.status === "SUSPENDED"
        ) {
          throw createInvitationError(
            "You already have a membership for this company.",
            409,
            "MEMBERSHIP_ALREADY_EXISTS",
          );
        }

        membership.role = invitation.role;
        membership.status = "ACTIVE";
        membership.joinedAt = now;

        await membership.save({ session });
      } else {
        [membership] = await Membership.create(
          [
            {
              user: user._id,
              company: company._id,
              role: invitation.role,
              status: "ACTIVE",
              joinedAt: now,
            },
          ],
          { session },
        );
      }

      // Consume the invitation only once.
      const consumedInvitation = await Invitation.updateOne(
        {
          _id: invitation._id,
          tokenHash,
          status: "PENDING",
          expiresAt: { $gt: now },
        },
        {
          $set: {
            status: "ACCEPTED",
            acceptedAt: now,
          },
          ...invalidateInvitationSecrets(),
        },
        { session },
      );

      if (consumedInvitation.modifiedCount !== 1) {
        throw createInvitationError(
          "The invitation has already been used.",
          409,
          "INVITATION_ALREADY_USED",
        );
      }

      result = {
        company: {
          id: company._id.toString(),
          name: company.name,
          slug: company.slug,
        },
        membership: {
          id: membership._id.toString(),
          role: membership.role,
          status: membership.status,
          joinedAt: membership.joinedAt,
        },
      };
    });

    return result;
  } catch (error) {
    if (error.code === 11000) {
      throw createInvitationError(
        "A membership already exists for this company.",
        409,
        "MEMBERSHIP_ALREADY_EXISTS",
      );
    }

    throw error;
  } finally {
    await session.endSession();
  }
}

// ACCEPT INVITATION - NEW ACCOUNT
export async function acceptNewInvitation({ token, fullName }) {
  const tokenHash = hashToken(token);
  const now = new Date();

  const normalizedFullName = fullName.trim();

  if (normalizedFullName.length < 2 || normalizedFullName.length > 100) {
    throw createInvitationError(
      "Full name must contain between 2 and 100 characters.",
      400,
      "INVALID_FULL_NAME",
    );
  }

  const session = await mongoose.startSession();

  try {
    let result;

    await session.withTransaction(async () => {
      const invitation = await Invitation.findOne({
        tokenHash,
        status: "PENDING",
        expiresAt: { $gt: now },
      })
        .select("+tokenHash +temporaryPasswordHash +temporaryPasswordExpiresAt")
        .session(session);

      if (!invitation) {
        throw createInvitationError(
          "The invitation is invalid, expired, revoked, or already used.",
          400,
          "INVITATION_INVALID",
        );
      }

      if (
        !invitation.temporaryPasswordHash ||
        !invitation.temporaryPasswordExpiresAt
      ) {
        throw createInvitationError(
          "This invitation belongs to an existing FixFlow account. Please log in using your existing password.",
          409,
          "EXISTING_ACCOUNT_INVITATION",
        );
      }

      if (invitation.temporaryPasswordExpiresAt <= now) {
        throw createInvitationError(
          "The temporary password has expired. Ask the inviter to resend the invitation.",
          400,
          "TEMPORARY_PASSWORD_EXPIRED",
        );
      }

      const existingUser = await User.findOne({
        email: invitation.email,
      })
        .select("_id")
        .session(session)
        .lean();

      if (existingUser) {
        throw createInvitationError(
          "An account already exists with this email. Please log in using your existing password and accept the invitation.",
          409,
          "ACCOUNT_ALREADY_EXISTS",
        );
      }

      const company = await Company.findOne({
        _id: invitation.company,
        status: "ACTIVE",
      })
        .select("_id name slug")
        .session(session)
        .lean();

      if (!company) {
        throw createInvitationError(
          "Company not found.",
          404,
          "COMPANY_NOT_FOUND",
        );
      }

      const [user] = await User.create(
        [
          {
            fullName: normalizedFullName,
            email: invitation.email,
            passwordHash: invitation.temporaryPasswordHash,
            status: "ACTIVE",
            emailVerifiedAt: now,
            mustChangePassword: true,
            temporaryPasswordExpiresAt: invitation.temporaryPasswordExpiresAt,
          },
        ],
        { session },
      );

      const [membership] = await Membership.create(
        [
          {
            user: user._id,
            company: company._id,
            role: invitation.role,
            status: "ACTIVE",
            joinedAt: now,
          },
        ],
        { session },
      );

      const consumedInvitation = await Invitation.updateOne(
        {
          _id: invitation._id,
          tokenHash,
          status: "PENDING",
          expiresAt: { $gt: now },
        },
        {
          $set: {
            status: "ACCEPTED",
            acceptedAt: now,
          },
          ...invalidateInvitationSecrets(),
        },
        { session },
      );

      if (consumedInvitation.modifiedCount !== 1) {
        throw createInvitationError(
          "The invitation has already been used.",
          409,
          "INVITATION_ALREADY_USED",
        );
      }

      result = {
        user: {
          id: user._id.toString(),
          fullName: user.fullName,
          email: user.email,
        },
        company: {
          id: company._id.toString(),
          name: company.name,
          slug: company.slug,
        },
        membership: {
          id: membership._id.toString(),
          role: membership.role,
          status: membership.status,
          joinedAt: membership.joinedAt,
        },
        requiresPasswordChange: true,
      };
    });

    return result;
  } catch (error) {
    if (error.code === 11000) {
      throw createInvitationError(
        "An account or membership already exists for this invitation.",
        409,
        "INVITATION_ACCOUNT_CONFLICT",
      );
    }

    throw error;
  } finally {
    await session.endSession();
  }
}

// LIST COMPANY INVITATIONS
export async function listCompanyInvitations({ companyId }) {
  const now = new Date();

  await Invitation.updateMany(
    {
      company: companyId,
      status: "PENDING",
      expiresAt: { $lte: now },
    },
    {
      $set: { status: "EXPIRED" },
      ...invalidateInvitationSecrets(),
    },
  );

  const invitations = await Invitation.find({
    company: companyId,
  })
    .select("-tokenHash")
    .populate({
      path: "invitedBy",
      select: "fullName email",
    })
    .sort({ createdAt: -1 })
    .limit(100)
    .lean();

  return invitations.map((invitation) => ({
    id: invitation._id.toString(),
    email: invitation.email,
    role: invitation.role,
    status: invitation.status,
    expiresAt: invitation.expiresAt,
    acceptedAt: invitation.acceptedAt,
    revokedAt: invitation.revokedAt,
    createdAt: invitation.createdAt,
    invitedBy: invitation.invitedBy
      ? {
          id: invitation.invitedBy._id.toString(),
          fullName: invitation.invitedBy.fullName,
          email: invitation.invitedBy.email,
        }
      : null,
  }));
}

// REVOKE COMPANY INVITATION
export async function revokeCompanyInvitation({ companyId, invitationId }) {
  const now = new Date();

  const invitation = await Invitation.findOneAndUpdate(
    {
      _id: invitationId,
      company: companyId,
      status: "PENDING",
      expiresAt: { $gt: now },
    },
    {
      $set: {
        status: "REVOKED",
        revokedAt: now,
      },
      ...invalidateInvitationSecrets(),
    },
    { new: true },
  ).select("-tokenHash");

  if (!invitation) {
    throw createInvitationError(
      "Pending invitation not found. It may have expired or already been used.",
      404,
      "INVITATION_NOT_FOUND",
    );
  }

  return {
    id: invitation._id.toString(),
    email: invitation.email,
    role: invitation.role,
    status: invitation.status,
    revokedAt: invitation.revokedAt,
  };
}

// RESEND COMPANY INVITATION
export async function resendCompanyInvitation({ companyId, invitationId }) {
  const now = new Date();

  // Load the secret fields only for this internal operation.
  const currentInvitation = await Invitation.findOne({
    _id: invitationId,
    company: companyId,
    status: "PENDING",
    expiresAt: { $gt: now },
  }).select("+tokenHash +temporaryPasswordHash");

  if (!currentInvitation) {
    throw createInvitationError(
      "Pending invitation not found. It may have expired or already been used.",
      404,
      "INVITATION_NOT_FOUND",
    );
  }

  const company = await Company.findOne({
    _id: companyId,
    status: "ACTIVE",
  })
    .select("name")
    .lean();

  if (!company) {
    throw createInvitationError("Company not found.", 404, "COMPANY_NOT_FOUND");
  }

  const token = randomBytes(32).toString("hex");
  const newTokenHash = hashToken(token);
  const expiresAt = new Date(now.getTime() + INVITATION_EXPIRY_MS);

  let temporaryPassword = null;
  let temporaryPasswordHash = null;
  let temporaryPasswordExpiresAt = null;

  // Existing-account invitations do not receive a temporary password.
  if (currentInvitation.temporaryPasswordHash) {
    temporaryPassword = generateTemporaryPassword();
    temporaryPasswordHash = await hashPassword(temporaryPassword);
    temporaryPasswordExpiresAt = getTemporaryPasswordExpiry();
  }

  const updateFields = {
    tokenHash: newTokenHash,
    expiresAt,
  };

  if (temporaryPasswordHash) {
    updateFields.temporaryPasswordHash = temporaryPasswordHash;
    updateFields.temporaryPasswordExpiresAt = temporaryPasswordExpiresAt;
  }

  const updatedInvitation = await Invitation.findOneAndUpdate(
    {
      _id: currentInvitation._id,
      company: companyId,
      status: "PENDING",
      tokenHash: currentInvitation.tokenHash,
      expiresAt: { $gt: now },
    },
    {
      $set: updateFields,
    },
    { new: true },
  );

  if (!updatedInvitation) {
    throw createInvitationError(
      "The invitation changed while it was being resent. Please try again.",
      409,
      "INVITATION_UPDATE_CONFLICT",
    );
  }

  try {
    await sendInvitationEmail({
      email: updatedInvitation.email,
      companyName: company.name,
      role: updatedInvitation.role,
      token,
      expiresAt,
      temporaryPassword,
    });
  } catch {
    await Invitation.updateOne(
      {
        _id: updatedInvitation._id,
        status: "PENDING",
        tokenHash: newTokenHash,
      },
      {
        $set: {
          status: "REVOKED",
          revokedAt: new Date(),
        },
        ...invalidateInvitationSecrets(),
      },
    );

    throw createInvitationError(
      "The invitation email could not be sent.",
      502,
      "INVITATION_EMAIL_FAILED",
    );
  }

  return {
    id: updatedInvitation._id.toString(),
    email: updatedInvitation.email,
    role: updatedInvitation.role,
    status: updatedInvitation.status,
    expiresAt: updatedInvitation.expiresAt,
  };
}
