import Company from "../models/Company.js";
import Membership from "../models/Membership.js";
import SubscriptionPlan from "../models/SubscriptionPlan.js";
import CompanySubscription from "../models/CompanySubscription.js";

import AppError from "../utils/AppError.js";
import { recordAuditEvent } from "./auditLogService.js";

const escapeRegex = (value) => value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

const getPagination = ({ page, limit }) => ({
  skip: (page - 1) * limit,
  limit,
});

const audit = async ({ req, action, entityType, entityId, metadata = {} }) => {
  await recordAuditEvent({
    actorId: req.platformAdmin.userId,
    action,
    entityType,
    entityId: String(entityId),
    outcome: "SUCCESS",
    requestId: req.id || req.requestId || req.get?.("X-Request-Id"),
    metadata,
  });
};

export const listCompanies = async (query) => {
  const { page, limit, search, platformStatus } = query;

  const filter = {};

  if (platformStatus) {
    filter.platformStatus = platformStatus;
  }

  if (search) {
    const regex = new RegExp(escapeRegex(search), "i");

    filter.$or = [{ name: regex }, { slug: regex }];
  }

  const { skip } = getPagination({ page, limit });

  const [items, total] = await Promise.all([
    Company.find(filter)
      .select("name slug platformStatus createdAt platformSuspendedAt")
      .sort({ createdAt: -1, _id: -1 })
      .skip(skip)
      .limit(limit)
      .lean(),

    Company.countDocuments(filter),
  ]);

  return {
    items,
    pagination: {
      page,
      limit,
      total,
      totalPages: Math.ceil(total / limit),
    },
  };
};

export const getCompanyDetails = async (companyId) => {
  const company = await Company.findById(companyId).select("-__v").lean();

  if (!company) {
    throw new AppError("Company not found.", {
      statusCode: 404,
      code: "COMPANY_NOT_FOUND",
    });
  }

  const [memberCount, subscription] = await Promise.all([
    Membership.countDocuments({
      company: companyId,
      status: { $ne: "REMOVED" },
    }),

    CompanySubscription.findOne({
      company: companyId,
    })
      .populate("plan", "code name pricePaise currency billingInterval")
      .select("-__v")
      .lean(),
  ]);

  return {
    company,
    memberCount,
    subscription,
  };
};

export const listCompanyMembers = async (companyId, query) => {
  const companyExists = await Company.exists({
    _id: companyId,
  });

  if (!companyExists) {
    throw new AppError("Company not found.", {
      statusCode: 404,
      code: "COMPANY_NOT_FOUND",
    });
  }

  const { page, limit, search } = query;
  const { skip } = getPagination({ page, limit });

  const filter = {
    company: companyId,
    status: { $ne: "REMOVED" },
  };

  if (search) {
    const regex = new RegExp(escapeRegex(search), "i");

    const matchingUsers = await import("../models/User.js").then(
      ({ default: User }) =>
        User.find({
          $or: [{ fullName: regex }, { name: regex }, { email: regex }],
        }).distinct("_id"),
    );

    filter.user = { $in: matchingUsers };
  }

  const [items, total] = await Promise.all([
    Membership.find(filter)
      .select("company user role status joinedAt createdAt")
      .populate({
        path: "user",
        select: "fullName name email status isActive createdAt",
      })
      .sort({ createdAt: -1, _id: -1 })
      .skip(skip)
      .limit(limit)
      .lean(),

    Membership.countDocuments(filter),
  ]);

  return {
    items,
    pagination: {
      page,
      limit,
      total,
      totalPages: Math.ceil(total / limit),
    },
  };
};

