import User from "../models/User.js";
import AppError from "../utils/AppError.js";
import { env } from "../config/env.js";

import {
  signupUser,
  authenticateUser,
  toPublicUser,
  verifyEmailToken,
  resendVerificationEmail,
  requestPasswordReset,
  resetPassword,
  completeInvitationPasswordChange,
} from "../services/authService.js";

import { sendSuccess } from "../utils/apiResponse.js";
import { generateToken } from "../config/csrf.js";
import { recordAuditEvent } from "../services/auditLogService.js";
import Membership from "../models/Membership.js";

const getAuditRequestContext = (req) => ({
  requestId:
    req.requestId ??
    req.get?.("X-Request-Id") ??
    req.res?.getHeader?.("X-Request-Id"),
  ipAddress: req.ip,
  userAgent: req.get?.("User-Agent"),
});

const destroySession = (session) =>
  new Promise((resolve, reject) => {
    session.destroy((error) => {
      if (error) {
        reject(error);
      } else {
        resolve();
      }
    });
  });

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

const getEligibleMemberships = async (userId) => {
  const memberships = await Membership.find({
    user: userId,
    status: "ACTIVE",
  })
    .sort({ createdAt: -1 })
    .populate({
      path: "company",
      match: {
        status: "ACTIVE",
        platformStatus: { $ne: "SUSPENDED" },
      },
      select: "_id status platformStatus",
    })
    .lean();

  return memberships.filter((membership) => membership.company);
};

// export function getCsrfToken(req, res, next) {
//   try {
//     const csrfToken = generateToken(req);

//     return res.status(200).json({
//       success: true,
//       message: "CSRF token generated successfully.",
//       data: { csrfToken },
//       meta: {
//         requestId: res.getHeader("X-Request-Id"),
//       },
//     });
//   } catch (error) {
//     return next(error);
//   }
// }

export async function getCsrfToken(req, res, next) {
  try {
    const csrfToken = generateToken(req);

    // Explicitly persist the CSRF secret in the session store.
    await saveSession(req.session);

    // Prevent caching of session-specific CSRF tokens.
    res.setHeader("Cache-Control", "no-store, private");

    return res.status(200).json({
      success: true,
      message: "CSRF token generated successfully.",
      data: { csrfToken },
      meta: {
        requestId: res.getHeader("X-Request-Id"),
      },
    });
  } catch (error) {
    return next(error);
  }
}

export async function signup(req, res, next) {
  try {
    const body = req.validated?.body;

    if (!body) {
      throw new AppError("Validated request body is missing.", {
        statusCode: 400,
        code: "INVALID_REQUEST_BODY",
      });
    }

    const user = await signupUser(body);

    return sendSuccess(res, {
      statusCode: 201,
      message: "Account created. Verify your email before signing in.",
      data: { user },
    });
  } catch (error) {
    return next(error);
  }
}

