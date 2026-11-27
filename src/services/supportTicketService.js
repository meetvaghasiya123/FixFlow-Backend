import mongoose from "mongoose";

import SupportTicket from "../models/SupportTicket.js";
import User from "../models/User.js";
import AppError from "../utils/AppError.js";

const SUPPORT_STATUSES = [
  "OPEN",
  "IN_PROGRESS",
  "WAITING_FOR_USER",
  "RESOLVED",
  "CLOSED",
];

const ensureValidTicketId = (ticketId) => {
  if (!mongoose.isValidObjectId(ticketId)) {
    throw new AppError("Invalid support request ID.", {
      statusCode: 400,
      code: "INVALID_SUPPORT_TICKET_ID",
    });
  }
};

const getTicketOrThrow = async (ticketId) => {
  ensureValidTicketId(ticketId);

  const ticket = await SupportTicket.findById(ticketId);

  if (!ticket) {
    throw new AppError("Support request not found.", {
      statusCode: 404,
      code: "SUPPORT_TICKET_NOT_FOUND",
    });
  }

  return ticket;
};

const getActiveUserOrThrow = async (userId) => {
  const user = await User.findById(userId)
    .select("_id fullName email platformRole status")
    .lean();

  if (!user) {
    throw new AppError("User account was not found.", {
      statusCode: 404,
      code: "USER_NOT_FOUND",
    });
  }

  if (
    user.status === "SUSPENDED" ||
    user.status === "DISABLED" ||
    user.status === "DELETED"
  ) {
    throw new AppError("Your account is not active.", {
      statusCode: 403,
      code: "ACCOUNT_DISABLED",
    });
  }

  return user;
};

const escapeRegex = (value) => value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

const buildPagination = (page, limit, total) => ({
  page,
  limit,
  total,
  totalPages: Math.ceil(total / limit),
  hasNextPage: page * limit < total,
  hasPreviousPage: page > 1,
});

// FAQs
export const listSupportFaqs = async () => {
  return [
    {
      id: "account-access",
      category: "ACCOUNT",
      question: "How can I reset my password?",
      answer:
        "Use the Forgot Password option on the sign-in page. Follow the password-reset link sent to your registered email address.",
    },
    {
      id: "email-verification",
      category: "ACCOUNT",
      question: "How can I verify my email address?",
      answer:
        "Open the verification email sent during registration and follow its verification link. You can request another verification email if necessary.",
    },
    {
      id: "workspace-access",
      category: "WORKSPACE",
      question: "Why can't I access my workspace?",
      answer:
        "Check that you are signed in with the correct account and that you have an active membership in the selected workspace.",
    },
    {
      id: "subscription",
      category: "BILLING",
      question: "Where can I manage my subscription?",
      answer:
        "Workspace owners can manage subscription and billing information from the workspace billing section.",
    },
    {
      id: "technical",
      category: "TECHNICAL",
      question: "How can I report a technical problem?",
      answer:
        "Create a support request and select the Technical category. Describe the problem and include the steps needed to reproduce it.",
    },
  ];
};

// User support requests
export const createSupportTicket = async ({ userId, input }) => {
  await getActiveUserOrThrow(userId);

  const ticket = await SupportTicket.create({
    requester: userId,
    subject: input.subject,
    description: input.description,
    category: input.category,
    priority: input.priority,
    status: "OPEN",
    messages: [
      {
        sender: userId,
        senderRole: "REQUESTER",
        message: input.description,
      },
    ],
  });

  return SupportTicket.findById(ticket._id)
    .populate("requester", "fullName email")
    .lean();
};

export const listMySupportTickets = async ({ userId, query }) => {
  const { page, limit, status } = query;

  const filter = { requester: userId };

  if (status) {
    filter.status = status;
  }

  const skip = (page - 1) * limit;

  const [tickets, total] = await Promise.all([
    SupportTicket.find(filter)
      .select(
        "subject category priority status assignedTo createdAt updatedAt resolvedAt closedAt",
      )
      .populate("assignedTo", "fullName email")
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(limit)
      .lean(),

    SupportTicket.countDocuments(filter),
  ]);

  return {
    tickets,
    pagination: buildPagination(page, limit, total),
  };
};

export const getMySupportTicket = async ({ userId, ticketId }) => {
  const ticket = await getTicketOrThrow(ticketId);

  if (ticket.requester.toString() !== userId.toString()) {
    throw new AppError("You cannot access this support request.", {
      statusCode: 403,
      code: "SUPPORT_TICKET_ACCESS_DENIED",
    });
  }

  return SupportTicket.findById(ticketId)
    .populate("requester", "fullName email")
    .populate("assignedTo", "fullName email")
    .populate("messages.sender", "fullName email platformRole")
    .lean();
};

export const addUserSupportReply = async ({ userId, ticketId, message }) => {
  const ticket = await getTicketOrThrow(ticketId);

  if (ticket.requester.toString() !== userId.toString()) {
    throw new AppError("You cannot reply to this support request.", {
      statusCode: 403,
      code: "SUPPORT_TICKET_ACCESS_DENIED",
    });
  }

  if (["RESOLVED", "CLOSED"].includes(ticket.status)) {
    throw new AppError(
      "This support request is closed. Create a new request if you need further assistance.",
      {
        statusCode: 409,
        code: "SUPPORT_TICKET_CLOSED",
      },
    );
  }

  ticket.messages.push({
    sender: userId,
    senderRole: "REQUESTER",
    message,
  });

  // A user response means the support team can continue working on it.
  if (ticket.status === "WAITING_FOR_USER") {
    ticket.status = "IN_PROGRESS";
  }

  await ticket.save();

  return SupportTicket.findById(ticket._id)
    .populate("requester", "fullName email")
    .populate("assignedTo", "fullName email")
    .populate("messages.sender", "fullName email platformRole")
    .lean();
};

