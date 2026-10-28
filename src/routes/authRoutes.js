import express from "express";
import rateLimit from "express-rate-limit";

import { validateRequest } from "../middleware/validateRequest.js";
import { requireAuth } from "../middleware/requireAuth.js";

import { signupSchema, loginSchema } from "../validators/authValidator.js";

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
} from "../controllers/authController.js";
import { verifyEmailSchema } from "../validators/emailVerificationValidator.js";
import { resendVerificationSchema } from "../validators/resendVerificationValidator.js";
import { forgotPasswordSchema } from "../validators/forgotPasswordValidator.js";
import { resetPasswordSchema } from "../validators/resetPasswordValidator.js";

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

authRouter.get("/csrf-token", getCsrfToken);

// POST /api/v1/auth/signup
authRouter.post("/signup", authLimiter, validateRequest(signupSchema), signup);
// POST /api/v1/auth/login
authRouter.post("/login", authLimiter, validateRequest(loginSchema), login);
// GET /api/v1/auth/me
authRouter.get("/me", requireAuth, getCurrentUser);
authRouter.post("/logout", logout);
authRouter.post(
  "/verify-email",
  validateRequest(verifyEmailSchema),
  verifyEmail,
);

authRouter.post(
  "/resend-verification",
  resendVerificationLimiter,
  validateRequest(resendVerificationSchema),
  resendVerification,
);

authRouter.post(
  "/forgot-password",
  authLimiter,
  validateRequest(forgotPasswordSchema),
  forgotPassword,
);

authRouter.post(
  "/reset-password",
  authLimiter,
  validateRequest(resetPasswordSchema),
  resetPasswordController,
);

export default authRouter;
