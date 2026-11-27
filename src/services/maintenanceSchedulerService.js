import mongoose from "mongoose";

import MaintenancePlan from "../models/MaintenancePlan.js";
import WorkOrder from "../models/WorkOrder.js";
import Asset from "../models/Asset.js";
import Company from "../models/Company.js";

import AppError from "../utils/AppError.js";
import { allocateWorkOrderNumber } from "./workOrderService.js";
import { calculateNextRunAt } from "./maintenancePlanService.js";
import { recordWorkOrderSystemActivity } from "./workOrderActivityService.js";

const MAX_BATCH_SIZE = 500;

const fail = (message, statusCode, code) => {
  throw new AppError(message, { statusCode, code });
};

const isDuplicateKeyError = (error) => error?.code === 11000;

const isTransientTransactionError = (error) =>
  error?.hasErrorLabel?.("TransientTransactionError") ||
  error?.hasErrorLabel?.("UnknownTransactionCommitResult");

const normalizeId = (value) => (value == null ? "" : String(value));

async function assertCompanyAndAssetActive(plan, session) {
  const company = await Company.findOne({
    _id: plan.company,
    status: "ACTIVE",
    platformStatus: { $ne: "SUSPENDED" },
  })
    .session(session)
    .select("_id")
    .lean();

  if (!company) {
    fail(
      "The maintenance plan's company is inactive or suspended.",
      409,
      "COMPANY_INACTIVE",
    );
  }

  const asset = await Asset.findOne({
    _id: plan.asset,
    company: plan.company,
    status: "ACTIVE",
  })
    .session(session)
    .select("_id")
    .lean();

  if (!asset) {
    fail(
      "The maintenance plan's asset is not active.",
      409,
      "MAINTENANCE_ASSET_INACTIVE",
    );
  }
}

async function advancePlan(plan, occurrence, session) {
  const nextDueAt = calculateNextRunAt(
    occurrence,
    plan.frequency,
    plan.interval,
  );

  if (
    !(nextDueAt instanceof Date) ||
    Number.isNaN(nextDueAt.getTime()) ||
    nextDueAt <= occurrence
  ) {
    fail(
      "The maintenance recurrence produced an invalid next date.",
      500,
      "INVALID_NEXT_MAINTENANCE_DATE",
    );
  }

  const shouldArchive = Boolean(plan.endsAt && nextDueAt > plan.endsAt);

  const result = await MaintenancePlan.updateOne(
    {
      _id: plan._id,
      company: plan.company,
      status: "ACTIVE",
      nextDueAt: occurrence,
    },
    {
      $set: {
        lastGeneratedAt: new Date(),
        nextDueAt,
        ...(shouldArchive ? { status: "ARCHIVED" } : {}),
      },
    },
    { session },
  );

  if (result.modifiedCount !== 1) {
    fail(
      "The maintenance plan changed while its occurrence was being processed.",
      409,
      "MAINTENANCE_PLAN_ADVANCE_CONFLICT",
    );
  }

  return { nextDueAt, archived: shouldArchive };
}

async function processOccurrence(planId, now) {
  const session = await mongoose.startSession();

  let outcome;

  try {
    await session.withTransaction(
      async () => {
        const plan = await MaintenancePlan.findOne({
          _id: planId,
          status: "ACTIVE",
          nextDueAt: { $lte: now },
        }).session(session);

        if (!plan) {
          outcome = { skipped: true };
          return;
        }

        const occurrence = plan.nextDueAt;

        if (
          !(occurrence instanceof Date) ||
          Number.isNaN(occurrence.getTime())
        ) {
          fail(
            "Maintenance plan has an invalid nextDueAt value.",
            500,
            "INVALID_MAINTENANCE_SCHEDULE",
          );
        }

        // Never create a work order outside the plan's allowed date range.
        if (plan.endsAt && occurrence > plan.endsAt) {
          const archived = await MaintenancePlan.updateOne(
            {
              _id: plan._id,
              company: plan.company,
              status: "ACTIVE",
              nextDueAt: occurrence,
            },
            { $set: { status: "ARCHIVED" } },
            { session },
          );

          if (archived.modifiedCount !== 1) {
            fail(
              "The expired maintenance plan could not be archived.",
              409,
              "MAINTENANCE_PLAN_ARCHIVE_CONFLICT",
            );
          }

          outcome = { skipped: true, archived: true };
          return;
        }

        await assertCompanyAndAssetActive(plan, session);

        const occurrenceFilter = {
          company: plan.company,
          maintenancePlan: plan._id,
          scheduledFor: occurrence,
        };

        // Recover a previous occurrence if it exists. The unique index
        // on company + maintenancePlan + scheduledFor is also required.
        const existing = await WorkOrder.findOne(occurrenceFilter)
          .session(session)
          .select("_id workOrderNumber")
          .lean();

        if (existing) {
          await advancePlan(plan, occurrence, session);

          outcome = {
            created: false,
            duplicateRecovered: true,
            workOrderId: existing._id,
            workOrderNumber: existing.workOrderNumber,
            companyId: plan.company,
          };

          return;
        }

        const workOrderNumber = await allocateWorkOrderNumber(
          plan.company,
          session,
        );

        const title = `Preventive maintenance: ${plan.name}`.slice(0, 160);

        const estimatedMinutes = plan.estimatedDurationMinutes;

        const scheduledEndAt =
          Number.isInteger(estimatedMinutes) && estimatedMinutes > 0
            ? new Date(occurrence.getTime() + estimatedMinutes * 60_000)
            : undefined;

        const workOrderData = {
          company: plan.company,
          asset: plan.asset,
          maintenancePlan: plan._id,
          scheduledFor: occurrence,
          workOrderNumber,
          createdBy: plan.createdBy,
          title,
          description: [
            plan.description,
            plan.maintenanceInstructions
              ? `Maintenance instructions: ${plan.maintenanceInstructions}`
              : undefined,
          ]
            .filter(Boolean)
            .join("\n\n"),
          status: plan.assignedTo ? "ASSIGNED" : "OPEN",
          priority: plan.priority,
          scheduledStartAt: occurrence,
          ...(plan.assignedTo ? { assignedTo: plan.assignedTo } : {}),
          ...(scheduledEndAt ? { scheduledEndAt } : {}),
        };

        // No ticket is supplied: preventive work orders are asset-based.
        const [workOrder] = await WorkOrder.create([workOrderData], {
          session,
        });

        await advancePlan(plan, occurrence, session);

        outcome = {
          created: true,
          duplicateRecovered: false,
          workOrderId: workOrder._id,
          workOrderNumber,
          companyId: plan.company,
          actorId: plan.createdBy,
        };

        // outcome = {
        //   created: true,
        //   duplicateRecovered: false,
        //   workOrderId: workOrder._id,
        //   workOrderNumber,
        //   companyId: plan.company,
        // };
      },
      {
        readConcern: { level: "snapshot" },
        writeConcern: { w: "majority" },
        readPreference: "primary",
      },
    );

    return outcome ?? { skipped: true };
  } finally {
    await session.endSession();
  }
}

