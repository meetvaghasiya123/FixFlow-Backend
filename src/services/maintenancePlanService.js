import mongoose from "mongoose";

import Asset from "../models/Asset.js";
import Company from "../models/Company.js";
import Membership from "../models/Membership.js";
import User from "../models/User.js";
import MaintenancePlan from "../models/MaintenancePlan.js";
import AppError from "../utils/AppError.js";

const fail = (message, statusCode, code) => {
  throw new AppError(message, { statusCode, code });
};

const MANAGEMENT_ROLES = new Set(["OWNER", "ADMIN", "MANAGER"]);
const MAX_SCHEDULE_ADVANCEMENTS = 10000;

const FREQUENCIES = new Set(["DAILY", "WEEKLY", "MONTHLY", "YEARLY"]);

function normalizeId(value) {
  return value == null ? "" : String(value);
}

async function assertActiveCompany(companyId) {
  const company = await Company.findOne({
    _id: companyId,
    status: "ACTIVE",
    platformStatus: { $ne: "SUSPENDED" },
  })
    .select("_id")
    .lean();

  if (!company) {
    fail("Active company not found.", 404, "COMPANY_NOT_FOUND");
  }
}

async function assertActiveAsset(companyId, assetId) {
  if (!mongoose.isValidObjectId(assetId)) {
    fail("A valid asset is required.", 400, "INVALID_ASSET_ID");
  }

  const asset = await Asset.findOne({
    _id: assetId,
    company: companyId,
    status: "ACTIVE",
  })
    .select("_id")
    .lean();

  if (!asset) {
    fail(
      "The asset does not exist in this company or is not active.",
      404,
      "ACTIVE_ASSET_NOT_FOUND",
    );
  }
}

async function assertActiveTechnician(companyId, userId) {
  if (userId === undefined || userId === null) {
    return;
  }

  if (!mongoose.isValidObjectId(userId)) {
    fail(
      "A valid technician identifier is required.",
      400,
      "INVALID_MAINTENANCE_ASSIGNEE",
    );
  }

  const membership = await Membership.findOne({
    company: companyId,
    user: userId,
    role: "TECHNICIAN",
    status: "ACTIVE",
  })
    .select("_id")
    .lean();

  if (!membership) {
    fail(
      "The assignee must be an active technician in this company.",
      400,
      "INVALID_MAINTENANCE_ASSIGNEE",
    );
  }

  const user = await User.findOne({
    _id: userId,
    status: "ACTIVE",
  })
    .select("_id")
    .lean();

  if (!user) {
    fail(
      "The selected technician is not active.",
      400,
      "INACTIVE_MAINTENANCE_ASSIGNEE",
    );
  }
}

function assertValidDate(value, fieldName) {
  const date = new Date(value);

  if (Number.isNaN(date.getTime())) {
    fail(`${fieldName} must be a valid date.`, 400, "INVALID_MAINTENANCE_DATE");
  }

  return date;
}

function assertValidFrequency(frequency, interval) {
  if (!FREQUENCIES.has(frequency)) {
    fail("Unsupported maintenance frequency.", 400, "INVALID_FREQUENCY");
  }

  if (!Number.isInteger(interval) || interval < 1 || interval > 365) {
    fail(
      "Maintenance interval must be an integer between 1 and 365.",
      400,
      "INVALID_MAINTENANCE_INTERVAL",
    );
  }
}

function addMonthsClamped(date, months) {
  const result = new Date(date);
  const originalDay = result.getUTCDate();

  result.setUTCDate(1);
  result.setUTCMonth(result.getUTCMonth() + months);

  const lastDay = new Date(
    Date.UTC(result.getUTCFullYear(), result.getUTCMonth() + 1, 0),
  ).getUTCDate();

  result.setUTCDate(Math.min(originalDay, lastDay));

  return result;
}

function addYearsClamped(date, years) {
  const result = new Date(date);
  const originalMonth = result.getUTCMonth();
  const originalDay = result.getUTCDate();

  result.setUTCDate(1);
  result.setUTCFullYear(result.getUTCFullYear() + years);
  result.setUTCMonth(originalMonth);

  const lastDay = new Date(
    Date.UTC(result.getUTCFullYear(), originalMonth + 1, 0),
  ).getUTCDate();

  result.setUTCDate(Math.min(originalDay, lastDay));

  return result;
}

export function calculateNextDueAt(date, frequency, interval) {
  const current = assertValidDate(date, "Occurrence date");

  assertValidFrequency(frequency, interval);

  if (frequency === "DAILY") {
    current.setUTCDate(current.getUTCDate() + interval);
    return current;
  }

  if (frequency === "WEEKLY") {
    current.setUTCDate(current.getUTCDate() + interval * 7);
    return current;
  }

  if (frequency === "MONTHLY") {
    return addMonthsClamped(current, interval);
  }

  return addYearsClamped(current, interval);
}

