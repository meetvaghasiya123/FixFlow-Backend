import express from "express";

import { requireOnboardingAuth } from "../middleware/requireOnboardingAuth.js";
import { requireCompanyMembership } from "../middleware/requireCompanyMembership.js";
import { requireCompanyRole } from "../middleware/requireCompanyRole.js";
import { validateRequest } from "../middleware/validateRequest.js";

import {
  activateFreePlanSchema,
  createCheckoutSchema,
  verifyCheckoutSchema,
} from "../validators/subscriptionValidator.js";

import {
  activateFreePlan,
  createCheckout,
  verifyCheckout,
} from "../controllers/subscriptionController.js";

const onboardingSubscriptionRouter = express.Router();

// Every route requires a valid temporary onboarding session.
onboardingSubscriptionRouter.use(requireOnboardingAuth);

// The user must have selected a company and be an active member.
onboardingSubscriptionRouter.use(requireCompanyMembership);

// Only company owners and administrators can manage subscriptions.
onboardingSubscriptionRouter.use(requireCompanyRole("OWNER", "ADMIN"));

// Activate the free plan without Razorpay.
onboardingSubscriptionRouter.post(
  "/free",
  validateRequest(activateFreePlanSchema),
  activateFreePlan,
);

// Create a Razorpay order for a paid plan.
onboardingSubscriptionRouter.post(
  "/checkout",
  validateRequest(createCheckoutSchema),
  createCheckout,
);

// Verify Razorpay payment and activate the paid plan.
onboardingSubscriptionRouter.post(
  "/verify",
  validateRequest(verifyCheckoutSchema),
  verifyCheckout,
);

export default onboardingSubscriptionRouter;
