import mongoose from "mongoose";

import User from "../models/User.js";
import AppError from "../utils/AppError.js";

export async function requireOnboardingAuth(req, res, next) {
  try {
    const session = req.session;

    if (
      !session ||
      session.onboardingOnly !== true ||
      !session.userId ||
      !mongoose.isValidObjectId(session.userId)
    ) {
      throw new AppError("A valid onboarding session is required.", {
        statusCode: 401,
        code: "ONBOARDING_SESSION_REQUIRED",
      });
    }

    const expiresAt = Number(session.onboardingExpiresAt);

    if (!Number.isFinite(expiresAt) || expiresAt <= Date.now()) {
      return session.destroy((destroyError) => {
        if (destroyError) {
          return next(destroyError);
        }

        return next(
          new AppError(
            "Your onboarding session has expired. Please sign in again.",
            {
              statusCode: 401,
              code: "ONBOARDING_SESSION_EXPIRED",
            },
          ),
        );
      });
    }

    const user = await User.findById(session.userId);

    if (!user || user.status !== "ACTIVE" || !user.emailVerifiedAt) {
      throw new AppError("Your onboarding session is no longer valid.", {
        statusCode: 401,
        code: "ONBOARDING_SESSION_INVALID",
      });
    }

    // Attach verified user information to the request.
    req.onboardingUser = user;
    req.onboardingUserId = user._id.toString();

    return next();
  } catch (error) {
    return next(error);
  }
}
