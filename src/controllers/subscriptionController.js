import {
  listActivePlans,
  getCurrentSubscription,
  createSubscriptionCheckout,
  verifySubscriptionCheckout,
  listBillingHistory,
} from "../services/subscriptionService.js";

import { sendSuccess } from "../utils/apiResponse.js";

const getCompanyId = (req) =>
  req.companyId ?? req.company?._id ?? req.company?.id;

const getUserId = (req) =>
  req.user?.userId ??
  req.user?._id ??
  req.user?.id ??
  req.session?.userId ??
  req.session?.user?._id;

export const getPlans = async (req, res, next) => {
  try {
    const plans = await listActivePlans();

    return sendSuccess(res, {
      message: "Subscription plans retrieved successfully.",
      data: { items: plans },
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
      query: req.validated.query,
    });

    return sendSuccess(res, {
      message: "Billing history retrieved successfully.",
      data: result,
    });
  } catch (error) {
    return next(error);
  }
};