export const setCompanyStatus = async ({
  companyId,
  suspended,
  reason,
  req,
}) => {
  const company = await Company.findById(companyId);

  if (!company) {
    throw new AppError("Company not found.", {
      statusCode: 404,
      code: "COMPANY_NOT_FOUND",
    });
  }

  if (suspended) {
    company.platformStatus = "SUSPENDED";
    company.platformSuspensionReason = reason;
    company.platformSuspendedAt = new Date();
    company.platformSuspendedBy = req.platformAdmin.userId;
  } else {
    company.platformStatus = "ACTIVE";
    company.platformSuspensionReason = null;
    company.platformSuspendedAt = null;
    company.platformSuspendedBy = null;
  }

  await company.save();

  await audit({
    req,
    action: suspended
      ? "PLATFORM_COMPANY_SUSPENDED"
      : "PLATFORM_COMPANY_REACTIVATED",
    entityType: "COMPANY",
    entityId: company._id,
    metadata: suspended ? { reason } : {},
  });

  return {
    id: company._id,
    platformStatus: company.platformStatus,
    platformSuspensionReason: company.platformSuspensionReason,
    platformSuspendedAt: company.platformSuspendedAt,
  };
};

export const listPlans = async ({ includeInactive = true } = {}) => {
  const filter = includeInactive ? {} : { isActive: true };

  return SubscriptionPlan.find(filter)
    .sort({ sortOrder: 1, createdAt: 1 })
    .lean();
};

export const createPlan = async ({ payload, req }) => {
  const code = payload.code.toUpperCase();

  const existing = await SubscriptionPlan.exists({ code });

  if (existing) {
    throw new AppError("A subscription plan with this code already exists.", {
      statusCode: 409,
      code: "SUBSCRIPTION_PLAN_CODE_EXISTS",
    });
  }

  const plan = await SubscriptionPlan.create({
    ...payload,
    code,
  });

  await audit({
    req,
    action: "PLATFORM_SUBSCRIPTION_PLAN_CREATED",
    entityType: "SUBSCRIPTION_PLAN",
    entityId: plan._id,
    metadata: {
      code: plan.code,
      name: plan.name,
    },
  });

  return plan.toObject();
};

export const updatePlan = async ({ planId, payload, req }) => {
  const plan = await SubscriptionPlan.findById(planId);

  if (!plan) {
    throw new AppError("Subscription plan not found.", {
      statusCode: 404,
      code: "SUBSCRIPTION_PLAN_NOT_FOUND",
    });
  }

  const { features, ...otherFields } = payload;

  // Update regular plan fields.
  Object.assign(plan, otherFields);

  if (features) {
    for (const [key, value] of Object.entries(features)) {
      plan.set(`features.${key}`, value);
    }
  }

  await plan.save();

  await audit({
    req,
    action: "PLATFORM_SUBSCRIPTION_PLAN_UPDATED",
    entityType: "SUBSCRIPTION_PLAN",
    entityId: plan._id,
    metadata: {
      changedFields: Object.keys(payload),
    },
  });

  return plan.toObject();
};

export const setPlanStatus = async ({ planId, isActive, req }) => {
  const plan = await SubscriptionPlan.findById(planId);

  if (!plan) {
    throw new AppError("Subscription plan not found.", {
      statusCode: 404,
      code: "SUBSCRIPTION_PLAN_NOT_FOUND",
    });
  }

  plan.isActive = isActive;

  await plan.save();

  await audit({
    req,
    action: isActive
      ? "PLATFORM_SUBSCRIPTION_PLAN_ACTIVATED"
      : "PLATFORM_SUBSCRIPTION_PLAN_DEACTIVATED",
    entityType: "SUBSCRIPTION_PLAN",
    entityId: plan._id,
    metadata: {
      code: plan.code,
    },
  });

  return plan.toObject();
};

export const listPlatformSubscriptions = async (query) => {
  const { page, limit, status, companyId } = query;

  const filter = {};

  if (status) {
    filter.status = status;
  }

  if (companyId) {
    filter.company = companyId;
  }

  const { skip } = getPagination({ page, limit });

  const [items, total] = await Promise.all([
    CompanySubscription.find(filter)
      .populate("company", "name slug platformStatus")
      .populate("plan", "code name pricePaise currency billingInterval")
      .select("-__v")
      .sort({ updatedAt: -1, _id: -1 })
      .skip(skip)
      .limit(limit)
      .lean(),

    CompanySubscription.countDocuments(filter),
  ]);

  return {
    items,
    pagination: {
      page,
      limit,
      total,
      totalPages: Math.ceil(total / limit),
    },
  };
};
