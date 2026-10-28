import { randomBytes, createHash } from "node:crypto";

import Invitation from "../models/Invitation.js";
import Company from "../models/Company.js";
import AppError from "../utils/AppError.js";
import { sendInvitationEmail } from "../config/email.js";
import mongoose from "mongoose";
import User from "../models/User.js";
import Membership from "../models/Membership.js";

const INVITATION_EXPIRY_MS = 7 * 24 * 60 * 60 * 1000;

const hashToken = (token) => createHash("sha256").update(token).digest("hex");

export async function createInvitation({
  companyId,
  inviterId,
  inviterRole,
  email,
  role,
}) {
  // An admin cannot grant another user admin privileges.
  // Only the owner can invite an ADMIN.
  if (role === "ADMIN" && inviterRole !== "OWNER") {
    throw new AppError("Only the company owner can invite an admin.", {
      statusCode: 403,
      code: "INVITATION_ROLE_NOT_ALLOWED",
    });
  }

  const company = await Company.findOne({
    _id: companyId,
    status: "ACTIVE",
  })
    .select("_id name")
    .lean();

  if (!company) {
    throw new AppError("Company not found.", {
      statusCode: 404,
      code: "COMPANY_NOT_FOUND",
    });
  }

  const normalizedEmail = email.trim().toLowerCase();
  const now = new Date();

  // Expire stale invitations before creating a replacement.
  await Invitation.updateMany(
    {
      company: companyId,
      email: normalizedEmail,
      status: "PENDING",
      expiresAt: { $lte: now },
    },
    {
      $set: { status: "EXPIRED" },
    },
  );

  const existingInvitation = await Invitation.findOne({
    company: companyId,
    email: normalizedEmail,
    status: "PENDING",
    expiresAt: { $gt: now },
  }).select("_id");

  if (existingInvitation) {
    throw new AppError("A pending invitation already exists for this email.", {
      statusCode: 409,
      code: "INVITATION_ALREADY_PENDING",
    });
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
      expiresAt,
      status: "PENDING",
    });
  } catch (error) {
    // Handle concurrent requests hitting the unique index.
    if (error.code === 11000) {
      throw new AppError(
        "A pending invitation already exists for this email.",
        {
          statusCode: 409,
          code: "INVITATION_ALREADY_PENDING",
        },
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
    });
  } catch (error) {
    // Do not leave an invitation active if delivery failed.
    await Invitation.updateOne(
      {
        _id: invitation._id,
        status: "PENDING",
      },
      {
        $set: { status: "REVOKED", revokedAt: new Date() },
        $unset: { tokenHash: 1 },
      },
    );

    throw new AppError("The invitation email could not be sent.", {
      statusCode: 502,
      code: "INVITATION_EMAIL_FAILED",
    });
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
        throw new AppError(
          "An active account with a verified email is required.",
          {
            statusCode: 403,
            code: "VERIFIED_ACCOUNT_REQUIRED",
          },
        );
      }

      // Match the invitation token, status, and expiry atomically.
      const invitation = await Invitation.findOneAndUpdate(
        {
          tokenHash,
          status: "PENDING",
          expiresAt: { $gt: now },
        },
        {
          $set: {
            status: "ACCEPTED",
            acceptedAt: now,
          },
          $unset: {
            tokenHash: 1,
          },
        },
        {
          new: true,
          session,
        },
      );

      if (!invitation) {
        throw new AppError(
          "The invitation is invalid, expired, revoked, or already used.",
          {
            statusCode: 400,
            code: "INVITATION_INVALID",
          },
        );
      }

      if (user.email.toLowerCase() !== invitation.email.toLowerCase()) {
        throw new AppError(
          "This invitation was sent to a different email address.",
          {
            statusCode: 403,
            code: "INVITATION_EMAIL_MISMATCH",
          },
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
        throw new AppError("Company not found.", {
          statusCode: 404,
          code: "COMPANY_NOT_FOUND",
        });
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
          throw new AppError(
            "You already have a membership for this company.",
            {
              statusCode: 409,
              code: "MEMBERSHIP_ALREADY_EXISTS",
            },
          );
        }

        // A new valid invitation may restore a removed membership.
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
      throw new AppError("A membership already exists for this company.", {
        statusCode: 409,
        code: "MEMBERSHIP_ALREADY_EXISTS",
      });
    }

    throw error;
  } finally {
    await session.endSession();
  }
}

export async function listCompanyInvitations({ companyId }) {
  const now = new Date();

  // Mark expired invitations before returning the list.
  await Invitation.updateMany(
    {
      company: companyId,
      status: "PENDING",
      expiresAt: { $lte: now },
    },
    {
      $set: { status: "EXPIRED" },
      $unset: { tokenHash: 1 },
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
      $unset: {
        tokenHash: 1,
      },
    },
    { new: true },
  ).select("-tokenHash");

  if (!invitation) {
    throw new AppError(
      "Pending invitation not found. It may have expired or already been used.",
      {
        statusCode: 404,
        code: "INVITATION_NOT_FOUND",
      },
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

export async function resendCompanyInvitation({ companyId, invitationId }) {
  const now = new Date();

  // Rotate the token atomically. Only a valid pending invitation
  // belonging to this company can be updated.
  const token = randomBytes(32).toString("hex");
  const tokenHash = hashToken(token);

  const invitation = await Invitation.findOneAndUpdate(
    {
      _id: invitationId,
      company: companyId,
      status: "PENDING",
      expiresAt: { $gt: now },
    },
    {
      $set: {
        tokenHash,
        expiresAt: new Date(now.getTime() + INVITATION_EXPIRY_MS),
      },
    },
    { new: true },
  );

  if (!invitation) {
    throw new AppError(
      "Pending invitation not found. It may have expired or already been used.",
      {
        statusCode: 404,
        code: "INVITATION_NOT_FOUND",
      },
    );
  }

  const company = await Company.findOne({
    _id: companyId,
    status: "ACTIVE",
  })
    .select("name")
    .lean();

  if (!company) {
    await Invitation.updateOne(
      {
        _id: invitation._id,
        status: "PENDING",
        tokenHash,
      },
      {
        $set: {
          status: "REVOKED",
          revokedAt: new Date(),
        },
        $unset: { tokenHash: 1 },
      },
    );

    throw new AppError("Company not found.", {
      statusCode: 404,
      code: "COMPANY_NOT_FOUND",
    });
  }

  try {
    await sendInvitationEmail({
      email: invitation.email,
      companyName: company.name,
      role: invitation.role,
      token,
      expiresAt: invitation.expiresAt,
    });
  } catch {
    // Invalidate the rotated token if delivery fails.
    await Invitation.updateOne(
      {
        _id: invitation._id,
        status: "PENDING",
        tokenHash,
      },
      {
        $set: {
          status: "REVOKED",
          revokedAt: new Date(),
        },
        $unset: { tokenHash: 1 },
      },
    );

    throw new AppError("The invitation email could not be sent.", {
      statusCode: 502,
      code: "INVITATION_EMAIL_FAILED",
    });
  }

  return {
    id: invitation._id.toString(),
    email: invitation.email,
    role: invitation.role,
    status: invitation.status,
    expiresAt: invitation.expiresAt,
  };
}
