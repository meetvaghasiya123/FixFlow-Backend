import express from "express";
import rateLimit from "express-rate-limit";

import { validateRequest } from "../middleware/validateRequest.js";
import { requireAuth } from "../middleware/requireAuth.js";
import { requirePasswordChangeAuth } from "../middleware/requirePasswordChangeAuth.js";
import { requireOnboardingAuth } from "../middleware/requireOnboardingAuth.js";
import {
  signupSchema,
  loginSchema,
  changeInvitationPasswordSchema,
} from "../validators/authValidator.js";
import {
  signup,
  login,
  getCurrentUser,
  logout,
  getCsrfToken,
  verifyEmail,
  resendVerification,
  forgotPassword,
  resetPasswordController,
  getOnboardingSession,
  changeInvitationPassword,
} from "../controllers/authController.js";
import { verifyEmailSchema } from "../validators/emailVerificationValidator.js";
import { resendVerificationSchema } from "../validators/resendVerificationValidator.js";
import { forgotPasswordSchema } from "../validators/forgotPasswordValidator.js";
import { resetPasswordSchema } from "../validators/resetPasswordValidator.js";
import {
  getUserPreferencesController,
  updateUserPreferencesController,
} from "../controllers/userPreferencesController.js";
import { updateUserPreferencesSchema } from "../validators/userPreferencesValidator.js";
import { csrfSynchronisedProtection } from "../config/csrf.js";

const authRouter = express.Router();

const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 10,
  standardHeaders: "draft-8",
  legacyHeaders: false,
  message: {
    success: false,
    error: {
      code: "AUTH_RATE_LIMITED",
      message: "Too many authentication attempts. Try again later.",
    },
  },
});

const resendVerificationLimiter = rateLimit({
  windowMs: 60 * 60 * 1000,
  limit: 3,
  standardHeaders: "draft-8",
  legacyHeaders: false,
  message: {
    success: false,
    error: {
      code: "RESEND_VERIFICATION_RATE_LIMITED",
      message: "Too many requests. Please try again later.",
    },
  },
});

// Invitation password setup rate limiter.
const invitationPasswordChangeLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 5,
  standardHeaders: "draft-8",
  legacyHeaders: false,
  message: {
    success: false,
    error: {
      code: "PASSWORD_CHANGE_RATE_LIMITED",
      message: "Too many password change attempts. Please try again later.",
    },
  },
});

authRouter.get("/csrf-token", getCsrfToken);

// POST /api/v1/auth/signup
authRouter.post("/signup", authLimiter, validateRequest(signupSchema), signup);

// POST /api/v1/auth/login
authRouter.post("/login", authLimiter, validateRequest(loginSchema), login);

// GET /api/v1/auth/me
authRouter.get("/me", requireAuth, getCurrentUser);

// Invitation-only temporary password replacement.
// POST /api/v1/auth/change-invitation-password
authRouter.post(
  "/change-invitation-password",
  invitationPasswordChangeLimiter,
  requirePasswordChangeAuth,
  csrfSynchronisedProtection,
  validateRequest(changeInvitationPasswordSchema),
  changeInvitationPassword,
);

// GET /api/v1/auth/me/preferences
authRouter.get("/me/preferences", requireAuth, getUserPreferencesController);

// PATCH /api/v1/auth/me/preferences
authRouter.patch(
  "/me/preferences",
  requireAuth,
  validateRequest(updateUserPreferencesSchema),
  updateUserPreferencesController,
);

// POST /api/v1/auth/logout
authRouter.post("/logout", logout);

// POST /api/v1/auth/verify-email
authRouter.post(
  "/verify-email",
  validateRequest(verifyEmailSchema),
  verifyEmail,
);

// POST /api/v1/auth/resend-verification
authRouter.post(
  "/resend-verification",
  resendVerificationLimiter,
  validateRequest(resendVerificationSchema),
  resendVerification,
);

// POST /api/v1/auth/forgot-password
authRouter.post(
  "/forgot-password",
  authLimiter,
  validateRequest(forgotPasswordSchema),
  forgotPassword,
);

// POST /api/v1/auth/reset-password
authRouter.post(
  "/reset-password",
  authLimiter,
  validateRequest(resetPasswordSchema),
  resetPasswordController,
);

// GET /api/v1/auth/onboarding/me
authRouter.get("/onboarding/me", requireOnboardingAuth, getOnboardingSession);

// GET /api/v1/auth/onboarding-session
authRouter.get(
  "/onboarding-session",
  requireOnboardingAuth,
  getOnboardingSession,
);

export default authRouter;
