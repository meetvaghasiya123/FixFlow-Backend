import mongoose from "mongoose";

import WorkOrder from "../models/WorkOrder.js";
import WorkOrderCounter from "../models/WorkOrderCounter.js";
import Ticket from "../models/Ticket.js";
import Company from "../models/Company.js";
import User from "../models/User.js";
import Membership from "../models/Membership.js";
import AppError from "../utils/AppError.js";

const MANAGEMENT_ROLES = ["OWNER", "ADMIN", "MANAGER"];

const WORK_ORDER_TRANSITIONS = Object.freeze({
  OPEN: ["ASSIGNED", "CANCELLED"],
  ASSIGNED: ["OPEN", "IN_PROGRESS", "CANCELLED"],
  IN_PROGRESS: ["ON_HOLD", "COMPLETED", "CANCELLED"],
  ON_HOLD: ["IN_PROGRESS", "COMPLETED", "CANCELLED"],
  COMPLETED: [],
  CANCELLED: [],
});

const TECHNICIAN_TRANSITIONS = Object.freeze({
  ASSIGNED: ["IN_PROGRESS"],
  IN_PROGRESS: ["ON_HOLD", "COMPLETED"],
  ON_HOLD: ["IN_PROGRESS", "COMPLETED"],
});

const fail = (message, statusCode, code) => {
  throw new AppError(message, { statusCode, code });
};

const isManagement = (role) => MANAGEMENT_ROLES.includes(role);

const escapeRegex = (value) => value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

const assertObjectId = (value, fieldName = "ID") => {
  if (!mongoose.isValidObjectId(value)) {
    fail(`Invalid ${fieldName}.`, 400, "INVALID_ID");
  }
};

// Reject inactive or platform-suspended companies.
const assertActiveCompany = async (companyId) => {
  const company = await Company.findOne({
    _id: companyId,
    status: "ACTIVE",
    platformStatus: { $ne: "SUSPENDED" },
  })
    .select("_id")
    .lean();

  if (!company) {
    fail(
      "This company is unavailable for work-order operations.",
      403,
      "COMPANY_UNAVAILABLE",
    );
  }
};

const assertManagementRole = (role) => {
  if (!isManagement(role)) {
    fail(
      "You do not have permission to manage work orders.",
      403,
      "WORK_ORDER_MANAGEMENT_FORBIDDEN",
    );
  }
};

// Enforce role-specific work-order access.
const assertCanReadWorkOrder = async ({ workOrder, membership, companyId }) => {
  const { role, userId } = membership;

  if (isManagement(role)) {
    return;
  }

  if (role === "TECHNICIAN") {
    if (String(workOrder.assignedTo ?? "") !== String(userId ?? "")) {
      fail("Work order not found.", 404, "WORK_ORDER_NOT_FOUND");
    }

    return;
  }

  // if (role === "TECHNICIAN") {
  //   if (workOrder.assignedTo?.toString() !== userId.toString()) {
  //     fail("Work order not found.", 404, "WORK_ORDER_NOT_FOUND");
  //   }

  //   return;
  // }

  if (role === "CUSTOMER") {
    // Prevent customer access to ticketless preventive work orders.
    if (!workOrder.ticket) {
      fail("Work order not found.", 404, "WORK_ORDER_NOT_FOUND");
    }

    const ownTicket = await Ticket.findOne({
      _id: workOrder.ticket,
      company: companyId,
      requester: userId,
    })
      .select("_id")
      .lean();

    if (!ownTicket) {
      fail("Work order not found.", 404, "WORK_ORDER_NOT_FOUND");
    }

    return;
  }

  fail(
    "You do not have permission to access this work order.",
    403,
    "WORK_ORDER_ACCESS_FORBIDDEN",
  );
};

// Every lookup must include the active company scope.
const getWorkOrderForCompany = async (companyId, workOrderId) => {
  assertObjectId(workOrderId, "work order ID");

  const workOrder = await WorkOrder.findOne({
    _id: workOrderId,
    company: companyId,
  });

  if (!workOrder) {
    fail("Work order not found.", 404, "WORK_ORDER_NOT_FOUND");
  }

  return workOrder;
};

// Allocate a sequential number per company.
// Number gaps can occur if subsequent work-order creation fails.