export async function login(req, res, next) {
  try {
    const body = req.validated?.body;

    if (!body) {
      throw new AppError("Validated request body is missing.", {
        statusCode: 400,
        code: "INVALID_REQUEST_BODY",
      });
    }

    const { email, password } = body;
    let user;

    // Authenticate user using the existing Argon2id logic.
    try {
      user = await authenticateUser({ email, password });
    } catch (authenticationError) {
      try {
        await recordAuditEvent({
          actorType: "ANONYMOUS",
          action: "AUTH_LOGIN_FAILURE",
          outcome: "FAILURE",
          ...getAuditRequestContext(req),
          metadata: {
            method: "SESSION",
            reasonCode:
              typeof authenticationError?.code === "string"
                ? authenticationError.code.slice(0, 100)
                : "AUTHENTICATION_FAILED",
          },
        });
      } catch (auditError) {
        return next(auditError);
      }

      return next(authenticationError);
    }

    // INVITED USER PASSWORD CHANGE FLOW
    if (user.mustChangePassword === true) {
      // Find the invited user's eligible company membership.
      const memberships = await getEligibleMemberships(user._id);

      const activeMembership = memberships[0];

      const invitedCompanyId =
        activeMembership?.company?._id?.toString() ?? null;

      // Create a fresh restricted session.
      await regenerateSession(req.session);

      req.session.userId = user._id.toString();
      req.session.authenticatedAt = Date.now();
      req.session.passwordChangeOnly = true;

      // Restricted session expires after 15 minutes.
      req.session.cookie.maxAge = 15 * 60 * 1000;

      const csrfToken = generateToken(req);
      await saveSession(req.session);
      try {
        await recordAuditEvent({
          companyId: invitedCompanyId,
          actorId: user._id,
          actorType: "USER",
          action: "AUTH_LOGIN_SUCCESS",
          outcome: "SUCCESS",
          ...getAuditRequestContext(req),
          metadata: {
            method: "SESSION",
            requiresPasswordChange: true,
          },
        });
      } catch (auditError) {
        try {
          await destroySession(req.session);
        } catch {
          // Preserve the original audit error.
        }

        return next(auditError);
      }

      return sendSuccess(res, {
        message: "Login successful. Please set your new password.",
        data: {
          user: toPublicUser(user),
          requiresPasswordChange: true,
          csrfToken,
        },
      });
    }

    // NORMAL USER LOGIN FLOW
    const memberships = await getEligibleMemberships(user._id);

    const activeMembership = memberships[0];

    if (!activeMembership && user.platformRole !== "PLATFORM_ADMIN") {
      throw new AppError(
        "No active workspace is associated with this account.",
        {
          statusCode: 403,
          code: "ACTIVE_WORKSPACE_NOT_FOUND",
        },
      );
    }

    const activeCompanyId = activeMembership?.company?._id?.toString();
    await regenerateSession(req.session);

    req.session.userId = user._id.toString();
    req.session.authenticatedAt = Date.now();

    if (activeCompanyId) {
      req.session.activeCompanyId = activeCompanyId;
    }
    const csrfToken = generateToken(req);
    await saveSession(req.session);

    try {
      await recordAuditEvent({
        companyId: activeCompanyId,
        actorId: user._id,
        actorType: "USER",
        action: "AUTH_LOGIN_SUCCESS",
        outcome: "SUCCESS",
        ...getAuditRequestContext(req),
        metadata: {
          method: "SESSION",
        },
      });
    } catch (auditError) {
      try {
        await destroySession(req.session);
      } catch {
        // Preserve the original audit error.
      }

      return next(auditError);
    }

    return sendSuccess(res, {
      message: "Login successful.",
      data: {
        user: toPublicUser(user),
        activeCompanyId: activeCompanyId ?? null,
        csrfToken,
      },
    });
  } catch (error) {
    return next(error);
  }
}

export async function changeInvitationPassword(req, res, next) {
  try {
    const body = req.validated?.body;

    if (!body) {
      throw new AppError("Validated request body is missing.", {
        statusCode: 400,
        code: "INVALID_REQUEST_BODY",
      });
    }
    const user = req.passwordChangeUser;

    if (!user?._id) {
      throw new AppError("Password change authorization required.", {
        statusCode: 401,
        code: "UNAUTHENTICATED",
      });
    }
    const memberships = await getEligibleMemberships(user._id);

    const activeMembership = memberships[0];

    if (!activeMembership && user.platformRole !== "PLATFORM_ADMIN") {
      throw new AppError(
        "No active workspace is associated with this account. Please contact your company administrator.",
        {
          statusCode: 403,
          code: "ACTIVE_WORKSPACE_NOT_FOUND",
        },
      );
    }

    const activeCompanyId = activeMembership?.company?._id?.toString();
    const result = await completeInvitationPasswordChange({
      userId: user._id,
      newPassword: body.newPassword,
    });
    await regenerateSession(req.session);

    req.session.userId = user._id.toString();
    req.session.authenticatedAt = Date.now();

    if (activeCompanyId) {
      req.session.activeCompanyId = activeCompanyId;
    }
    const csrfToken = generateToken(req);
    await saveSession(req.session);

    try {
      await recordAuditEvent({
        companyId: activeCompanyId,
        actorId: user._id,
        actorType: "USER",
        action: "AUTH_PASSWORD_CHANGE_SUCCESS",
        outcome: "SUCCESS",
        ...getAuditRequestContext(req),
        metadata: {
          method: "INVITATION",
        },
      });
    } catch (auditError) {
      try {
        await destroySession(req.session);
      } catch {
        // Preserve the original audit error.
      }

      return next(auditError);
    }

    return sendSuccess(res, {
      message: "Password updated successfully. You are now signed in.",
      data: {
        user: toPublicUser(user),
        activeCompanyId: activeCompanyId ?? null,
        passwordChangedAt: result.passwordChangedAt,
        csrfToken,
      },
    });
  } catch (error) {
    return next(error);
  }
}