export async function runDueMaintenancePlans({
  now = new Date(),
  batchSize = 100,
} = {}) {
  if (!(now instanceof Date) || Number.isNaN(now.getTime())) {
    fail("now must be a valid Date.", 400, "INVALID_SCHEDULER_DATE");
  }

  if (
    !Number.isInteger(batchSize) ||
    batchSize < 1 ||
    batchSize > MAX_BATCH_SIZE
  ) {
    fail(
      `batchSize must be between 1 and ${MAX_BATCH_SIZE}.`,
      400,
      "INVALID_BATCH_SIZE",
    );
  }

  const duePlans = await MaintenancePlan.find({
    status: "ACTIVE",
    nextDueAt: { $lte: now },
  })
    .sort({ nextDueAt: 1, _id: 1 })
    .select("_id company")
    .limit(batchSize)
    .lean();

  const results = {
    checked: duePlans.length,
    created: 0,
    duplicateRecovered: 0,
    skipped: 0,
    failed: 0,
    activityFailures: 0,
    errors: [],
  };

  for (const duePlan of duePlans) {
    let result;

    try {
      if (!mongoose.isValidObjectId(duePlan._id)) {
        fail(
          "Maintenance plan has an invalid identifier.",
          500,
          "INVALID_MAINTENANCE_PLAN_ID",
        );
      }

      result = await processOccurrence(duePlan._id, now);

      if (result.skipped) {
        results.skipped += 1;
        continue;
      }

      if (result.created) {
        results.created += 1;
      } else if (result.duplicateRecovered) {
        results.duplicateRecovered += 1;
      }
    } catch (error) {
      if (isDuplicateKeyError(error)) {
        const currentPlan = await MaintenancePlan.findById(duePlan._id)
          .select("status nextDueAt lastGeneratedAt")
          .lean()
          .catch(() => null);

        if (
          currentPlan &&
          (currentPlan.status !== "ACTIVE" ||
            (currentPlan.lastGeneratedAt && currentPlan.nextDueAt))
        ) {
          results.skipped += 1;
          continue;
        }
      }

      results.failed += 1;

      results.errors.push({
        planId: normalizeId(duePlan._id),
        code: error.code || "MAINTENANCE_GENERATION_FAILED",
        message: error.message || "Maintenance generation failed.",
        retryable: Boolean(
          isTransientTransactionError(error) || isDuplicateKeyError(error),
        ),
      });

      continue;
    }

    try {
      // await recordWorkOrderSystemActivity({
      //   companyId: result.companyId,
      //   workOrderId: result.workOrderId,
      //   actorId: null,
      //   actorType: "SYSTEM",
      //   type: "WORK_ORDER_CREATED",
      //   content: `Preventive maintenance work order ${result.workOrderNumber} generated.`,
      // });
      await recordWorkOrderSystemActivity({
        companyId: result.companyId,
        workOrderId: result.workOrderId,
        actorId: result.actorId,
        type: "WORK_ORDER_CREATED",
        content: `Preventive maintenance work order ${result.workOrderNumber} generated.`,
      });
    } catch (error) {
      results.activityFailures += 1;

      results.errors.push({
        planId: normalizeId(duePlan._id),
        workOrderId: normalizeId(result.workOrderId),
        code: "WORK_ORDER_ACTIVITY_RECORDING_FAILED",
        message: error.message || "Work order activity recording failed.",
        retryable: true,
      });
    }
  }

  return results;
}
