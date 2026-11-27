import express from "express";

import { requireAuth } from "../middleware/requireAuth.js";
import { requireCompanyMembership } from "../middleware/requireCompanyMembership.js";
import { requireCompanyRole } from "../middleware/requireCompanyRole.js";
import { validateRequest } from "../middleware/validateRequest.js";

import {
  subscriptionPlanParamsSchema,
  createCheckoutSchema,
  verifyCheckoutSchema,
  billingHistoryQuerySchema,
  activateFreePlanSchema,
} from "../validators/subscriptionValidator.js";

import {
  getPlans,
  getMySubscription,
  createCheckout,
  verifyCheckout,
  getBillingHistory,
  activateFreePlan,
} from "../controllers/subscriptionController.js";

const subscriptionRouter = express.Router();

// Public plan catalog; it does not expose private provider credentials.
subscriptionRouter.get("/plans", getPlans);

subscriptionRouter.use(requireAuth);
subscriptionRouter.use(requireCompanyMembership);

// Only company owners/admins may access billing in this initial policy.
subscriptionRouter.use(requireCompanyRole("OWNER", "ADMIN"));

subscriptionRouter.post(
  "/free",
  validateRequest({ body: activateFreePlanSchema }),
  activateFreePlan,
);
subscriptionRouter.get("/current", getMySubscription);

subscriptionRouter.post(
  "/checkout",
  validateRequest({ body: createCheckoutSchema }),
  createCheckout,
);

subscriptionRouter.post(
  "/verify",
  validateRequest({ body: verifyCheckoutSchema }),
  verifyCheckout,
);

subscriptionRouter.get(
  "/invoices",
  validateRequest({ query: billingHistoryQuerySchema }),
  getBillingHistory,
);

export default subscriptionRouter;
