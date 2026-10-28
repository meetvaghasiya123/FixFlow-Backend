import mongoose from "mongoose";

import Ticket from "../models/Ticket.js";
import TicketCounter from "../models/TicketCounter.js";
import Customer from "../models/Customer.js";
import Company from "../models/Company.js";
import User from "../models/User.js";
import Membership from "../models/Membership.js";
import AppError from "../utils/AppError.js";

const MANAGEMENT_ROLES = ["OWNER", "ADMIN", "MANAGER"];

function fail(message, statusCode, code) {
  return new AppError(message, { statusCode, code });
}

function ticketNotFound() {
  return fail("Ticket not found.", 404, "TICKET_NOT_FOUND");
}

function escapeRegex(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function assertObjectId(value, label) {
  if (!mongoose.isValidObjectId(value)) {
    throw fail(`Invalid ${label}.`, 400, "INVALID_ID");
  }
}

function normalizeId(value) {
  return value == null ? "" : String(value);
}

function isManagement(role) {
  return MANAGEMENT_ROLES.includes(role);
}

function assertCanReadTicket(ticket, membership) {
  if (isManagement(membership.role)) return;

  const userId = normalizeId(membership.userId);

  if (
    membership.role === "TECHNICIAN" &&
    normalizeId(ticket.assignedTo) === userId
  ) {
    return;
  }

  if (
    membership.role === "CUSTOMER" &&
    normalizeId(ticket.requester) === userId
  ) {
    return;
  }

  throw ticketNotFound();
}

// function assertCanReadTicket(ticket, membership) {
//   if (isManagement(membership.role)) return;

//   if (
//     membership.role === "TECHNICIAN" &&
//     ticket.assignedTo?.toString() === membership.userId
//   ) {
//     return;
//   }

//   if (
//     membership.role === "CUSTOMER" &&
//     ticket.requester.toString() === membership.userId
//   ) {
//     return;
//   }

//   throw ticketNotFound();
// }

// async function assertActiveCompany(companyId) {
//   const company = await Company.findOne({
//     _id: companyId,
//     status: "ACTIVE",
//   })
//     .select("_id")
//     .lean();

//   if (!company) {
//     throw fail("Company not found.", 404, "COMPANY_NOT_FOUND");
//   }
// }

// The atomic counter may leave gaps if a later operation fails.
// Gaps are acceptable; duplicate ticket numbers are not.

async function assertActiveCompany(companyId) {
  const company = await Company.findOne({
    _id: companyId,
    status: "ACTIVE",
    platformStatus: { $ne: "SUSPENDED" },
  })
    .select("_id")
    .lean();

  if (!company) {
    throw fail(
      "Company is unavailable or suspended.",
      403,
      "COMPANY_UNAVAILABLE",
    );
  }
}

async function allocateTicketNumber(companyId) {
  try {
    const counter = await TicketCounter.findOneAndUpdate(
      { company: companyId },
      {
        $inc: { sequence: 1 },
        $setOnInsert: { company: companyId },
      },
      {
        new: true,
        upsert: true,
        runValidators: true,
        setDefaultsOnInsert: true,
      },
    ).lean();

    return counter.sequence;
  } catch (error) {
    // Two first-time upserts can race to create the counter document.
    // On a duplicate-key race, retry without upsert.
    if (error?.code !== 11000) throw error;

    const counter = await TicketCounter.findOneAndUpdate(
      { company: companyId },
      { $inc: { sequence: 1 } },
      { new: true, runValidators: true },
    ).lean();

    if (!counter) {
      throw fail(
        "Unable to allocate a ticket number. Please retry.",
        503,
        "TICKET_NUMBER_UNAVAILABLE",
      );
    }

    return counter.sequence;
  }
}

async function getTicketForCompany(companyId, ticketId) {
  const ticket = await Ticket.findOne({
    _id: ticketId,
    company: companyId,
  }).lean();

  if (!ticket) throw ticketNotFound();

  return ticket;
}

async function assertActiveMembership(companyId, userId, roles) {
  const membership = await Membership.findOne({
    company: companyId,
    user: userId,
    status: "ACTIVE",
  })
    .select("user company role status")
    .lean();

  if (!membership || (roles && !roles.includes(membership.role))) {
    throw fail(
      "The selected user is not an eligible active company member.",
      422,
      "INVALID_COMPANY_MEMBER",
    );
  }

  const user = await User.findOne({
    _id: userId,
    status: "ACTIVE",
  })
    .select("_id")
    .lean();

  if (!user) {
    throw fail("The selected user is not active.", 422, "USER_NOT_ACTIVE");
  }

  return membership;
}

export async function createTicket({ companyId, userId, role, input }) {
  await assertActiveCompany(companyId);

  if (!["OWNER", "ADMIN", "MANAGER", "CUSTOMER"].includes(role)) {
    throw fail(
      "Your role cannot create tickets.",
      403,
      "TICKET_CREATE_FORBIDDEN",
    );
  }

  // const customer = await Customer.findOne({
  //   _id: input.customerId,
  //   company: companyId,
  //   status: "ACTIVE",
  // })
  //   .select("_id")
  //   .lean();

  // if (!customer) {
  //   throw fail(
  //     "Active customer not found in this workspace.",
  //     404,
  //     "CUSTOMER_NOT_FOUND",
  //   );
  // }

  const customerFilter = {
    _id: input.customerId,
    company: companyId,
    status: "ACTIVE",
  };

  // Customer self-service must use the customer's own linked record.
  if (role === "CUSTOMER") {
    customerFilter.linkedUser = userId;
  }

  const customer = await Customer.findOne(customerFilter).select("_id").lean();

  if (!customer) {
    throw fail(
      "Active customer not found or not linked to your account.",
      404,
      "CUSTOMER_NOT_FOUND",
    );
  }

  const ticketNumber = await allocateTicketNumber(companyId);

  const ticket = await Ticket.create({
    company: companyId,
    ticketNumber,
    customer: customer._id,
    requester: userId,
    title: input.title,
    description: input.description,
    category: input.category ?? "GENERAL",
    priority: input.priority ?? "MEDIUM",
    status: "NEW",
  });

  return ticket.toObject();
}

export async function listTickets({
  companyId,
  userId,
  role,
  page,
  limit,
  search,
  status,
  priority,
  assignedTo,
}) {
  await assertActiveCompany(companyId);

  const filter = { company: companyId };

  if (status) filter.status = status;
  if (priority) filter.priority = priority;

  if (role === "CUSTOMER") {
    filter.requester = userId;
  } else if (role === "TECHNICIAN") {
    filter.assignedTo = userId;
  } else if (!isManagement(role)) {
    throw fail("Ticket access denied.", 403, "TICKET_ACCESS_FORBIDDEN");
  }

  if (assignedTo) {
    assertObjectId(assignedTo, "assignee ID");

    // Non-management roles must not be able to broaden their scope.
    if (isManagement(role)) filter.assignedTo = assignedTo;
    else if (assignedTo !== userId) {
      throw fail(
        "You cannot filter tickets for another user.",
        403,
        "TICKET_ACCESS_FORBIDDEN",
      );
    }
  }

  if (search) {
    const regex = new RegExp(escapeRegex(search), "i");

    const matchingCustomers = await Customer.find({
      company: companyId,
      $or: [{ name: regex }, { email: regex }, { organization: regex }],
    })
      .select("_id")
      .lean();

    filter.$or = [
      { title: regex },
      { description: regex },
      { category: regex },
      { ticketNumber: /^\d+$/.test(search) ? Number(search) : -1 },
      { customer: { $in: matchingCustomers.map((item) => item._id) } },
    ];
  }

  const skip = (page - 1) * limit;

  const [tickets, totalItems] = await Promise.all([
    Ticket.find(filter)
      .sort({ createdAt: -1, _id: -1 })
      .skip(skip)
      .limit(limit)
      .lean(),

    Ticket.countDocuments(filter),
  ]);

  return {
    tickets,
    pagination: {
      page,
      limit,
      totalItems,
      totalPages: Math.ceil(totalItems / limit),
      hasNextPage: page * limit < totalItems,
      hasPreviousPage: page > 1,
    },
  };
}

export async function getTicketById({ companyId, ticketId, membership }) {
  await assertActiveCompany(companyId);

  const ticket = await getTicketForCompany(companyId, ticketId);

  assertCanReadTicket(ticket, membership);

  return ticket;
}

export async function updateTicket({ companyId, ticketId, membership, input }) {
  await assertActiveCompany(companyId);

  if (!isManagement(membership.role)) {
    throw fail(
      "Only workspace management can edit ticket details.",
      403,
      "TICKET_UPDATE_FORBIDDEN",
    );
  }

  const ticket = await Ticket.findOneAndUpdate(
    {
      _id: ticketId,
      company: companyId,
      status: { $nin: ["CLOSED", "CANCELLED"] },
    },
    { $set: input },
    { new: true, runValidators: true },
  ).lean();

  if (!ticket) throw ticketNotFound();

  return ticket;
}

export async function assignTicket({
  companyId,
  ticketId,
  membership,
  assignedTo,
}) {
  await assertActiveCompany(companyId);

  if (!isManagement(membership.role)) {
    throw fail(
      "Only workspace management can assign technicians.",
      403,
      "TICKET_ASSIGN_FORBIDDEN",
    );
  }

  let assigneeId;

  if (assignedTo !== null) {
    assertObjectId(assignedTo, "assignee ID");

    await assertActiveMembership(companyId, assignedTo, ["TECHNICIAN"]);

    assigneeId = assignedTo;
  }

  const update =
    assignedTo === null
      ? { $unset: { assignedTo: 1 } }
      : { $set: { assignedTo: assigneeId } };

  const ticket = await Ticket.findOneAndUpdate(
    {
      _id: ticketId,
      company: companyId,
      status: { $nin: ["CLOSED", "CANCELLED"] },
    },
    update,
    { new: true, runValidators: true },
  ).lean();

  if (!ticket) throw ticketNotFound();

  return ticket;
}

const STATUS_TRANSITIONS = {
  OWNER: {
    NEW: ["TRIAGED", "CANCELLED"],
    TRIAGED: ["IN_PROGRESS", "CANCELLED"],
    IN_PROGRESS: ["ON_HOLD", "RESOLVED", "CANCELLED"],
    ON_HOLD: ["IN_PROGRESS", "CANCELLED"],
    RESOLVED: ["CLOSED", "IN_PROGRESS"],
    CLOSED: [],
    CANCELLED: [],
  },
  ADMIN: {
    NEW: ["TRIAGED", "CANCELLED"],
    TRIAGED: ["IN_PROGRESS", "CANCELLED"],
    IN_PROGRESS: ["ON_HOLD", "RESOLVED", "CANCELLED"],
    ON_HOLD: ["IN_PROGRESS", "CANCELLED"],
    RESOLVED: ["CLOSED", "IN_PROGRESS"],
    CLOSED: [],
    CANCELLED: [],
  },
  MANAGER: {
    NEW: ["TRIAGED", "CANCELLED"],
    TRIAGED: ["IN_PROGRESS", "CANCELLED"],
    IN_PROGRESS: ["ON_HOLD", "RESOLVED", "CANCELLED"],
    ON_HOLD: ["IN_PROGRESS", "CANCELLED"],
    RESOLVED: ["CLOSED", "IN_PROGRESS"],
    CLOSED: [],
    CANCELLED: [],
  },
  TECHNICIAN: {
    IN_PROGRESS: ["ON_HOLD", "RESOLVED"],
    ON_HOLD: ["IN_PROGRESS", "RESOLVED"],
  },
  CUSTOMER: {
    NEW: ["CANCELLED"],
  },
};

export async function updateTicketStatus({
  companyId,
  ticketId,
  membership,
  status,
  resolutionSummary,
}) {
  await assertActiveCompany(companyId);

  const current = await getTicketForCompany(companyId, ticketId);

  assertCanReadTicket(current, membership);

  const allowedNextStatuses =
    STATUS_TRANSITIONS[membership.role]?.[current.status] ?? [];

  if (!allowedNextStatuses.includes(status)) {
    throw fail(
      `Transition from ${current.status} to ${status} is not allowed for your role.`,
      409,
      "INVALID_TICKET_STATUS_TRANSITION",
    );
  }

  if (
    membership.role === "TECHNICIAN" &&
    current.assignedTo?.toString() !== membership.userId
  ) {
    throw ticketNotFound();
  }

  const update = { status };

  if (status === "RESOLVED") {
    if (!resolutionSummary?.trim()) {
      throw fail(
        "A resolution summary is required.",
        422,
        "RESOLUTION_SUMMARY_REQUIRED",
      );
    }

    update.resolutionSummary = resolutionSummary.trim();
    update.resolvedAt = new Date();
    update.closedAt = undefined;
  }

  if (status === "CLOSED") {
    update.closedAt = new Date();
  }

  if (status === "IN_PROGRESS" && current.status === "RESOLVED") {
    update.resolutionSummary = undefined;
    update.resolvedAt = undefined;
    update.closedAt = undefined;
  }

  const updated = await Ticket.findOneAndUpdate(
    {
      _id: ticketId,
      company: companyId,
      status: current.status,
    },
    { $set: update },
    { new: true, runValidators: true },
  ).lean();

  if (!updated) {
    throw fail(
      "Ticket changed during this request. Refresh and retry.",
      409,
      "TICKET_CONCURRENT_MODIFICATION",
    );
  }

  return updated;
}