function findNextOccurrence(startsAt, frequency, interval, now, endsAt) {
  assertValidFrequency(frequency, interval);

  let nextDueAt = new Date(startsAt);
  let advances = 0;

  while (nextDueAt < now) {
    if (advances >= MAX_SCHEDULE_ADVANCEMENTS) {
      fail(
        "The schedule is too far in the past to calculate safely. Choose a more recent start date.",
        400,
        "MAINTENANCE_SCHEDULE_RANGE_TOO_LARGE",
      );
    }

    nextDueAt = calculateNextDueAt(nextDueAt, frequency, interval);
    advances += 1;
  }

  if (endsAt && nextDueAt > endsAt) {
    fail(
      "No scheduled occurrence remains within the selected date range.",
      400,
      "MAINTENANCE_PLAN_ALREADY_EXPIRED",
    );
  }

  return nextDueAt;
}

function assertValidDateRange(startsAt, endsAt) {
  if (endsAt && endsAt < startsAt) {
    fail(
      "End date cannot be before the start date.",
      400,
      "INVALID_MAINTENANCE_DATE_RANGE",
    );
  }
}

async function findPlan(companyId, planId) {
  if (!mongoose.isValidObjectId(planId)) {
    fail("Invalid maintenance plan identifier.", 400, "INVALID_PLAN_ID");
  }

  const plan = await MaintenancePlan.findOne({
    _id: planId,
    company: companyId,
  });

  if (!plan) {
    fail("Maintenance plan not found.", 404, "MAINTENANCE_PLAN_NOT_FOUND");
  }

  return plan;
}

export async function createMaintenancePlan({ companyId, userId, input }) {
  await assertActiveCompany(companyId);

  if (!mongoose.isValidObjectId(userId)) {
    fail("A valid creator identifier is required.", 400, "INVALID_USER_ID");
  }

  await assertActiveAsset(companyId, input.assetId);
  await assertActiveTechnician(companyId, input.assignedTo);

  const startsAt = assertValidDate(input.startsAt, "startsAt");

  const endsAt =
    input.endsAt == null ? undefined : assertValidDate(input.endsAt, "endsAt");

  assertValidDateRange(startsAt, endsAt);
  assertValidFrequency(input.frequency, input.interval);

  const nextDueAt = findNextOccurrence(
    startsAt,
    input.frequency,
    input.interval,
    new Date(),
    endsAt,
  );

  return MaintenancePlan.create({
    company: companyId,
    asset: input.assetId,
    name: input.name,
    description: input.description,
    maintenanceInstructions: input.maintenanceInstructions,
    frequency: input.frequency,
    interval: input.interval,
    startsAt,
    nextDueAt,
    endsAt,
    priority: input.priority ?? "MEDIUM",
    assignedTo: input.assignedTo ?? undefined,
    estimatedDurationMinutes: input.estimatedDurationMinutes ?? undefined,
    createdBy: userId,
    status: "ACTIVE",
  });
}

export async function listMaintenancePlans({
  companyId,
  page = 1,
  limit = 20,
  status,
  assetId,
  search,
}) {
  await assertActiveCompany(companyId);

  const filter = { company: companyId };

  if (status) {
    filter.status = status;
  }

  if (assetId) {
    if (!mongoose.isValidObjectId(assetId)) {
      fail("Invalid asset identifier.", 400, "INVALID_ASSET_ID");
    }

    filter.asset = assetId;
  }

  if (search) {
    const escaped = search.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    filter.name = { $regex: escaped, $options: "i" };
  }

  const skip = (page - 1) * limit;

  const [plans, total] = await Promise.all([
    MaintenancePlan.find(filter)
      .populate({
        path: "asset",
        select: "assetCode name category status",
      })
      .populate({
        path: "assignedTo",
        select: "fullName email",
      })
      .sort({ createdAt: -1, _id: -1 })
      .skip(skip)
      .limit(limit)
      .lean(),

    MaintenancePlan.countDocuments(filter),
  ]);

  return {
    plans,
    pagination: {
      page,
      limit,
      total,
      totalPages: Math.ceil(total / limit),
      hasNextPage: page * limit < total,
      hasPreviousPage: page > 1,
    },
  };
}

export async function getMaintenancePlan({ companyId, planId }) {
  await assertActiveCompany(companyId);

  const plan = await findPlan(companyId, planId);

  await plan.populate([
    {
      path: "asset",
      select: "assetCode name category status",
    },
    {
      path: "assignedTo",
      select: "fullName email",
    },
  ]);

  return plan;
}

