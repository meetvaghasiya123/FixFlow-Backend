import Company from "../models/Company.js";
import Ticket from "../models/Ticket.js";
import WorkOrder from "../models/WorkOrder.js";
import WorkOrderActivity from "../models/WorkOrderActivity.js";
import WorkOrderAttachment from "../models/WorkOrderAttachment.js";
import AppError from "../utils/AppError.js";

import {
  savePrivateFile,
  readPrivateFile,
  deletePrivateFile,
  sanitizeOriginalFilename,
} from "../utils/privateFileStorage.js";

const fail = (message, statusCode, code) => {
  throw new AppError(message, { statusCode, code });
};

const MANAGEMENT_ROLES = new Set(["OWNER", "ADMIN", "MANAGER"]);

const assertActiveCompany = async (companyId) => {
  const company = await Company.findOne({
    _id: companyId,
    status: "ACTIVE",
  })
    .select("_id")
    .lean();

  if (!company) {
    fail("Active company not found.", 404, "COMPANY_NOT_FOUND");
  }
};

const getWorkOrder = async (companyId, workOrderId) => {
  const workOrder = await WorkOrder.findOne({
    _id: workOrderId,
    company: companyId,
  }).lean();

  if (!workOrder) {
    fail("Work order not found.", 404, "WORK_ORDER_NOT_FOUND");
  }

  return workOrder;
};

const isAssignedTechnician = (workOrder, userId) =>
  workOrder.assignedTo && String(workOrder.assignedTo) === String(userId);

const isCustomerRequester = async (workOrder, companyId, userId) => {
  if (!workOrder.ticket) {
    return false;
  }

  const ticket = await Ticket.findOne({
    _id: workOrder.ticket,
    company: companyId,
    requester: userId,
  })
    .select("_id")
    .lean();

  return Boolean(ticket);
};

async function getAuthorizedWorkOrder({
  companyId,
  workOrderId,
  userId,
  membership,
}) {
  await assertActiveCompany(companyId);

  const workOrder = await getWorkOrder(companyId, workOrderId);
  const role = membership?.role;

  if (MANAGEMENT_ROLES.has(role)) {
    return workOrder;
  }

  if (role === "TECHNICIAN" && isAssignedTechnician(workOrder, userId)) {
    return workOrder;
  }

  if (
    role === "CUSTOMER" &&
    (await isCustomerRequester(workOrder, companyId, userId))
  ) {
    return workOrder;
  }

  fail(
    "You do not have access to this work order.",
    403,
    "WORK_ORDER_ACCESS_DENIED",
  );
}

function assertCanManageWorkOrder(workOrder, userId, membership) {
  const role = membership?.role;

  if (MANAGEMENT_ROLES.has(role)) {
    return;
  }

  if (role === "TECHNICIAN" && isAssignedTechnician(workOrder, userId)) {
    return;
  }

  fail(
    "You cannot modify activity for this work order.",
    403,
    "WORK_ORDER_ACTIVITY_FORBIDDEN",
  );
}

