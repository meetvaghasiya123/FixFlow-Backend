import mongoose from "mongoose";
import Membership from "../models/Membership.js";
import AppError from "../utils/AppError.js";

export async function requireCompanyMembership(req, res, next) {
  try {
    const userId =
      req.session?.userId ??
      req.session?.user?.userId ??
      req.session?.user?._id ??
      req.session?.user?.id;

    const companyId = req.session?.activeCompanyId;

    if (!userId || !mongoose.isValidObjectId(userId)) {
      throw new AppError("Authentication required.", {
        statusCode: 401,
        code: "UNAUTHENTICATED",
      });
    }

    if (!companyId || !mongoose.isValidObjectId(companyId)) {
      throw new AppError("Select a workspace first.", {
        statusCode: 400,
        code: "WORKSPACE_NOT_SELECTED",
      });
    }

    const membership = await Membership.findOne({
      user: userId,
      company: companyId,
      status: "ACTIVE",
    }).populate({
      path: "company",
      select: "_id name slug status platformStatus timezone settings",
    });

    if (!membership || !membership.company) {
      throw new AppError("Workspace access denied.", {
        statusCode: 403,
        code: "WORKSPACE_ACCESS_DENIED",
      });
    }

    const company = membership.company;

    // Block tenant API access when the platform suspends a company.
    if (company.platformStatus === "SUSPENDED") {
      throw new AppError(
        "This workspace has been suspended by the platform administrator.",
        {
          statusCode: 403,
          code: "COMPANY_SUSPENDED",
        },
      );
    }

    // Only active companies can access normal tenant APIs.
    if (company.status !== "ACTIVE") {
      throw new AppError("This workspace is not active.", {
        statusCode: 403,
        code: "WORKSPACE_INACTIVE",
      });
    }

    // Attach database-verified authorization context.
    req.company = company;
    req.companyId = company._id.toString();

    req.membership = {
      id: membership._id.toString(),
      userId: membership.user.toString(),
      companyId: company._id.toString(),
      role: membership.role,
      status: membership.status,
    };

    return next();
  } catch (error) {
    return next(error);
  }
}
