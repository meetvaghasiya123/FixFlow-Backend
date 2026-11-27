import {
  listActivePlans,
  getCurrentSubscription,
  createSubscriptionCheckout,
  verifySubscriptionCheckout,
  listBillingHistory,
  activateFreeSubscription,
} from "../services/subscriptionService.js";

import { sendSuccess } from "../utils/apiResponse.js";

const getCompanyId = (req) =>
  req.companyId ?? req.company?._id ?? req.company?.id;

const getUserId = (req) =>
  req.onboardingUserId ??
  req.onboardingUser?._id?.toString() ??
  req.user?.userId ??
  req.user?._id?.toString() ??
  req.user?.id ??
  req.session?.userId ??
  req.session?.user?._id?.toString() ??
  req.session?.user?.id;

// export const getPlans = async (req, res, next) => {
//   try {
//     const plans = await listActivePlans();

//     const items = plans.map((plan) => ({
//       id: String(plan._id ?? plan.id),
//       code: plan.code,
//       name: plan.name,
//       description: plan.description,
//       billingInterval: plan.billingInterval,
//       pricePaise: plan.pricePaise,
//       currency: plan.currency,
//       trialDays: plan.trialDays,
//       limits: plan.limits,
//       features: plan.features,
//     }));

//     return sendSuccess(res, {
//       message: "Subscription plans retrieved successfully.",
//       data: { items },
//     });
//   } catch (error) {
//     return next(error);
//   }
// };

export const getPlans = async (req, res, next) => {
  try {
    const plans = await listActivePlans();

    const items = plans.map((plan) => ({
      id: String(plan._id),
      code: plan.code,
      name: plan.name,
      description: plan.description,
      billingInterval: plan.billingInterval,
      pricePaise: plan.pricePaise,
      currency: plan.currency,
      trialDays: plan.trialDays,
      limits: plan.limits,
      features: plan.features,
    }));

    return sendSuccess(res, {
      message: "Subscription plans retrieved successfully.",
      data: { items },
    });
  } catch (error) {
    return next(error);
  }
};

export const getMySubscription = async (req, res, next) => {
  try {
    const subscription = await getCurrentSubscription({
      companyId: getCompanyId(req),
    });

    return sendSuccess(res, {
      message: "Subscription retrieved successfully.",
      data: { subscription },
    });
  } catch (error) {
    return next(error);
  }
};

export const createCheckout = async (req, res, next) => {
  try {
    const checkout = await createSubscriptionCheckout({
      companyId: getCompanyId(req),
      userId: getUserId(req),
      planId: req.validated.body.planId,
    });

    return sendSuccess(res, {
      statusCode: 201,
      message: "Checkout order created successfully.",
      data: checkout,
    });
  } catch (error) {
    return next(error);
  }
};

export const verifyCheckout = async (req, res, next) => {
  try {
    const result = await verifySubscriptionCheckout({
      companyId: getCompanyId(req),
      ...req.validated.body,
      userId: getUserId(req),
    });

    return sendSuccess(res, {
      message: "Subscription payment verified successfully.",
      data: result,
    });
  } catch (error) {
    return next(error);
  }
};

export const getBillingHistory = async (req, res, next) => {
  try {
    const result = await listBillingHistory({
      companyId: getCompanyId(req),
      ...req.validated.query,
    });

    return sendSuccess(res, {
      message: "Billing history retrieved successfully.",
      data: result,
    });
  } catch (error) {
    return next(error);
  }
};

export const activateFreePlan = async (req, res, next) => {
  try {
    const result = await activateFreeSubscription({
      companyId: getCompanyId(req),
      planId: req.validated.body.planId,
    });

    return sendSuccess(res, {
      message: "Free subscription activated successfully.",
      data: result,
    });
  } catch (error) {
    return next(error);
  }
};
