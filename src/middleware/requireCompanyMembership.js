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
    })
      // .populate({
      //   path: "company",
      //   match: { status: "ACTIVE" },
      //   select: "_id name slug status platformStatus timezone settings",
      // })
      // .lean();

      .populate({
        path: "company",
        match: {
          status: "ACTIVE",
          platformStatus: "ACTIVE",
        },
        select: "_id name slug status platformStatus timezone settings",
      });

    if (!membership || !membership.company) {
      throw new AppError("Workspace access denied.", {
        statusCode: 403,
        code: "WORKSPACE_ACCESS_DENIED",
      });
    }

    const company = membership.company;

    // A platform administrator's suspension must block tenant API access.
    if (company.platformStatus === "SUSPENDED") {
      throw new AppError(
        "This workspace has been suspended by the platform administrator.",
        {
          statusCode: 403,
          code: "COMPANY_SUSPENDED",
        },
      );
    }

    // Attach only database-verified authorization context.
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

// import mongoose from "mongoose";
// import Membership from "../models/Membership.js";
// import AppError from "../utils/AppError.js";

// export async function requireCompanyMembership(req, res, next) {
//   try {
//     const userId = req.session?.userId;
//     const companyId = req.session?.activeCompanyId;

//     if (!userId) {
//       throw new AppError("Authentication required.", {
//         statusCode: 401,
//         code: "UNAUTHENTICATED",
//       });
//     }

//     if (!companyId || !mongoose.isValidObjectId(companyId)) {
//       throw new AppError("Select a workspace first.", {
//         statusCode: 400,
//         code: "WORKSPACE_NOT_SELECTED",
//       });
//     }

//     const membership = await Membership.findOne({
//       user: userId,
//       company: companyId,
//       status: "ACTIVE",
//     })
//       .populate({
//         path: "company",
//         match: { status: "ACTIVE" },
//         select: "_id name slug status timezone settings",
//       })
//       .lean();

//     if (!membership || !membership.company) {
//       throw new AppError("Workspace access denied.", {
//         statusCode: 403,
//         code: "WORKSPACE_ACCESS_DENIED",
//       });
//     }

//     // Attach verified, database-backed authorization context.
//     req.company = membership.company;
//     req.companyId = membership.company._id.toString();
//     req.membership = {
//       id: membership._id.toString(),
//       userId: membership.user.toString(),
//       companyId: membership.company._id.toString(),
//       role: membership.role,
//       status: membership.status,
//     };

//     return next();
//   } catch (error) {
//     return next(error);
//   }
// }
