import mongoose from "mongoose";

import Membership from "../models/Membership.js";
import Company from "../models/Company.js";
import AppError from "../utils/AppError.js";

function forbidden(
  message = "You do not have permission to perform this action.",
) {
  return new AppError(message, {
    statusCode: 403,
    code: "INSUFFICIENT_COMPANY_PERMISSIONS",
  });
}

function notFound() {
  return new AppError("Company member not found.", {
    statusCode: 404,
    code: "MEMBER_NOT_FOUND",
  });
}

async function assertActiveCompany(companyId, session) {
  const company = await Company.findOne({
    _id: companyId,
    status: "ACTIVE",
  })
    .select("_id")
    .session(session)
    .lean();

  if (!company) {
    throw new AppError("Company not found.", {
      statusCode: 404,
      code: "COMPANY_NOT_FOUND",
    });
  }
}

export async function updateCompanyMemberRole({
  companyId,
  membershipId,
  actorId,
  actorRole,
  newRole,
}) {
  const session = await mongoose.startSession();

  try {
    let result;

    await session.withTransaction(async () => {
      await assertActiveCompany(companyId, session);

      const target = await Membership.findOne({
        _id: membershipId,
        company: companyId,
        status: "ACTIVE",
      }).session(session);

      if (!target) {
        throw notFound();
      }

      // Only the owner may change member roles.
      if (actorRole !== "OWNER") {
        throw forbidden("Only the company owner can change member roles.");
      }

      // Ordinary role changes cannot modify ownership.
      if (target.role === "OWNER") {
        throw forbidden(
          "Use the ownership transfer workflow to change an owner.",
        );
      }

      // Only an owner can assign ADMIN, enforced above.
      if (target.role === newRole) {
        result = {
          membershipId: target._id.toString(),
          role: target.role,
          status: target.status,
        };
        return;
      }

      target.role = newRole;
      await target.save({ session });

      result = {
        membershipId: target._id.toString(),
        role: target.role,
        status: target.status,
      };
    });

    return result;
  } finally {
    await session.endSession();
  }
}

export async function removeCompanyMember({
  companyId,
  membershipId,
  actorId,
  actorRole,
}) {
  const session = await mongoose.startSession();

  try {
    let result;

    await session.withTransaction(async () => {
      await assertActiveCompany(companyId, session);

      const target = await Membership.findOne({
        _id: membershipId,
        company: companyId,
        status: "ACTIVE",
      }).session(session);

      if (!target) {
        throw notFound();
      }

      if (actorRole !== "OWNER" && actorRole !== "ADMIN") {
        throw forbidden();
      }

      // Admins cannot remove owners or other admins.
      if (actorRole === "ADMIN" && ["OWNER", "ADMIN"].includes(target.role)) {
        throw forbidden("Admins cannot remove owners or other admins.");
      }

      // Do not allow an owner to remove themselves using
      // this endpoint. Use ownership transfer first.
      if (
        target.role === "OWNER" &&
        target.user.toString() === actorId.toString()
      ) {
        throw forbidden(
          "Transfer ownership before removing your own membership.",
        );
      }

      if (target.role === "OWNER") {
        const activeOwnerCount = await Membership.countDocuments({
          company: companyId,
          role: "OWNER",
          status: "ACTIVE",
        }).session(session);

        if (activeOwnerCount <= 1) {
          throw new AppError("The last active owner cannot be removed.", {
            statusCode: 409,
            code: "LAST_OWNER_PROTECTION",
          });
        }
      }

      target.status = "REMOVED";
      await target.save({ session });

      result = {
        membershipId: target._id.toString(),
        status: target.status,
      };
    });

    return result;
  } finally {
    await session.endSession();
  }
}
