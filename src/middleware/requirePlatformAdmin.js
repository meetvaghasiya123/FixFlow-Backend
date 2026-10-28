import mongoose from "mongoose";
import User from "../models/User.js";
import AppError from "../utils/AppError.js";

const getSessionUserId = (session) =>
  session?.user?.userId ||
  session?.user?._id ||
  session?.user?.id ||
  session?.userId;

export const requirePlatformAdmin = async (req, res, next) => {
  try {
    if (!req.session) {
      throw new AppError("Authentication is required.", {
        statusCode: 401,
        code: "AUTHENTICATION_REQUIRED",
      });
    }

    const userId = getSessionUserId(req.session);

    if (!userId || !mongoose.isValidObjectId(userId)) {
      throw new AppError("Authentication is required.", {
        statusCode: 401,
        code: "AUTHENTICATION_REQUIRED",
      });
    }

    const user = await User.findById(userId)
      .select("_id platformRole status isActive")
      .lean();

    if (!user) {
      throw new AppError("Authentication is required.", {
        statusCode: 401,
        code: "AUTHENTICATION_REQUIRED",
      });
    }

    // Adapt this account-status check to your existing User schema.
    if (
      user.status === "SUSPENDED" ||
      user.status === "DISABLED" ||
      user.isActive === false
    ) {
      throw new AppError("This account is disabled.", {
        statusCode: 403,
        code: "ACCOUNT_DISABLED",
      });
    }

    if (user.platformRole !== "PLATFORM_ADMIN") {
      throw new AppError("Platform administrator access is required.", {
        statusCode: 403,
        code: "PLATFORM_ADMIN_REQUIRED",
      });
    }

    req.platformAdmin = {
      userId: user._id,
    };

    next();
  } catch (error) {
    next(error);
  }
};
