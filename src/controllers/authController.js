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
} from "../services/authService.js";

import { sendSuccess } from "../utils/apiResponse.js";
import { generateToken } from "../config/csrf.js";
import { recordAuditEvent } from "../services/auditLogService.js";

/**
 * Extract safe request context for audit logging.
 * Never include passwords, cookies, session IDs, or tokens.
 */
const getAuditRequestContext = (req) => ({
  requestId:
    req.requestId ??
    req.get?.("X-Request-Id") ??
    req.res?.getHeader?.("X-Request-Id"),
  ipAddress: req.ip,
  userAgent: req.get?.("User-Agent"),
});

/**
 * Promisify Express session destruction.
 */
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

/**
 * Promisify Express session regeneration.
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
 * Promisify Express session saving.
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

export function getCsrfToken(req, res, next) {
  try {
    const csrfToken = generateToken(req);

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

    // Only authentication failures are recorded as failed login attempts.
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
        // The audit failure is surfaced rather than silently ignored.
        return next(auditError);
      }

      return next(authenticationError);
    }

    // Regenerate the session to reduce session-fixation risk.
    await regenerateSession(req.session);

    req.session.userId = user._id.toString();
    req.session.authenticatedAt = Date.now();

    await saveSession(req.session);

    // Do not return successful login if the success audit cannot be saved.
    try {
      await recordAuditEvent({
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
      // Revoke the newly created session if the success event cannot be recorded.
      try {
        await destroySession(req.session);
      } catch {
        // Preserve the audit error. Session-store monitoring should detect
        // a failed revocation attempt.
      }

      return next(auditError);
    }

    return sendSuccess(res, {
      message: "Login successful.",
      data: {
        user: toPublicUser(user),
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

  // Capture the actor before destroying the session.
  const actorId = req.session.userId;

  try {
    await destroySession(req.session);
  } catch (error) {
    return next(error);
  }

  // Clear the browser cookie even if audit persistence fails.
  res.clearCookie(cookieName, clearCookieOptions);

  if (actorId) {
    try {
      await recordAuditEvent({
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
    const body = req.validated?.body;

    if (!body) {
      throw new AppError("Validated request body is missing.", {
        statusCode: 400,
        code: "INVALID_REQUEST_BODY",
      });
    }

    const user = await verifyEmailToken({
      token: body.token,
    });

    return sendSuccess(res, {
      message: "Email verified successfully. Your account is now active.",
      data: { user },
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

// import User from "../models/User.js";
// import AppError from "../utils/AppError.js";
// import { env } from "../config/env.js";
// import {
//   signupUser,
//   authenticateUser,
//   toPublicUser,
//   verifyEmailToken,
//   resendVerificationEmail,
//   requestPasswordReset,
//   resetPassword,
// } from "../services/authService.js";

// import { sendSuccess } from "../utils/apiResponse.js";
// import { generateToken } from "../config/csrf.js";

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

// export async function signup(req, res, next) {
//   try {
//     const body = req.validated?.body;

//     if (!body) {
//       throw new AppError("Validated request body is missing.", {
//         statusCode: 400,
//         code: "INVALID_REQUEST_BODY",
//       });
//     }

//     const user = await signupUser(body);

//     return sendSuccess(res, {
//       statusCode: 201,
//       message: "Account created. Verify your email before signing in.",
//       data: { user },
//     });
//   } catch (error) {
//     return next(error);
//   }
// }

// export async function login(req, res, next) {
//   try {
//     const body = req.validated?.body;

//     if (!body) {
//       throw new AppError("Validated request body is missing.", {
//         statusCode: 400,
//         code: "INVALID_REQUEST_BODY",
//       });
//     }

//     const { email, password } = body;
//     const user = await authenticateUser({ email, password });

//     await new Promise((resolve, reject) => {
//       req.session.regenerate((error) => {
//         if (error) reject(error);
//         else resolve();
//       });
//     });

//     req.session.userId = user._id.toString();
//     req.session.authenticatedAt = Date.now();

//     await new Promise((resolve, reject) => {
//       req.session.save((error) => {
//         if (error) reject(error);
//         else resolve();
//       });
//     });

//     return sendSuccess(res, {
//       message: "Login successful.",
//       data: {
//         user: toPublicUser(user),
//       },
//     });
//   } catch (error) {
//     return next(error);
//   }
// }

// export async function getCurrentUser(req, res, next) {
//   try {
//     if (!req.session?.userId) {
//       throw new AppError("Authentication required.", {
//         statusCode: 401,
//         code: "UNAUTHENTICATED",
//       });
//     }

//     const user = await User.findById(req.session.userId);

//     if (!user || user.status !== "ACTIVE") {
//       throw new AppError("Authentication required.", {
//         statusCode: 401,
//         code: "UNAUTHENTICATED",
//       });
//     }

//     return sendSuccess(res, {
//       message: "Current user retrieved successfully.",
//       data: {
//         user: toPublicUser(user),
//       },
//     });
//   } catch (error) {
//     return next(error);
//   }
// }

// export function logout(req, res, next) {
//   const cookieName =
//     env.NODE_ENV === "production" ? "__Host-fixflow.sid" : "fixflow.sid";

//   const clearCookieOptions = {
//     httpOnly: true,
//     secure: env.NODE_ENV === "production",
//     sameSite: "lax",
//     path: "/",
//   };

//   // Destroy the server-side session, revoking it.
//   if (!req.session) {
//     res.clearCookie(cookieName, clearCookieOptions);

//     return res.status(200).json({
//       success: true,
//       message: "Logout successful.",
//       data: null,
//       meta: {
//         requestId: res.getHeader("X-Request-Id"),
//       },
//     });
//   }

//   req.session.destroy((error) => {
//     if (error) {
//       return next(error);
//     }

//     res.clearCookie(cookieName, clearCookieOptions);

//     return res.status(200).json({
//       success: true,
//       message: "Logout successful.",
//       data: null,
//       meta: {
//         requestId: res.getHeader("X-Request-Id"),
//       },
//     });
//   });
// }

// export async function verifyEmail(req, res, next) {
//   try {
//     const body = req.validated?.body;

//     if (!body) {
//       throw new AppError("Validated request body is missing.", {
//         statusCode: 400,
//         code: "INVALID_REQUEST_BODY",
//       });
//     }

//     const user = await verifyEmailToken({
//       token: body.token,
//     });

//     return sendSuccess(res, {
//       message: "Email verified successfully. Your account is now active.",
//       data: { user },
//     });
//   } catch (error) {
//     return next(error);
//   }
// }

// export async function resendVerification(req, res, next) {
//   try {
//     const body = req.validated?.body;

//     if (!body) {
//       throw new AppError("Validated request body is missing.", {
//         statusCode: 400,
//         code: "INVALID_REQUEST_BODY",
//       });
//     }

//     await resendVerificationEmail({ email: body.email });

//     return sendSuccess(res, {
//       message:
//         "If this account needs verification, a verification email will be sent shortly.",
//       data: null,
//     });
//   } catch (error) {
//     return next(error);
//   }
// }

// export async function forgotPassword(req, res, next) {
//   try {
//     const body = req.validated?.body;

//     if (!body) {
//       throw new AppError("Validated request body is missing.", {
//         statusCode: 400,
//         code: "INVALID_REQUEST_BODY",
//       });
//     }

//     await requestPasswordReset({ email: body.email });

//     return sendSuccess(res, {
//       message:
//         "If an eligible account exists, password reset instructions will be sent shortly.",
//       data: null,
//     });
//   } catch (error) {
//     return next(error);
//   }
// }

// export async function resetPasswordController(req, res, next) {
//   try {
//     const body = req.validated?.body;

//     if (!body) {
//       throw new AppError("Validated request body is missing.", {
//         statusCode: 400,
//         code: "INVALID_REQUEST_BODY",
//       });
//     }

//     await resetPassword(body);

//     return sendSuccess(res, {
//       message: "Password reset successfully. Please sign in again.",
//       data: null,
//     });
//   } catch (error) {
//     return next(error);
//   }
// }
