import AppError from "../utils/AppError.js";
import { sendSuccess } from "../utils/apiResponse.js";

import {
  getProfile,
  updateProfile,
  changePassword,
  getProfileSecurity,
} from "../services/profileService.js";

import { recordRequestAuditEvent } from "../services/auditLogService.js";

/**
 * Get authenticated user ID from the session.
 */
const getSessionUserId = (req) =>
  req.session?.userId ??
  req.session?.user?.userId ??
  req.session?.user?._id ??
  req.session?.user?.id;

/**
 * Convert Express session regeneration into a Promise.
 */
const regenerateSession = (session) =>
  new Promise((resolve, reject) => {
    session.regenerate((error) => {
      if (error) {
        reject(error);
      } else {
        resolve();
      }
    });
  });

/**
 * Convert Express session saving into a Promise.
 */
const saveSession = (session) =>
  new Promise((resolve, reject) => {
    session.save((error) => {
      if (error) {
        reject(error);
      } else {
        resolve();
      }
    });
  });

/**
 * GET /api/v1/profile
 */
export async function getProfileController(req, res, next) {
  try {
    const userId = getSessionUserId(req);

    if (!userId) {
      throw new AppError("Authentication required.", {
        statusCode: 401,
        code: "UNAUTHENTICATED",
      });
    }

    const profile = await getProfile({ userId });

    return sendSuccess(res, {
      message: "Profile retrieved successfully.",
      data: { profile },
    });
  } catch (error) {
    return next(error);
  }
}

/**
 * PATCH /api/v1/profile
 */
export async function updateProfileController(req, res, next) {
  try {
    const userId = getSessionUserId(req);

    if (!userId) {
      throw new AppError("Authentication required.", {
        statusCode: 401,
        code: "UNAUTHENTICATED",
      });
    }

    const body = req.validated?.body;

    if (!body) {
      throw new AppError("Validated request body is missing.", {
        statusCode: 400,
        code: "INVALID_REQUEST_BODY",
      });
    }

    const profile = await updateProfile({
      userId,
      input: body,
    });

    await recordRequestAuditEvent(req, {
      action: "USER_PROFILE_UPDATED",
      entityType: "USER",
      entityId: userId,
      outcome: "SUCCESS",
      metadata: {
        updatedFields: Object.keys(body),
      },
    });

    return sendSuccess(res, {
      message: "Profile updated successfully.",
      data: { profile },
    });
  } catch (error) {
    return next(error);
  }
}

/**
 * POST /api/v1/profile/change-password
 */
export async function changePasswordController(req, res, next) {
  try {
    const userId = getSessionUserId(req);

    if (!userId) {
      throw new AppError("Authentication required.", {
        statusCode: 401,
        code: "UNAUTHENTICATED",
      });
    }

    const body = req.validated?.body;

    if (!body) {
      throw new AppError("Validated request body is missing.", {
        statusCode: 400,
        code: "INVALID_REQUEST_BODY",
      });
    }

    const result = await changePassword({
      userId,
      currentPassword: body.currentPassword,
      newPassword: body.newPassword,
    });

    // The password service has revoked all existing sessions.
    // Regenerate this browser's session to keep the current user signed in.
    await regenerateSession(req.session);

    req.session.userId = userId.toString();
    req.session.authenticatedAt = Date.now();

    await saveSession(req.session);

    await recordRequestAuditEvent(req, {
      action: "USER_PASSWORD_CHANGED",
      entityType: "USER",
      entityId: userId,
      outcome: "SUCCESS",
      metadata: {
        method: "AUTHENTICATED_PROFILE",
      },
    });

    return sendSuccess(res, {
      message: "Password changed successfully.",
      data: {
        passwordChangedAt: result.passwordChangedAt,
      },
    });
  } catch (error) {
    return next(error);
  }
}

//  GET /api/v1/profile/security
export async function getProfileSecurityController(req, res, next) {
  try {
    const userId = getSessionUserId(req);

    if (!userId) {
      throw new AppError("Authentication required.", {
        statusCode: 401,
        code: "UNAUTHENTICATED",
      });
    }

    const security = await getProfileSecurity({ userId });

    return sendSuccess(res, {
      message: "Account security information retrieved successfully.",
      data: { security },
    });
  } catch (error) {
    return next(error);
  }
}
