import express from "express";

import { requireOnboardingAuth } from "../middleware/requireOnboardingAuth.js";
import { requireCompanyMembership } from "../middleware/requireCompanyMembership.js";
import { requireCompanyRole } from "../middleware/requireCompanyRole.js";
import { validateRequest } from "../middleware/validateRequest.js";

import { createCompanySchema } from "../validators/companyValidator.js";

import {
  activateFreePlanSchema,
  createCheckoutSchema,
  verifyCheckoutSchema,
} from "../validators/subscriptionValidator.js";

import {
  createOnboardingCompany,
  getOnboardingCompany,
} from "../controllers/onboardingController.js";

import {
  activateFreePlan,
  createCheckout,
  verifyCheckout,
} from "../controllers/subscriptionController.js";

const onboardingRouter = express.Router();

// Every onboarding endpoint requires a valid temporary onboarding session.
onboardingRouter.use(requireOnboardingAuth);

// COMPANY ONBOARDING
// Create the company and select it in the onboarding session.
onboardingRouter.post(
  "/company",
  validateRequest(createCompanySchema),
  createOnboardingCompany,
);

// Retrieve the selected company and verify membership.
onboardingRouter.get(
  "/company",
  requireCompanyMembership,
  getOnboardingCompany,
);

// SUBSCRIPTION ONBOARDING

// Free plan activation.
// Requires an existing company and OWNER/ADMIN membership.
onboardingRouter.post(
  "/subscriptions/free",
  requireCompanyMembership,
  requireCompanyRole("OWNER", "ADMIN"),
  validateRequest(activateFreePlanSchema),
  activateFreePlan,
);

// Create Razorpay checkout order.
onboardingRouter.post(
  "/subscriptions/checkout",
  requireCompanyMembership,
  requireCompanyRole("OWNER", "ADMIN"),
  validateRequest(createCheckoutSchema),
  createCheckout,
);

// Verify Razorpay payment.
onboardingRouter.post(
  "/subscriptions/verify",
  requireCompanyMembership,
  requireCompanyRole("OWNER", "ADMIN"),
  validateRequest(verifyCheckoutSchema),
  verifyCheckout,
);

export default onboardingRouter;
