import mongoose from "mongoose";

import User from "../models/User.js";
import AppError from "../utils/AppError.js";

export async function requirePasswordChangeAuth(req, res, next) {
  try {
    // Only invitation password-change sessions are allowed.
    if (req.session?.passwordChangeOnly !== true) {
      return next(
        new AppError("Password change authorization required.", {
          statusCode: 401,
          code: "UNAUTHENTICATED",
        }),
      );
    }

    const userId = req.session?.userId;

    if (!userId || !mongoose.isValidObjectId(userId)) {
      return next(
        new AppError("Invalid authentication session.", {
          statusCode: 401,
          code: "UNAUTHENTICATED",
        }),
      );
    }

    // Load invitation-related fields explicitly because they are select:false.
    const user = await User.findById(userId).select(
      "+mustChangePassword +temporaryPasswordExpiresAt",
    );

    if (!user || user.status !== "ACTIVE") {
      return next(
        new AppError("Your account is not active.", {
          statusCode: 403,
          code: "ACCOUNT_NOT_ACTIVE",
        }),
      );
    }

    // Ensure this user is still required to change the temporary password.
    if (user.mustChangePassword !== true) {
      return next(
        new AppError("Password change is no longer required.", {
          statusCode: 403,
          code: "PASSWORD_CHANGE_NOT_REQUIRED",
        }),
      );
    }

    // Verify temporary password expiry.
    if (
      !user.temporaryPasswordExpiresAt ||
      user.temporaryPasswordExpiresAt.getTime() <= Date.now()
    ) {
      return next(
        new AppError(
          "Your temporary password has expired. Please contact your company administrator for a new invitation.",
          {
            statusCode: 401,
            code: "TEMPORARY_PASSWORD_EXPIRED",
          },
        ),
      );
    }

    // Attach the verified user for the password-change controller.
    req.passwordChangeUser = user;

    return next();
  } catch (error) {
    return next(error);
  }
}