export const allocateWorkOrderNumber = async (companyId, session = null) => {
  const options = {
    new: true,
    upsert: true,
    setDefaultsOnInsert: true,
    runValidators: true,
    ...(session ? { session } : {}),
  };

  const counter = await WorkOrderCounter.findOneAndUpdate(
    { company: companyId },
    { $inc: { sequence: 1 } },
    options,
  );

  if (
    !counter ||
    !Number.isSafeInteger(counter.sequence) ||
    counter.sequence < 1
  ) {
    throw new AppError("Unable to allocate a valid work order number.", {
      statusCode: 500,
      code: "WORK_ORDER_NUMBER_ALLOCATION_FAILED",
    });
  }

  return counter.sequence;
};

// const allocateWorkOrderNumber = async (companyId) => {
// export const allocateWorkOrderNumber = async (companyId, session = null) => {
//   try {
//     const counter = await WorkOrderCounter.findOneAndUpdate(
//       { company: companyId },
//       { $inc: { sequence: 1 } },
//       {
//         new: true,
//         upsert: true,
//         setDefaultsOnInsert: true,
//         runValidators: true,
//       },
//     );

//     if (!counter) {
//       fail(
//         "Unable to allocate a work-order number.",
//         503,
//         "WORK_ORDER_NUMBER_UNAVAILABLE",
//       );
//     }

//     return counter.sequence;
//   } catch (error) {
//     if (error.code === 11000) {
//       const counter = await WorkOrderCounter.findOneAndUpdate(
//         { company: companyId },
//         { $inc: { sequence: 1 } },
//         {
//           new: true,
//           runValidators: true,
//         },
//       );

//       if (counter) {
//         return counter.sequence;
//       }
//     }

//     throw error;
//   }
// };

const assertValidSchedule = (start, end) => {
  if (start && end && new Date(end).getTime() <= new Date(start).getTime()) {
    fail(
      "Scheduled end time must be after the start time.",
      400,
      "INVALID_WORK_ORDER_SCHEDULE",
    );
  }
};

const assertValidTicket = (ticket) => {
  if (!ticket) {
    fail("Ticket not found in the active company.", 404, "TICKET_NOT_FOUND");
  }

  if (["RESOLVED", "CLOSED", "CANCELLED"].includes(ticket.status)) {
    fail(
      "A work order cannot be created for a resolved or closed ticket.",
      409,
      "TICKET_NOT_ELIGIBLE_FOR_WORK_ORDER",
    );
  }
};

// Assignment is only allowed to active technicians in the same company.
const assertActiveTechnician = async (companyId, userId) => {
  assertObjectId(userId, "technician ID");

  const membership = await Membership.findOne({
    user: userId,
    company: companyId,
    status: "ACTIVE",
    role: "TECHNICIAN",
  })
    .select("_id user company role status")
    .lean();

  if (!membership) {
    fail(
      "The selected user is not an active technician in this company.",
      400,
      "INVALID_WORK_ORDER_ASSIGNEE",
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
      "The selected technician is not an active user.",
      400,
      "INACTIVE_WORK_ORDER_ASSIGNEE",
    );
  }

  return user;
};

// 1. Create a ticket-based work order.
export async function createWorkOrder({ companyId, userId, role, input }) {
  assertManagementRole(role);
  assertObjectId(userId, "user ID");

  await assertActiveCompany(companyId);

  const ticket = await Ticket.findOne({
    _id: input.ticketId,
    company: companyId,
  })
    .select("_id company requester status")
    .lean();

  assertValidTicket(ticket);

  let assignedTo;

  if (input.assignedTo) {
    await assertActiveTechnician(companyId, input.assignedTo);
    assignedTo = input.assignedTo;
  }

  assertValidSchedule(input.scheduledStartAt, input.scheduledEndAt);

  const workOrderNumber = await allocateWorkOrderNumber(companyId);

  const workOrder = await WorkOrder.create({
    company: companyId,
    ticket: ticket._id,
    workOrderNumber,
    createdBy: userId,
    assignedTo,
    title: input.title,
    description: input.description,
    priority: input.priority ?? "MEDIUM",
    status: assignedTo ? "ASSIGNED" : "OPEN",
    scheduledStartAt: input.scheduledStartAt,
    scheduledEndAt: input.scheduledEndAt,
  });

  return workOrder;
}