// List activity visible to this member.
export async function listWorkOrderActivities({
  companyId,
  workOrderId,
  userId,
  membership,
  page = 1,
  limit = 20,
}) {
  await getAuthorizedWorkOrder({
    companyId,
    workOrderId,
    userId,
    membership,
  });

  const filter = {
    company: companyId,
    workOrder: workOrderId,
  };

  if (membership.role === "CUSTOMER") {
    filter.visibility = "PUBLIC";
  }

  const skip = (page - 1) * limit;

  const [activities, total] = await Promise.all([
    WorkOrderActivity.find(filter)
      .populate({ path: "actor", select: "fullName" })
      .sort({ createdAt: -1, _id: -1 })
      .skip(skip)
      .limit(limit)
      .lean(),

    WorkOrderActivity.countDocuments(filter),
  ]);

  return {
    activities,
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

// Create a user comment or repair work log.
export async function createWorkOrderActivity({
  companyId,
  workOrderId,
  userId,
  membership,
  input,
}) {
  const workOrder = await getAuthorizedWorkOrder({
    companyId,
    workOrderId,
    userId,
    membership,
  });

  const role = membership.role;

  if (role === "CUSTOMER") {
    if (input.type !== "COMMENT") {
      fail(
        "Customers can only add comments.",
        403,
        "CUSTOMER_ACTIVITY_RESTRICTED",
      );
    }
  } else {
    assertCanManageWorkOrder(workOrder, userId, membership);
  }

  if (input.type === "WORK_LOG") {
    if (!["IN_PROGRESS", "ON_HOLD"].includes(workOrder.status)) {
      fail(
        "Work logs can only be added while the work order is in progress or on hold.",
        409,
        "WORK_LOG_STATUS_INVALID",
      );
    }
  }

  const visibility =
    role === "CUSTOMER" ? "PUBLIC" : (input.visibility ?? "INTERNAL");

  const activity = await WorkOrderActivity.create({
    company: companyId,
    workOrder: workOrderId,
    actor: userId,
    type: input.type,
    content: input.content,
    visibility,
    ...(input.type === "WORK_LOG" && input.laborMinutes !== undefined
      ? { laborMinutes: input.laborMinutes }
      : {}),
  });

  return activity;
}

// List active attachments. Customer access is intentionally excluded:
// this module currently stores internal repair attachments only.
export async function listWorkOrderAttachments({
  companyId,
  workOrderId,
  userId,
  membership,
}) {
  const workOrder = await getAuthorizedWorkOrder({
    companyId,
    workOrderId,
    userId,
    membership,
  });

  assertCanManageWorkOrder(workOrder, userId, membership);

  return WorkOrderAttachment.find({
    company: companyId,
    workOrder: workOrderId,
    deletedAt: { $exists: false },
  })
    .populate({ path: "uploadedBy", select: "fullName" })
    .sort({ createdAt: -1, _id: -1 })
    .lean();
}

// Upload and register a private attachment.
export async function uploadWorkOrderAttachmentService({
  companyId,
  workOrderId,
  userId,
  membership,
  file,
}) {
  if (!file) {
    fail(
      "Choose a file to upload using the 'file' field.",
      400,
      "ATTACHMENT_REQUIRED",
    );
  }

  const workOrder = await getAuthorizedWorkOrder({
    companyId,
    workOrderId,
    userId,
    membership,
  });

  assertCanManageWorkOrder(workOrder, userId, membership);

  if (workOrder.status === "CANCELLED") {
    fail(
      "Attachments cannot be added to a cancelled work order.",
      409,
      "WORK_ORDER_CANCELLED",
    );
  }

  const storedFile = await savePrivateFile(file);
  let attachment;

  try {
    attachment = await WorkOrderAttachment.create({
      company: companyId,
      workOrder: workOrderId,
      uploadedBy: userId,
      storageKey: storedFile.storageKey,
      originalName: sanitizeOriginalFilename(file.originalname),
      mimeType: storedFile.mimeType,
      sizeBytes: storedFile.sizeBytes,
    });

    await WorkOrderActivity.create({
      company: companyId,
      workOrder: workOrderId,
      actor: userId,
      type: "ATTACHMENT_UPLOADED",
      content: `Attachment uploaded: ${attachment.originalName}`,
      visibility: "INTERNAL",
      attachment: attachment._id,
    });

    return attachment;
  } catch (error) {
    if (attachment) {
      await WorkOrderAttachment.deleteOne({ _id: attachment._id }).catch(
        () => {},
      );
    }

    await deletePrivateFile(storedFile.storageKey).catch(() => {});
    throw error;
  }
}

// Read a private attachment only after checking work-order access.
export async function downloadWorkOrderAttachment({
  companyId,
  workOrderId,
  attachmentId,
  userId,
  membership,
}) {
  const workOrder = await getAuthorizedWorkOrder({
    companyId,
    workOrderId,
    userId,
    membership,
  });

  assertCanManageWorkOrder(workOrder, userId, membership);

  const attachment = await WorkOrderAttachment.findOne({
    _id: attachmentId,
    company: companyId,
    workOrder: workOrderId,
    deletedAt: { $exists: false },
  }).select("+storageKey");

  if (!attachment) {
    fail("Attachment not found.", 404, "ATTACHMENT_NOT_FOUND");
  }

  try {
    const buffer = await readPrivateFile(attachment.storageKey);
    return { attachment, buffer };
  } catch (error) {
    if (error.code === "ENOENT") {
      fail(
        "The stored attachment file is missing.",
        410,
        "ATTACHMENT_FILE_MISSING",
      );
    }

    throw error;
  }
}

// Soft-delete metadata and remove the private file.
export async function deleteWorkOrderAttachment({
  companyId,
  workOrderId,
  attachmentId,
  userId,
  membership,
}) {
  const workOrder = await getAuthorizedWorkOrder({
    companyId,
    workOrderId,
    userId,
    membership,
  });

  assertCanManageWorkOrder(workOrder, userId, membership);

  const attachment = await WorkOrderAttachment.findOne({
    _id: attachmentId,
    company: companyId,
    workOrder: workOrderId,
    deletedAt: { $exists: false },
  }).select("+storageKey");

  if (!attachment) {
    fail("Attachment not found.", 404, "ATTACHMENT_NOT_FOUND");
  }

  if (
    !MANAGEMENT_ROLES.has(membership.role) &&
    String(attachment.uploadedBy) !== String(userId)
  ) {
    fail(
      "You can delete only attachments you uploaded.",
      403,
      "ATTACHMENT_DELETE_FORBIDDEN",
    );
  }

  attachment.deletedAt = new Date();
  attachment.deletedBy = userId;
  await attachment.save();

  await deletePrivateFile(attachment.storageKey);

  await WorkOrderActivity.create({
    company: companyId,
    workOrder: workOrderId,
    actor: userId,
    type: "ATTACHMENT_DELETED",
    content: `Attachment deleted: ${attachment.originalName}`,
    visibility: "INTERNAL",
  });

  return { attachmentId: attachment._id };
}

// Internal helper for the Work Order service to record trusted system events.
// Never expose this function through a public request body.
export async function recordWorkOrderSystemActivity({
  companyId,
  workOrderId,
  actorId,
  type,
  content,
  fromValue,
  toValue,
}) {
  const allowedTypes = new Set([
    "WORK_ORDER_CREATED",
    "STATUS_CHANGED",
    "ASSIGNMENT_CHANGED",
  ]);

  if (!allowedTypes.has(type)) {
    fail("Invalid system activity type.", 400, "INVALID_ACTIVITY_TYPE");
  }

  await getWorkOrder(companyId, workOrderId);

  return WorkOrderActivity.create({
    company: companyId,
    workOrder: workOrderId,
    actor: actorId,
    type,
    content,
    visibility: "INTERNAL",
    ...(fromValue !== undefined ? { fromValue: String(fromValue) } : {}),
    ...(toValue !== undefined ? { toValue: String(toValue) } : {}),
  });
}
