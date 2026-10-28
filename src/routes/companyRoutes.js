import express from "express";

import { requireAuth } from "../middleware/requireAuth.js";
import { validateRequest } from "../middleware/validateRequest.js";
import {
  companyIdSchema,
  createCompanySchema,
  removeMemberSchema,
  updateMemberRoleSchema,
} from "../validators/companyValidator.js";
import {
  acceptInvitationController,
  createCompanyController,
  createInvitationController,
  getCompanyDetailsController,
  listCompanyInvitationsController,
  listCompanyMembersController,
  listMyCompaniesController,
  removeCompanyMemberController,
  resendCompanyInvitationController,
  revokeCompanyInvitationController,
  selectCompanyController,
  updateCompanyMemberRoleController,
} from "../controllers/companyController.js";
import { requireCompanyMembership } from "../middleware/requireCompanyMembership.js";
import { requireCompanyPermission } from "../middleware/requireCompanyPermission.js";
import {
  acceptInvitationSchema,
  createInvitationSchema,
  invitationIdSchema,
} from "../validators/invitationValidator.js";

const companyRouter = express.Router();

companyRouter.post(
  "/",
  requireAuth,
  validateRequest(createCompanySchema),
  createCompanyController,
);
companyRouter.get("/", requireAuth, listMyCompaniesController);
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

companyRouter.post(
  "/invitations/accept",
  requireAuth,
  validateRequest(acceptInvitationSchema),
  acceptInvitationController,
);

companyRouter.get(
  "/invitations",
  requireAuth,
  requireCompanyMembership,
  requireCompanyPermission("members:read"),
  listCompanyInvitationsController,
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

export default companyRouter;