// 2. List work orders.
export async function listWorkOrders({
  companyId,
  userId,
  role,
  page = 1,
  limit = 20,
  search,
  status,
  priority,
  assignedTo,
  ticketId,
}) {
  await assertActiveCompany(companyId);

  const filter = { company: companyId };

  if (status) {
    filter.status = status;
  }

  if (priority) {
    filter.priority = priority;
  }

  if (ticketId) {
    assertObjectId(ticketId, "ticket ID");
    filter.ticket = ticketId;
  }

  if (role === "TECHNICIAN") {
    filter.assignedTo = userId;
  } else if (role === "CUSTOMER") {
    const ownTicketFilter = {
      company: companyId,
      requester: userId,
    };

    if (ticketId) {
      ownTicketFilter._id = ticketId;
    }

    const ownTickets = await Ticket.find(ownTicketFilter).select("_id").lean();

    filter.ticket = {
      $in: ownTickets.map((ticket) => ticket._id),
    };
  } else if (isManagement(role)) {
    if (assignedTo) {
      assertObjectId(assignedTo, "technician ID");

      // Ensure the requested assignee belongs to this company.
      await assertActiveTechnician(companyId, assignedTo);

      filter.assignedTo = assignedTo;
    }
  } else {
    fail(
      "You do not have permission to list work orders.",
      403,
      "WORK_ORDER_ACCESS_FORBIDDEN",
    );
  }

  if (search) {
    const safeSearch = escapeRegex(search);

    const searchConditions = [
      { title: { $regex: safeSearch, $options: "i" } },
      { description: { $regex: safeSearch, $options: "i" } },
    ];

    if (/^\d+$/.test(search)) {
      searchConditions.push({
        workOrderNumber: Number(search),
      });
    }

    filter.$or = searchConditions;
  }

  const skip = (page - 1) * limit;

  const [workOrders, total] = await Promise.all([
    WorkOrder.find(filter)
      .sort({ createdAt: -1, _id: -1 })
      .skip(skip)
      .limit(limit)
      .lean(),

    WorkOrder.countDocuments(filter),
  ]);

  return {
    workOrders,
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

// 3. Retrieve one work order.
export async function getWorkOrderById({ companyId, workOrderId, membership }) {
  await assertActiveCompany(companyId);

  const workOrder = await getWorkOrderForCompany(companyId, workOrderId);

  await assertCanReadWorkOrder({
    workOrder,
    membership,
    companyId,
  });

  return workOrder;
}

// 4. Update work-order details and schedule.
export async function updateWorkOrder({
  companyId,
  workOrderId,
  membership,
  input,
}) {
  assertManagementRole(membership.role);
  await assertActiveCompany(companyId);

  const workOrder = await getWorkOrderForCompany(companyId, workOrderId);

  if (["COMPLETED", "CANCELLED"].includes(workOrder.status)) {
    fail(
      "Completed or cancelled work orders cannot be edited.",
      409,
      "WORK_ORDER_NOT_EDITABLE",
    );
  }

  const nextStart =
    input.scheduledStartAt !== undefined
      ? input.scheduledStartAt
      : workOrder.scheduledStartAt;

  const nextEnd =
    input.scheduledEndAt !== undefined
      ? input.scheduledEndAt
      : workOrder.scheduledEndAt;

  assertValidSchedule(nextStart, nextEnd);

  const updated = await WorkOrder.findOneAndUpdate(
    {
      _id: workOrderId,
      company: companyId,
      status: workOrder.status,
    },
    { $set: input },
    {
      new: true,
      runValidators: true,
    },
  );

  if (!updated) {
    fail(
      "Work order changed during this request. Refresh and retry.",
      409,
      "WORK_ORDER_UPDATE_CONFLICT",
    );
  }

  return updated;
}

// 5. Assign or unassign a technician.
export async function assignWorkOrder({
  companyId,
  workOrderId,
  membership,
  assignedTo,
}) {
  assertManagementRole(membership.role);
  await assertActiveCompany(companyId);

  const workOrder = await getWorkOrderForCompany(companyId, workOrderId);

  if (["COMPLETED", "CANCELLED"].includes(workOrder.status)) {
    fail(
      "Completed or cancelled work orders cannot be reassigned.",
      409,
      "WORK_ORDER_NOT_ASSIGNABLE",
    );
  }

  if (["IN_PROGRESS", "ON_HOLD"].includes(workOrder.status)) {
    fail(
      "Return the work order to an assignable state before changing its technician.",
      409,
      "WORK_ORDER_ASSIGNMENT_STATE_INVALID",
    );
  }

  if (assignedTo !== null) {
    await assertActiveTechnician(companyId, assignedTo);
  }

  const nextStatus = assignedTo !== null ? "ASSIGNED" : "OPEN";

  const update =
    assignedTo !== null
      ? {
          $set: {
            assignedTo,
            status: nextStatus,
          },
        }
      : {
          $set: {
            status: nextStatus,
          },
          $unset: {
            assignedTo: 1,
          },
        };

  const updated = await WorkOrder.findOneAndUpdate(
    {
      _id: workOrderId,
      company: companyId,
      status: workOrder.status,
    },
    update,
    {
      new: true,
      runValidators: true,
    },
  );

  if (!updated) {
    fail(
      "Work order changed during assignment. Refresh and retry.",
      409,
      "WORK_ORDER_ASSIGNMENT_CONFLICT",
    );
  }

  return updated;
}

// 6. Update work-order progress.
export async function updateWorkOrderStatus({
  companyId,
  workOrderId,
  membership,
  status,
  workPerformed,
  recommendations,
  laborMinutes,
}) {
  await assertActiveCompany(companyId);

  const workOrder = await getWorkOrderForCompany(companyId, workOrderId);

  const { role, userId } = membership;

  await assertCanReadWorkOrder({
    workOrder,
    membership,
    companyId,
  });

  const isTechnician = role === "TECHNICIAN";

  if (!isTechnician && !isManagement(role)) {
    fail(
      "You cannot update work-order progress.",
      403,
      "WORK_ORDER_STATUS_FORBIDDEN",
    );
  }

  const allowedTransitions = isTechnician
    ? (TECHNICIAN_TRANSITIONS[workOrder.status] ?? [])
    : (WORK_ORDER_TRANSITIONS[workOrder.status] ?? []);

  if (!allowedTransitions.includes(status)) {
    fail(
      `Transition from ${workOrder.status} to ${status} is not allowed.`,
      409,
      "INVALID_WORK_ORDER_STATUS_TRANSITION",
    );
  }

  if (status === "ASSIGNED" && !workOrder.assignedTo) {
    fail(
      "Assign a technician before moving the work order to ASSIGNED.",
      409,
      "WORK_ORDER_ASSIGNEE_REQUIRED",
    );
  }

  if (status === "IN_PROGRESS" && !workOrder.assignedTo) {
    fail(
      "Assign a technician before starting the work order.",
      409,
      "WORK_ORDER_ASSIGNEE_REQUIRED",
    );
  }

  if (status === "COMPLETED" && !workPerformed?.trim()) {
    fail(
      "Work performed is required to complete a work order.",
      400,
      "WORK_PERFORMED_REQUIRED",
    );
  }

  const update = { status };

  if (status === "IN_PROGRESS" && !workOrder.startedAt) {
    update.startedAt = new Date();
  }

  if (status === "COMPLETED") {
    update.completedAt = new Date();
  }

  if (workPerformed !== undefined) {
    update.workPerformed = workPerformed;
  }

  if (recommendations !== undefined) {
    update.recommendations = recommendations;
  }

  if (laborMinutes !== undefined) {
    update.laborMinutes = laborMinutes;
  }

  const updated = await WorkOrder.findOneAndUpdate(
    {
      _id: workOrderId,
      company: companyId,
      status: workOrder.status,
      ...(isTechnician ? { assignedTo: userId } : {}),
    },
    { $set: update },
    {
      new: true,
      runValidators: true,
    },
  );

  if (!updated) {
    fail(
      "Work order changed during the status update. Refresh and try again.",
      409,
      "WORK_ORDER_STATUS_CONFLICT",
    );
  }

  return updated;
}