// Platform-admin support management
export const listAllSupportTickets = async (query) => {
  const {
    page,
    limit,
    search,
    status,
    category,
    priority,
    assignedTo,
    unassigned,
    sort,
  } = query;

  const filter = {};

  if (status) filter.status = status;
  if (category) filter.category = category;
  if (priority) filter.priority = priority;

  if (assignedTo) {
    filter.assignedTo = assignedTo;
  } else if (unassigned === "true") {
    filter.assignedTo = null;
  } else if (unassigned === "false") {
    filter.assignedTo = { $ne: null };
  }

  if (search) {
    const safeSearch = escapeRegex(search);

    const matchingUsers = await User.find({
      $or: [
        { fullName: { $regex: safeSearch, $options: "i" } },
        { email: { $regex: safeSearch, $options: "i" } },
      ],
    })
      .select("_id")
      .limit(100)
      .lean();

    filter.$or = [
      { subject: { $regex: safeSearch, $options: "i" } },
      { description: { $regex: safeSearch, $options: "i" } },
      { requester: { $in: matchingUsers.map((user) => user._id) } },
    ];
  }

  const sortOptions = {
    newest: { createdAt: -1 },
    oldest: { createdAt: 1 },
    priority: { priority: -1, createdAt: -1 },
  };

  const skip = (page - 1) * limit;

  const [tickets, total] = await Promise.all([
    SupportTicket.find(filter)
      .populate("requester", "fullName email")
      .populate("assignedTo", "fullName email")
      .select("-messages")
      .sort(sortOptions[sort])
      .skip(skip)
      .limit(limit)
      .lean(),

    SupportTicket.countDocuments(filter),
  ]);

  return {
    tickets,
    pagination: buildPagination(page, limit, total),
  };
};

export const getSupportTicketForAdmin = async (ticketId) => {
  const ticket = await getTicketOrThrow(ticketId);

  return SupportTicket.findById(ticket._id)
    .populate("requester", "fullName email")
    .populate("assignedTo", "fullName email")
    .populate("messages.sender", "fullName email platformRole")
    .lean();
};

export const addAdminSupportReply = async ({ adminId, ticketId, message }) => {
  const admin = await getActiveUserOrThrow(adminId);

  if (admin.platformRole !== "PLATFORM_ADMIN") {
    throw new AppError("Platform administrator access is required.", {
      statusCode: 403,
      code: "PLATFORM_ADMIN_REQUIRED",
    });
  }

  const ticket = await getTicketOrThrow(ticketId);

  if (["RESOLVED", "CLOSED"].includes(ticket.status)) {
    throw new AppError(
      "This support request is closed. Reopen it before replying.",
      {
        statusCode: 409,
        code: "SUPPORT_TICKET_CLOSED",
      },
    );
  }

  ticket.messages.push({
    sender: adminId,
    senderRole: "PLATFORM_ADMIN",
    message,
  });

  ticket.status = "WAITING_FOR_USER";

  await ticket.save();

  return getSupportTicketForAdmin(ticket._id);
};

export const updateSupportTicketStatus = async ({ ticketId, status }) => {
  if (!SUPPORT_STATUSES.includes(status)) {
    throw new AppError("Invalid support request status.", {
      statusCode: 400,
      code: "INVALID_SUPPORT_STATUS",
    });
  }

  const ticket = await getTicketOrThrow(ticketId);

  ticket.status = status;

  if (status === "RESOLVED") {
    ticket.resolvedAt = new Date();
    ticket.closedAt = null;
  } else if (status === "CLOSED") {
    ticket.closedAt = new Date();

    if (!ticket.resolvedAt) {
      ticket.resolvedAt = new Date();
    }
  } else {
    ticket.resolvedAt = null;
    ticket.closedAt = null;
  }

  await ticket.save();

  return getSupportTicketForAdmin(ticket._id);
};

export const updateSupportTicketPriority = async ({ ticketId, priority }) => {
  const ticket = await getTicketOrThrow(ticketId);

  ticket.priority = priority;
  await ticket.save();

  return getSupportTicketForAdmin(ticket._id);
};

export const assignSupportTicket = async ({ ticketId, assignedTo }) => {
  const ticket = await getTicketOrThrow(ticketId);

  if (assignedTo !== null) {
    const admin = await User.findById(assignedTo)
      .select("_id platformRole status")
      .lean();

    if (
      !admin ||
      admin.platformRole !== "PLATFORM_ADMIN" ||
      ["SUSPENDED", "DISABLED", "DELETED"].includes(admin.status)
    ) {
      throw new AppError(
        "The selected user is not an active platform administrator.",
        {
          statusCode: 400,
          code: "INVALID_SUPPORT_ASSIGNEE",
        },
      );
    }
  }

  ticket.assignedTo = assignedTo;
  await ticket.save();

  return getSupportTicketForAdmin(ticket._id);
};

export const getSupportOverview = async () => {
  const [
    total,
    open,
    inProgress,
    waitingForUser,
    resolved,
    closed,
    unassigned,
  ] = await Promise.all([
    SupportTicket.countDocuments(),
    SupportTicket.countDocuments({ status: "OPEN" }),
    SupportTicket.countDocuments({ status: "IN_PROGRESS" }),
    SupportTicket.countDocuments({ status: "WAITING_FOR_USER" }),
    SupportTicket.countDocuments({ status: "RESOLVED" }),
    SupportTicket.countDocuments({ status: "CLOSED" }),
    SupportTicket.countDocuments({ assignedTo: null }),
  ]);

  return {
    total,
    open,
    inProgress,
    waitingForUser,
    resolved,
    closed,
    unassigned,
  };
};
