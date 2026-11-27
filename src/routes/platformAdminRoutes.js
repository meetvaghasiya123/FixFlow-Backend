import express from "express";

import { requirePlatformAdmin } from "../middleware/requirePlatformAdmin.js";
import { validateRequest } from "../middleware/validateRequest.js";

import {
  companyListQuerySchema,
  companyParamsSchema,
  suspendCompanySchema,
  companyMemberQuerySchema,
  planParamsSchema,
  createPlanSchema,
  updatePlanSchema,
  planStatusSchema,
  subscriptionListQuerySchema,
  adminSupportListQuerySchema,
  supportTicketParamsSchema,
  supportAdminReplySchema,
  supportTicketPrioritySchema,
  supportTicketAssignmentSchema,
  supportTicketStatusSchema,
} from "../validators/platformAdminValidator.js";

import {
  getCompanies,
  getCompany,
  getCompanyMembers,
  suspendCompany,
  reactivateCompany,
  getPlans,
  postPlan,
  patchPlan,
  patchPlanStatus,
  getSubscriptions,
  getSupportDashboard,
  getSupportTickets,
  getSupportTicket,
  postSupportTicketReply,
  patchSupportTicketPriority,
  patchSupportTicketAssignment,
  patchSupportTicketStatus,
} from "../controllers/platformAdminController.js";

const platformAdminRouter = express.Router();

// Every route below requires a real platform-admin account.
platformAdminRouter.use(requirePlatformAdmin);

// Companies
platformAdminRouter.get(
  "/companies",
  validateRequest({ query: companyListQuerySchema }),
  getCompanies,
);

platformAdminRouter.get(
  "/companies/:companyId",
  validateRequest({ params: companyParamsSchema }),
  getCompany,
);

platformAdminRouter.get(
  "/companies/:companyId/members",
  validateRequest({
    params: companyParamsSchema,
    query: companyMemberQuerySchema,
  }),
  getCompanyMembers,
);

platformAdminRouter.post(
  "/companies/:companyId/suspend",
  validateRequest({
    params: companyParamsSchema,
    body: suspendCompanySchema,
  }),
  suspendCompany,
);

platformAdminRouter.post(
  "/companies/:companyId/reactivate",
  validateRequest({ params: companyParamsSchema }),
  reactivateCompany,
);

// Subscription plans
platformAdminRouter.get("/plans", getPlans);

platformAdminRouter.post(
  "/plans",
  validateRequest({ body: createPlanSchema }),
  postPlan,
);

platformAdminRouter.patch(
  "/plans/:planId",
  validateRequest({
    params: planParamsSchema,
    body: updatePlanSchema,
  }),
  patchPlan,
);

platformAdminRouter.patch(
  "/plans/:planId/status",
  validateRequest({
    params: planParamsSchema,
    body: planStatusSchema,
  }),
  patchPlanStatus,
);

// Cross-tenant subscription oversight
platformAdminRouter.get(
  "/subscriptions",
  validateRequest({ query: subscriptionListQuerySchema }),
  getSubscriptions,
);

// Platform support management

// Support overview
platformAdminRouter.get("/support-tickets/overview", getSupportDashboard);

// List support requests
platformAdminRouter.get(
  "/support-tickets",
  validateRequest({ query: adminSupportListQuerySchema }),
  getSupportTickets,
);

// Support request details
platformAdminRouter.get(
  "/support-tickets/:ticketId",
  validateRequest({ params: supportTicketParamsSchema }),
  getSupportTicket,
);

// Reply to a support request
platformAdminRouter.post(
  "/support-tickets/:ticketId/replies",
  validateRequest({
    params: supportTicketParamsSchema,
    body: supportAdminReplySchema,
  }),
  postSupportTicketReply,
);

// Update support request status
platformAdminRouter.patch(
  "/support-tickets/:ticketId/status",
  validateRequest({
    params: supportTicketParamsSchema,
    body: supportTicketStatusSchema,
  }),
  patchSupportTicketStatus,
);

// Update support request priority
platformAdminRouter.patch(
  "/support-tickets/:ticketId/priority",
  validateRequest({
    params: supportTicketParamsSchema,
    body: supportTicketPrioritySchema,
  }),
  patchSupportTicketPriority,
);

// Assign or unassign a platform administrator
platformAdminRouter.patch(
  "/support-tickets/:ticketId/assign",
  validateRequest({
    params: supportTicketParamsSchema,
    body: supportTicketAssignmentSchema,
  }),
  patchSupportTicketAssignment,
);

export default platformAdminRouter;
