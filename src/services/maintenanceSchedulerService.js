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

/**
 * Advances exactly the occurrence currently stored in nextDueAt.
 * Must be called inside the transaction that creates or recovers
 * the corresponding work order.
 */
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

/**
 * Creates or recovers a single scheduled occurrence atomically.
 */
async function processOccurrence(planId, now) {
  const session = await mongoose.startSession();

  let outcome;

  try {
    await session.withTransaction(
      async () => {
        // Re-read current state inside the transaction. The initially
        // queried plan may have been edited or paused by another request.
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

/**
 * Processes a bounded batch of due maintenance plans.
 *
 * Run this from a protected internal job or scheduler, not from
 * an unauthenticated public API endpoint.
 */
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
      // Another worker may have committed the same occurrence while
      // this worker was attempting to create it. The next run can
      // recover it through the unique occurrence index.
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

    // Activity logging is deliberately outside the transaction because
    // the existing activity-service contract may not accept a session.
    // If it fails, the work order and plan remain committed; this result
    // flags the missing activity instead of trying to generate again.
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

// import mongoose from "mongoose";

// import MaintenancePlan from "../models/MaintenancePlan.js";
// import WorkOrder from "../models/WorkOrder.js";
// import WorkOrderCounter from "../models/WorkOrderCounter.js";
// import AppError from "../utils/AppError.js";
// import { calculateNextRunAt } from "./maintenancePlanService.js";
// import { recordWorkOrderSystemActivity } from "./workOrderActivityService.js";

// const fail = (message, statusCode, code) => {
//   throw new AppError(message, { statusCode, code });
// };

// const MAX_BATCH_SIZE = 500;

// async function allocateWorkOrderNumber(companyId) {
//   const counter = await WorkOrderCounter.findOneAndUpdate(
//     { company: companyId },
//     { $inc: { sequence: 1 } },
//     {
//       new: true,
//       upsert: true,
//       setDefaultsOnInsert: true,
//     },
//   );

//   if (
//     !counter ||
//     !Number.isSafeInteger(counter.sequence) ||
//     counter.sequence < 1
//   ) {
//     fail(
//       "Unable to allocate a valid work order number.",
//       500,
//       "WORK_ORDER_NUMBER_ALLOCATION_FAILED",
//     );
//   }

//   // Keep the number's type consistent with WorkOrder.workOrderNumber.
//   return counter.sequence;
// }

// /**
//  * Advances a maintenance plan only when its next occurrence is the
//  * occurrence being processed.
//  *
//  * If another worker has already advanced the plan, the operation is
//  * treated as recovered. An unchanged ACTIVE plan means advancement failed.
//  */
// async function advancePlan(plan, occurrence) {
//   const nextRunAt = calculateNextRunAt(
//     occurrence,
//     plan.frequency,
//     plan.interval,
//   );

//   const isExpired = Boolean(plan.endAt && nextRunAt > plan.endAt);

//   const result = await MaintenancePlan.updateOne(
//     {
//       _id: plan._id,
//       company: plan.company,
//       status: "ACTIVE",
//       nextRunAt: occurrence,
//     },
//     {
//       $set: {
//         lastRunAt: occurrence,
//         nextRunAt,
//         ...(isExpired ? { status: "COMPLETED" } : {}),
//       },
//     },
//   );

//   if (result.modifiedCount === 1) {
//     return true;
//   }

//   // A concurrent worker may have already advanced the plan.
//   const currentPlan = await MaintenancePlan.findOne({
//     _id: plan._id,
//     company: plan.company,
//   })
//     .select("status nextRunAt lastRunAt")
//     .lean();

//   if (!currentPlan) {
//     fail(
//       "Maintenance plan no longer exists.",
//       404,
//       "MAINTENANCE_PLAN_NOT_FOUND",
//     );
//   }

//   if (
//     (currentPlan.lastRunAt && currentPlan.lastRunAt >= occurrence) ||
//     (currentPlan.nextRunAt && currentPlan.nextRunAt > occurrence) ||
//     currentPlan.status !== "ACTIVE"
//   ) {
//     return true;
//   }

//   fail(
//     "Maintenance plan could not be advanced.",
//     409,
//     "MAINTENANCE_PLAN_ADVANCE_CONFLICT",
//   );
// }

// async function createOccurrence(plan, occurrence) {
//   const occurrenceFilter = {
//     company: plan.company,
//     maintenancePlan: plan._id,
//     scheduledFor: occurrence,
//   };

//   const existing = await WorkOrder.findOne(occurrenceFilter)
//     .select("_id")
//     .lean();

//   if (existing) {
//     await advancePlan(plan, occurrence);

//     return {
//       created: false,
//       duplicateRecovered: true,
//       workOrderId: existing._id,
//     };
//   }

//   const workOrderNumber = await allocateWorkOrderNumber(plan.company);

//   let workOrder;

//   try {
//     workOrder = await WorkOrder.create({
//       company: plan.company,
//       asset: plan.asset,
//       maintenancePlan: plan._id,
//       scheduledFor: occurrence,

//       // Preventive maintenance work orders do not require a ticket.
//       workOrderNumber,

//       createdBy: plan.createdBy,
//       assignedTo: plan.assignedTo,
//       title: `Preventive maintenance: ${plan.name}`,
//       description: [
//         plan.description,
//         plan.instructions
//           ? `Maintenance instructions: ${plan.instructions}`
//           : undefined,
//       ]
//         .filter(Boolean)
//         .join("\n\n"),
//       status: plan.assignedTo ? "ASSIGNED" : "OPEN",
//       priority: plan.priority,
//       scheduledStartAt: occurrence,
//     });
//   } catch (error) {
//     if (error?.code === 11000) {
//       // A duplicate work-order number is not necessarily a duplicate
//       // maintenance occurrence. Confirm the actual occurrence exists.
//       const duplicateOccurrence = await WorkOrder.findOne(occurrenceFilter)
//         .select("_id")
//         .lean();

//       if (duplicateOccurrence) {
//         await advancePlan(plan, occurrence);

//         return {
//           created: false,
//           duplicateRecovered: true,
//           workOrderId: duplicateOccurrence._id,
//         };
//       }
//     }

//     throw error;
//   }

//   // These operations are not atomic together. If activity recording fails,
//   // the next scheduler run can find the work order and recover plan progress.
//   // A transaction or durable outbox is recommended for stronger guarantees.
//   await recordWorkOrderSystemActivity({
//     companyId: plan.company,
//     workOrderId: workOrder._id,
//     actorId: plan.createdBy,
//     type: "WORK_ORDER_CREATED",
//     content: `Preventive maintenance work order ${workOrderNumber} generated.`,
//   });

//   await advancePlan(plan, occurrence);

//   return {
//     created: true,
//     duplicateRecovered: false,
//     workOrderId: workOrder._id,
//   };
// }

// /**
//  * Run through a protected internal job or scheduled worker.
//  *
//  * Processes at most one due occurrence per plan per invocation.
//  * Subsequent invocations catch up on overdue occurrences.
//  */
// export async function runDueMaintenancePlans({
//   now = new Date(),
//   batchSize = 100,
// } = {}) {
//   if (!(now instanceof Date) || Number.isNaN(now.getTime())) {
//     fail("now must be a valid Date.", 400, "INVALID_SCHEDULER_DATE");
//   }

//   if (
//     !Number.isInteger(batchSize) ||
//     batchSize < 1 ||
//     batchSize > MAX_BATCH_SIZE
//   ) {
//     fail(
//       `batchSize must be between 1 and ${MAX_BATCH_SIZE}.`,
//       400,
//       "INVALID_BATCH_SIZE",
//     );
//   }

//   const plans = await MaintenancePlan.find({
//     status: "ACTIVE",
//     nextRunAt: { $lte: now },
//   })
//     .sort({ nextRunAt: 1, _id: 1 })
//     .limit(batchSize)
//     .lean();

//   const results = {
//     checked: plans.length,
//     created: 0,
//     duplicateRecovered: 0,
//     skipped: 0,
//     failed: 0,
//     errors: [],
//   };

//   for (const plan of plans) {
//     try {
//       if (!mongoose.isValidObjectId(plan._id)) {
//         fail(
//           "Maintenance plan has an invalid identifier.",
//           500,
//           "INVALID_MAINTENANCE_PLAN_ID",
//         );
//       }

//       const occurrence = plan.nextRunAt;

//       if (!(occurrence instanceof Date) || Number.isNaN(occurrence.getTime())) {
//         fail(
//           "Maintenance plan has an invalid nextRunAt value.",
//           500,
//           "INVALID_MAINTENANCE_SCHEDULE",
//         );
//       }

//       // Do not generate occurrences beyond the maintenance plan's end date.
//       if (plan.endAt && occurrence > plan.endAt) {
//         const updateResult = await MaintenancePlan.updateOne(
//           {
//             _id: plan._id,
//             company: plan.company,
//             status: "ACTIVE",
//             nextRunAt: occurrence,
//           },
//           { $set: { status: "COMPLETED" } },
//         );

//         if (updateResult.modifiedCount === 1) {
//           results.skipped += 1;
//         }

//         continue;
//       }

//       const result = await createOccurrence(plan, occurrence);

//       if (result.created) {
//         results.created += 1;
//       } else if (result.duplicateRecovered) {
//         results.duplicateRecovered += 1;
//       }
//     } catch (error) {
//       results.failed += 1;

//       results.errors.push({
//         planId: String(plan._id),
//         code: error.code || "MAINTENANCE_GENERATION_FAILED",
//         message: error.message || "Maintenance occurrence generation failed.",
//       });
//     }
//   }

//   return results;
// }

// // import MaintenancePlan from "../models/MaintenancePlan.js";
// // import WorkOrder from "../models/WorkOrder.js";
// // import WorkOrderCounter from "../models/WorkOrderCounter.js";
// // import AppError from "../utils/AppError.js";
// // import { calculateNextRunAt } from "./maintenancePlanService.js";
// // import { recordWorkOrderSystemActivity } from "./workOrderActivityService.js";

// // const fail = (message, statusCode, code) => {
// //   throw new AppError(message, { statusCode, code });
// // };

// // async function allocateWorkOrderNumber(companyId) {
// //   const counter = await WorkOrderCounter.findOneAndUpdate(
// //     { company: companyId },
// //     { $inc: { sequence: 1 } },
// //     {
// //       new: true,
// //       upsert: true,
// //       setDefaultsOnInsert: true,
// //     },
// //   );

// //   return `WO-${String(counter.sequence).padStart(6, "0")}`;
// // }

// // async function advancePlan(plan, occurrence) {
// //   const nextRunAt = calculateNextRunAt(
// //     occurrence,
// //     plan.frequency,
// //     plan.interval,
// //   );

// //   const isExpired = plan.endAt && nextRunAt > plan.endAt;

// //   const result = await MaintenancePlan.updateOne(
// //     {
// //       _id: plan._id,
// //       company: plan.company,
// //       status: "ACTIVE",
// //       nextRunAt: occurrence,
// //     },
// //     {
// //       $set: {
// //         lastRunAt: occurrence,
// //         nextRunAt,
// //         ...(isExpired ? { status: "COMPLETED" } : {}),
// //       },
// //     },
// //   );

// //   return result.modifiedCount === 1;
// // }

// // async function createOccurrence(plan, occurrence) {
// //   const existing = await WorkOrder.findOne({
// //     company: plan.company,
// //     maintenancePlan: plan._id,
// //     scheduledFor: occurrence,
// //   }).lean();

// //   if (existing) {
// //     // Recover from a previous run that created the work order
// //     // but stopped before advancing the plan.
// //     await advancePlan(plan, occurrence);
// //     return { created: false, duplicateRecovered: true };
// //   }

// //   const workOrderNumber = await allocateWorkOrderNumber(plan.company);

// //   try {
// //     const workOrder = await WorkOrder.create({
// //       company: plan.company,
// //       asset: plan.asset,
// //       maintenancePlan: plan._id,
// //       scheduledFor: occurrence,
// //       ticket: undefined,
// //       workOrderNumber,
// //       createdBy: plan.createdBy,
// //       assignedTo: plan.assignedTo,
// //       title: `Preventive maintenance: ${plan.name}`,
// //       description: [
// //         plan.description,
// //         plan.instructions
// //           ? `Maintenance instructions: ${plan.instructions}`
// //           : undefined,
// //       ]
// //         .filter(Boolean)
// //         .join("\n\n"),
// //       status: plan.assignedTo ? "ASSIGNED" : "OPEN",
// //       priority: plan.priority,
// //       scheduledStartAt: occurrence,
// //     });

// //     await recordWorkOrderSystemActivity({
// //       companyId: plan.company,
// //       workOrderId: workOrder._id,
// //       actorId: plan.createdBy,
// //       type: "WORK_ORDER_CREATED",
// //       content: `Preventive maintenance work order ${workOrderNumber} generated.`,
// //     });

// //     await advancePlan(plan, occurrence);

// //     return { created: true, workOrderId: workOrder._id };
// //   } catch (error) {
// //     // A concurrent worker may have inserted this occurrence first.
// //     if (error?.code === 11000) {
// //       await advancePlan(plan, occurrence);
// //       return { created: false, duplicateRecovered: true };
// //     }

// //     throw error;
// //   }
// // }

// // /**
// //  * Run from a scheduled worker or a protected internal job.
// //  *
// //  * One occurrence per plan is processed per invocation. If the worker
// //  * is delayed, subsequent invocations catch up without duplicating an
// //  * occurrence. A bounded batch keeps each run predictable.
// //  */
// // export async function runDueMaintenancePlans({
// //   now = new Date(),
// //   batchSize = 100,
// // } = {}) {
// //   if (!Number.isInteger(batchSize) || batchSize < 1 || batchSize > 500) {
// //     fail("batchSize must be between 1 and 500.", 400, "INVALID_BATCH_SIZE");
// //   }

// //   const plans = await MaintenancePlan.find({
// //     status: "ACTIVE",
// //     nextRunAt: { $lte: now },
// //     $or: [
// //       { endAt: { $exists: false } },
// //       { endAt: null },
// //       { endAt: { $gte: new Date(0) } },
// //     ],
// //   })
// //     .sort({ nextRunAt: 1, _id: 1 })
// //     .limit(batchSize)
// //     .lean();

// //   const results = {
// //     checked: plans.length,
// //     created: 0,
// //     duplicateRecovered: 0,
// //     failed: 0,
// //     errors: [],
// //   };

// //   for (const plan of plans) {
// //     if (plan.endAt && plan.nextRunAt > plan.endAt) {
// //       await MaintenancePlan.updateOne(
// //         {
// //           _id: plan._id,
// //           company: plan.company,
// //           status: "ACTIVE",
// //           nextRunAt: plan.nextRunAt,
// //         },
// //         { $set: { status: "COMPLETED" } },
// //       );
// //       continue;
// //     }

// //     try {
// //       const result = await createOccurrence(plan, plan.nextRunAt);

// //       if (result.created) results.created += 1;
// //       if (result.duplicateRecovered) results.duplicateRecovered += 1;
// //     } catch (error) {
// //       results.failed += 1;
// //       results.errors.push({
// //         planId: String(plan._id),
// //         code: error.code || "MAINTENANCE_GENERATION_FAILED",
// //         message: error.message,
// //       });
// //     }
// //   }

// //   return results;
// // }
