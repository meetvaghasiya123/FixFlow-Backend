import express from "express";
import rateLimit from "express-rate-limit";

import AppError from "../utils/AppError.js";

import { requireAuth } from "../middleware/requireAuth.js";
import { requireOnboardingAuth } from "../middleware/requireOnboardingAuth.js";
import { validateRequest } from "../middleware/validateRequest.js";

import { csrfSynchronisedProtection } from "../config/csrf.js";

import { requireCompanyMembership } from "../middleware/requireCompanyMembership.js";
import { requireCompanyPermission } from "../middleware/requireCompanyPermission.js";

import {
  companyIdSchema,
  createCompanySchema,
  removeMemberSchema,
  updateCompanySettingsSchema,
  updateMemberRoleSchema,
} from "../validators/companyValidator.js";

import {
  acceptInvitationController,
  acceptNewInvitationController,
  createCompanyController,
  createInvitationController,
  getCompanyDetailsController,
  getCurrentCompanyController,
  listCompanyInvitationsController,
  listCompanyMembersController,
  listMyCompaniesController,
  removeCompanyMemberController,
  resendCompanyInvitationController,
  revokeCompanyInvitationController,
  selectCompanyController,
  updateCompanyMemberRoleController,
  updateCompanySettingsController,
} from "../controllers/companyController.js";

import {
  acceptInvitationSchema,
  acceptNewInvitationSchema,
  createInvitationSchema,
  invitationIdSchema,
} from "../validators/invitationValidator.js";

const companyRouter = express.Router();

// ==========================================
// INVITATION ACCEPTANCE RATE LIMITER
// ==========================================

const acceptNewInvitationRateLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 5,
  standardHeaders: true,
  legacyHeaders: false,

  handler: (req, res, next) => {
    return next(
      new AppError(
        "Too many invitation acceptance attempts. Please try again later.",
        {
          statusCode: 429,
          code: "INVITATION_ACCEPTANCE_RATE_LIMIT",
        },
      ),
    );
  },
});

// ==========================================
// ONBOARDING COMPANY ROUTES
// Temporary onboarding session only
// ==========================================

// Create company and OWNER membership.
companyRouter.post(
  "/onboarding",
  requireOnboardingAuth,
  validateRequest(createCompanySchema),
  createCompanyController,
);

// Retrieve company details during workspace setup.
companyRouter.get(
  "/onboarding/:companyId",
  requireOnboardingAuth,
  validateRequest(companyIdSchema),
  getCompanyDetailsController,
);

// Select the newly created company as the active workspace.
companyRouter.post(
  "/onboarding/:companyId/select",
  requireOnboardingAuth,
  validateRequest(companyIdSchema),
  selectCompanyController,
);

// ==========================================
// NORMAL COMPANY ROUTES
// Authenticated application session required
// ==========================================

companyRouter.post(
  "/",
  requireAuth,
  validateRequest(createCompanySchema),
  createCompanyController,
);

companyRouter.get("/", requireAuth, listMyCompaniesController);

// ==========================================
// COMPANY MEMBERS ROUTES
// ==========================================

companyRouter.get(
  "/members",
  requireAuth,
  requireCompanyMembership,
  requireCompanyPermission("members:read"),
  listCompanyMembersController,
);

companyRouter.post(
  "/invitations",
  requireAuth,
  requireCompanyMembership,
  requireCompanyPermission("members:invite"),
  validateRequest(createInvitationSchema),
  createInvitationController,
);

companyRouter.get(
  "/invitations",
  requireAuth,
  requireCompanyMembership,
  requireCompanyPermission("members:read"),
  listCompanyInvitationsController,
);

// ==========================================
// INVITATION ACCEPTANCE ROUTES
// ==========================================

// New account acceptance.
// No normal authentication required.
// CSRF protection and rate limiting are required.
companyRouter.post(
  "/invitations/accept-new",
  acceptNewInvitationRateLimiter,
  csrfSynchronisedProtection,
  validateRequest(acceptNewInvitationSchema),
  acceptNewInvitationController,
);

// Existing FixFlow account acceptance.
// Normal authenticated session required.
companyRouter.post(
  "/invitations/accept",
  requireAuth,
  validateRequest(acceptInvitationSchema),
  acceptInvitationController,
);

companyRouter.post(
  "/invitations/:invitationId/revoke",
  requireAuth,
  requireCompanyMembership,
  requireCompanyPermission("members:invite"),
  validateRequest(invitationIdSchema),
  revokeCompanyInvitationController,
);

companyRouter.post(
  "/invitations/:invitationId/resend",
  requireAuth,
  requireCompanyMembership,
  requireCompanyPermission("members:invite"),
  validateRequest(invitationIdSchema),
  resendCompanyInvitationController,
);

companyRouter.patch(
  "/members/:membershipId/role",
  requireAuth,
  requireCompanyMembership,
  requireCompanyPermission("members:update"),
  validateRequest(updateMemberRoleSchema),
  updateCompanyMemberRoleController,
);

companyRouter.delete(
  "/members/:membershipId",
  requireAuth,
  requireCompanyMembership,
  requireCompanyPermission("members:remove"),
  validateRequest(removeMemberSchema),
  removeCompanyMemberController,
);

companyRouter.get(
  "/current",
  requireAuth,
  requireCompanyMembership,
  getCurrentCompanyController,
);

// DYNAMIC COMPANY ROUTES
// Keep these after static routes
companyRouter.get(
  "/:companyId",
  requireAuth,
  validateRequest(companyIdSchema),
  getCompanyDetailsController,
);

companyRouter.post(
  "/:companyId/select",
  requireAuth,
  validateRequest(companyIdSchema),
  selectCompanyController,
);

companyRouter.patch(
  "/settings",
  requireAuth,
  requireCompanyMembership,
  requireCompanyPermission("company:update"),
  validateRequest(updateCompanySettingsSchema),
  updateCompanySettingsController,
);

export default companyRouter;
