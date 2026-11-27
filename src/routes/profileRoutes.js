import express from "express";
import rateLimit from "express-rate-limit";

import { requireAuth } from "../middleware/requireAuth.js";
import { validateRequest } from "../middleware/validateRequest.js";

import {
  updateProfileSchema,
  changePasswordSchema,
} from "../validators/profileValidator.js";

import {
  getProfileController,
  updateProfileController,
  changePasswordController,
  getProfileSecurityController,
} from "../controllers/profileController.js";

const profileRouter = express.Router();

const passwordChangeLimiter = rateLimit({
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

// All Profile routes require authentication.
profileRouter.use(requireAuth);

// GET /api/v1/profile
profileRouter.get("/", getProfileController);

// PATCH /api/v1/profile
profileRouter.patch(
  "/",
  validateRequest(updateProfileSchema),
  updateProfileController,
);

// POST /api/v1/profile/change-password
profileRouter.post(
  "/change-password",
  passwordChangeLimiter,
  validateRequest(changePasswordSchema),
  changePasswordController,
);

// GET /api/v1/profile/security
profileRouter.get("/security", getProfileSecurityController);

export default profileRouter;