export async function getCurrentUser(req, res, next) {
  try {
    if (!req.session?.userId) {
      throw new AppError("Authentication required.", {
        statusCode: 401,
        code: "UNAUTHENTICATED",
      });
    }

    const user = await User.findById(req.session.userId);

    if (!user || user.status !== "ACTIVE") {
      throw new AppError("Authentication required.", {
        statusCode: 401,
        code: "UNAUTHENTICATED",
      });
    }

    return sendSuccess(res, {
      message: "Current user retrieved successfully.",
      data: {
        user: toPublicUser(user),
      },
    });
  } catch (error) {
    return next(error);
  }
}

export async function logout(req, res, next) {
  const cookieName =
    env.NODE_ENV === "production" ? "__Host-fixflow.sid" : "fixflow.sid";

  const clearCookieOptions = {
    httpOnly: true,
    secure: env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
  };

  const finishLogout = () => {
    res.clearCookie(cookieName, clearCookieOptions);

    return res.status(200).json({
      success: true,
      message: "Logout successful.",
      data: null,
      meta: {
        requestId: res.getHeader("X-Request-Id"),
      },
    });
  };

  if (!req.session) {
    return finishLogout();
  }

  const actorId = req.session.userId;
  const companyId = req.session.activeCompanyId;

  try {
    await destroySession(req.session);
  } catch (error) {
    return next(error);
  }
  res.clearCookie(cookieName, clearCookieOptions);

  if (actorId) {
    try {
      await recordAuditEvent({
        companyId,
        actorId,
        actorType: "USER",
        action: "AUTH_LOGOUT_SUCCESS",
        outcome: "SUCCESS",
        ...getAuditRequestContext(req),
        metadata: {
          method: "SESSION",
        },
      });
    } catch (error) {
      return next(error);
    }
  }

  return res.status(200).json({
    success: true,
    message: "Logout successful.",
    data: null,
    meta: {
      requestId: res.getHeader("X-Request-Id"),
    },
  });
}

export async function verifyEmail(req, res, next) {
  try {
    const { token } = req.validated.body;

    const verifiedUser = await verifyEmailToken({ token });

    const userId = verifiedUser.id ?? verifiedUser._id?.toString();

    if (!userId) {
      throw new AppError("Unable to identify verified user.", {
        statusCode: 500,
        code: "USER_ID_NOT_FOUND",
      });
    }
    await regenerateSession(req.session);

    req.session.userId = userId;
    req.session.onboardingOnly = true;
    req.session.onboardingExpiresAt = Date.now() + 30 * 60 * 1000;

    req.session.cookie.maxAge = 30 * 60 * 1000;
    await saveSession(req.session);

    return sendSuccess(res, {
      message:
        "Email verified successfully. Continue setting up your workspace.",
      data: {
        user: verifiedUser,
        onboardingExpiresAt: req.session.onboardingExpiresAt,
      },
    });
  } catch (error) {
    return next(error);
  }
}

export async function resendVerification(req, res, next) {
  try {
    const body = req.validated?.body;

    if (!body) {
      throw new AppError("Validated request body is missing.", {
        statusCode: 400,
        code: "INVALID_REQUEST_BODY",
      });
    }

    await resendVerificationEmail({ email: body.email });

    return sendSuccess(res, {
      message:
        "If this account needs verification, a verification email will be sent shortly.",
      data: null,
    });
  } catch (error) {
    return next(error);
  }
}

export async function forgotPassword(req, res, next) {
  try {
    const body = req.validated?.body;

    if (!body) {
      throw new AppError("Validated request body is missing.", {
        statusCode: 400,
        code: "INVALID_REQUEST_BODY",
      });
    }

    await requestPasswordReset({ email: body.email });

    return sendSuccess(res, {
      message:
        "If an eligible account exists, password reset instructions will be sent shortly.",
      data: null,
    });
  } catch (error) {
    return next(error);
  }
}

export async function resetPasswordController(req, res, next) {
  try {
    const body = req.validated?.body;

    if (!body) {
      throw new AppError("Validated request body is missing.", {
        statusCode: 400,
        code: "INVALID_REQUEST_BODY",
      });
    }

    await resetPassword(body);

    return sendSuccess(res, {
      message: "Password reset successfully. Please sign in again.",
      data: null,
    });
  } catch (error) {
    return next(error);
  }
}

export async function getOnboardingSession(req, res) {
  const user = req.onboardingUser;

  return sendSuccess(res, {
    message: "Onboarding session is valid.",
    data: {
      user: {
        id: user._id.toString(),
        fullName: user.fullName,
        email: user.email,
        status: user.status,
        platformRole: user.platformRole,
        emailVerifiedAt: user.emailVerifiedAt,
      },
      onboardingExpiresAt: req.session.onboardingExpiresAt,
    },
  });
}