export async function updateMaintenancePlan({ companyId, planId, input }) {
  await assertActiveCompany(companyId);

  const plan = await findPlan(companyId, planId);

  if (plan.status === "ARCHIVED") {
    fail(
      "Archived plans cannot be updated.",
      409,
      "MAINTENANCE_PLAN_NOT_EDITABLE",
    );
  }

  if (input.assetId !== undefined) {
    await assertActiveAsset(companyId, input.assetId);
  }

  if (input.assignedTo !== undefined && input.assignedTo !== null) {
    await assertActiveTechnician(companyId, input.assignedTo);
  }

  const startsAt =
    input.startsAt !== undefined
      ? assertValidDate(input.startsAt, "startsAt")
      : new Date(plan.startsAt);

  const endsAt =
    input.endsAt === null
      ? undefined
      : input.endsAt !== undefined
        ? assertValidDate(input.endsAt, "endsAt")
        : plan.endsAt;

  assertValidDateRange(startsAt, endsAt);

  const frequency = input.frequency ?? plan.frequency;
  const interval = input.interval ?? plan.interval;

  assertValidFrequency(frequency, interval);

  const scheduleChanged =
    input.startsAt !== undefined ||
    input.frequency !== undefined ||
    input.interval !== undefined ||
    input.endsAt !== undefined;

  const setFields = {};
  const unsetFields = {};

  const fieldMap = {
    assetId: "asset",
    name: "name",
    description: "description",
    maintenanceInstructions: "maintenanceInstructions",
    frequency: "frequency",
    interval: "interval",
    priority: "priority",
    assignedTo: "assignedTo",
    estimatedDurationMinutes: "estimatedDurationMinutes",
  };

  for (const [inputKey, modelKey] of Object.entries(fieldMap)) {
    if (input[inputKey] === undefined) {
      continue;
    }

    const value = input[inputKey];

    if (value === null) {
      unsetFields[modelKey] = 1;
    } else {
      setFields[modelKey] = value;
    }
  }

  if (input.startsAt !== undefined) {
    setFields.startsAt = startsAt;
  }

  if (input.endsAt !== undefined) {
    if (endsAt === undefined) {
      unsetFields.endsAt = 1;
    } else {
      setFields.endsAt = endsAt;
    }
  }

  if (scheduleChanged) {
    setFields.nextDueAt = findNextOccurrence(
      startsAt,
      frequency,
      interval,
      new Date(),
      endsAt,
    );
  }

  const update = {};

  if (Object.keys(setFields).length > 0) {
    update.$set = setFields;
  }

  if (Object.keys(unsetFields).length > 0) {
    update.$unset = unsetFields;
  }

  if (Object.keys(update).length === 0) {
    return plan;
  }

  // Reject stale updates if another request changed the plan first.
  const updatedPlan = await MaintenancePlan.findOneAndUpdate(
    {
      _id: plan._id,
      company: companyId,
      updatedAt: plan.updatedAt,
      status: plan.status,
    },
    update,
    {
      new: true,
      runValidators: true,
    },
  );

  if (!updatedPlan) {
    fail(
      "The maintenance plan changed while you were editing it. Reload and try again.",
      409,
      "MAINTENANCE_PLAN_UPDATE_CONFLICT",
    );
  }

  return updatedPlan;
}

export async function updateMaintenancePlanStatus({
  companyId,
  planId,
  status,
  membership,
}) {
  await assertActiveCompany(companyId);

  if (!MANAGEMENT_ROLES.has(membership?.role)) {
    fail(
      "Only company management can change maintenance plan status.",
      403,
      "MAINTENANCE_PLAN_STATUS_FORBIDDEN",
    );
  }

  const plan = await findPlan(companyId, planId);

  if (plan.status === "ARCHIVED" && status !== "ARCHIVED") {
    fail(
      "Archived plans cannot be reactivated through this endpoint.",
      409,
      "MAINTENANCE_PLAN_ARCHIVED",
    );
  }

  if (status === "ACTIVE") {
    await assertActiveAsset(companyId, plan.asset);

    if (plan.assignedTo) {
      await assertActiveTechnician(companyId, plan.assignedTo);
    }

    // An expired plan cannot be reactivated without editing its schedule.
    if (plan.endsAt && plan.nextDueAt > plan.endsAt) {
      fail(
        "This plan has expired. Update its schedule before reactivating it.",
        409,
        "MAINTENANCE_PLAN_EXPIRED",
      );
    }
  }

  if (plan.status === status) {
    return plan;
  }

  const updatedPlan = await MaintenancePlan.findOneAndUpdate(
    {
      _id: plan._id,
      company: companyId,
      status: plan.status,
      updatedAt: plan.updatedAt,
    },
    { $set: { status } },
    {
      new: true,
      runValidators: true,
    },
  );

  if (!updatedPlan) {
    fail(
      "The maintenance plan changed while its status was being updated. Reload and try again.",
      409,
      "MAINTENANCE_PLAN_UPDATE_CONFLICT",
    );
  }

  return updatedPlan;
}
