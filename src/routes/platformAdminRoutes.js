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

export default platformAdminRouter;
