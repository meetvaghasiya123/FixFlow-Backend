import mongoose from "mongoose";

import AppError from "../utils/AppError.js";

export function requireAuth(req, res, next) {
  // Temporary onboarding sessions cannot access normal application APIs.
  if (req.session?.onboardingOnly === true) {
    return next(
      new AppError("Please sign in to access this resource.", {
        statusCode: 401,
        code: "UNAUTHENTICATED",
      }),
    );
  }

  // Invitation users must complete password setup first.
  if (req.session?.passwordChangeOnly === true) {
    return next(
      new AppError("Please set your new password to continue.", {
        statusCode: 403,
        code: "PASSWORD_CHANGE_REQUIRED",
      }),
    );
  }

  const userId =
    req.session?.userId ??
    req.session?.user?.userId ??
    req.session?.user?._id ??
    req.session?.user?.id;

  if (!userId || !mongoose.isValidObjectId(userId)) {
    return next(
      new AppError("Authentication required.", {
        statusCode: 401,
        code: "UNAUTHENTICATED",
      }),
    );
  }

  return next();
}
