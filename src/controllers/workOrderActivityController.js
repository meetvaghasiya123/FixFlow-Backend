import {
  listWorkOrderActivities,
  createWorkOrderActivity,
  listWorkOrderAttachments,
  uploadWorkOrderAttachmentService,
  downloadWorkOrderAttachment,
  deleteWorkOrderAttachment,
} from "../services/workOrderActivityService.js";

import { sendSuccess } from "../utils/apiResponse.js";

export async function listWorkOrderActivitiesController(req, res, next) {
  try {
    const result = await listWorkOrderActivities({
      companyId: req.companyId,
      workOrderId: req.validated.params.workOrderId,
      userId: req.membership.userId,
      membership: req.membership,
      ...req.validated.query,
    });

    return sendSuccess(res, {
      message: "Work order activity retrieved successfully.",
      data: { activities: result.activities },
      meta: { pagination: result.pagination },
    });
  } catch (error) {
    return next(error);
  }
}

export async function createWorkOrderActivityController(req, res, next) {
  try {
    const activity = await createWorkOrderActivity({
      companyId: req.companyId,
      workOrderId: req.validated.params.workOrderId,
      userId: req.membership.userId,
      membership: req.membership,
      input: req.validated.body,
    });

    return sendSuccess(res, {
      statusCode: 201,
      message: "Work order activity created successfully.",
      data: { activity },
    });
  } catch (error) {
    return next(error);
  }
}

export async function listWorkOrderAttachmentsController(req, res, next) {
  try {
    const attachments = await listWorkOrderAttachments({
      companyId: req.companyId,
      workOrderId: req.validated.params.workOrderId,
      userId: req.membership.userId,
      membership: req.membership,
    });

    return sendSuccess(res, {
      message: "Work order attachments retrieved successfully.",
      data: { attachments },
    });
  } catch (error) {
    return next(error);
  }
}

export async function uploadWorkOrderAttachmentController(req, res, next) {
  try {
    const attachment = await uploadWorkOrderAttachmentService({
      companyId: req.companyId,
      workOrderId: req.validated.params.workOrderId,
      userId: req.membership.userId,
      membership: req.membership,
      file: req.file,
    });

    return sendSuccess(res, {
      statusCode: 201,
      message: "Work order attachment uploaded successfully.",
      data: { attachment },
    });
  } catch (error) {
    return next(error);
  }
}

export async function downloadWorkOrderAttachmentController(req, res, next) {
  try {
    const { attachment, buffer } = await downloadWorkOrderAttachment({
      companyId: req.companyId,
      workOrderId: req.validated.params.workOrderId,
      attachmentId: req.validated.params.attachmentId,
      userId: req.membership.userId,
      membership: req.membership,
    });

    const fallbackName =
      attachment.originalName.replace(/[^a-zA-Z0-9._-]/g, "_") || "attachment";

    res.setHeader("Content-Type", attachment.mimeType);
    res.setHeader("Content-Length", buffer.length);
    res.setHeader(
      "Content-Disposition",
      `attachment; filename="${fallbackName}"; filename*=UTF-8''${encodeURIComponent(attachment.originalName)}`,
    );
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("Cache-Control", "private, no-store");

    return res.status(200).send(buffer);
  } catch (error) {
    return next(error);
  }
}

export async function deleteWorkOrderAttachmentController(req, res, next) {
  try {
    const result = await deleteWorkOrderAttachment({
      companyId: req.companyId,
      workOrderId: req.validated.params.workOrderId,
      attachmentId: req.validated.params.attachmentId,
      userId: req.membership.userId,
      membership: req.membership,
    });

    return sendSuccess(res, {
      message: "Work order attachment deleted successfully.",
      data: result,
    });
  } catch (error) {
    return next(error);
  }
}

// import {
//   listWorkOrderActivities,
//   createWorkOrderActivity,
//   listWorkOrderAttachments,
//   uploadWorkOrderAttachmentService,
//   downloadWorkOrderAttachment,
//   deleteWorkOrderAttachment,
// } from "../services/workOrderActivityService.js";

// import { sendSuccess } from "../utils/apiResponse.js";

// export async function listWorkOrderActivitiesController(req, res, next) {
//   try {
//     const result = await listWorkOrderActivities({
//       companyId: req.companyId,
//       workOrderId: req.validated.params.workOrderId,
//       userId: req.session.userId,
//       membership: req.membership,
//       ...req.validated.query,
//     });

//     return sendSuccess(res, {
//       message: "Work order activity retrieved successfully.",
//       data: { activities: result.activities },
//       meta: { pagination: result.pagination },
//     });
//   } catch (error) {
//     return next(error);
//   }
// }

// export async function createWorkOrderActivityController(req, res, next) {
//   try {
//     const activity = await createWorkOrderActivity({
//       companyId: req.companyId,
//       workOrderId: req.validated.params.workOrderId,
//       userId: req.session.userId,
//       membership: req.membership,
//       input: req.validated.body,
//     });

//     return sendSuccess(res, {
//       statusCode: 201,
//       message: "Work order activity created successfully.",
//       data: { activity },
//     });
//   } catch (error) {
//     return next(error);
//   }
// }

// export async function listWorkOrderAttachmentsController(req, res, next) {
//   try {
//     const attachments = await listWorkOrderAttachments({
//       companyId: req.companyId,
//       workOrderId: req.validated.params.workOrderId,
//       userId: req.session.userId,
//       membership: req.membership,
//     });

//     return sendSuccess(res, {
//       message: "Work order attachments retrieved successfully.",
//       data: { attachments },
//     });
//   } catch (error) {
//     return next(error);
//   }
// }

// export async function uploadWorkOrderAttachmentController(req, res, next) {
//   try {
//     const attachment = await uploadWorkOrderAttachmentService({
//       companyId: req.companyId,
//       workOrderId: req.validated.params.workOrderId,
//       userId: req.session.userId,
//       membership: req.membership,
//       file: req.file,
//     });

//     return sendSuccess(res, {
//       statusCode: 201,
//       message: "Work order attachment uploaded successfully.",
//       data: { attachment },
//     });
//   } catch (error) {
//     return next(error);
//   }
// }

// export async function downloadWorkOrderAttachmentController(req, res, next) {
//   try {
//     const { attachment, buffer } = await downloadWorkOrderAttachment({
//       companyId: req.companyId,
//       workOrderId: req.validated.params.workOrderId,
//       attachmentId: req.validated.params.attachmentId,
//       userId: req.session.userId,
//       membership: req.membership,
//     });

//     const fallbackName =
//       attachment.originalName.replace(/[^a-zA-Z0-9._-]/g, "_") || "attachment";

//     res.setHeader("Content-Type", attachment.mimeType);
//     res.setHeader("Content-Length", buffer.length);
//     res.setHeader(
//       "Content-Disposition",
//       `attachment; filename="${fallbackName}"; filename*=UTF-8''${encodeURIComponent(attachment.originalName)}`,
//     );
//     res.setHeader("X-Content-Type-Options", "nosniff");
//     res.setHeader("Cache-Control", "private, no-store");

//     return res.status(200).send(buffer);
//   } catch (error) {
//     return next(error);
//   }
// }

// export async function deleteWorkOrderAttachmentController(req, res, next) {
//   try {
//     const result = await deleteWorkOrderAttachment({
//       companyId: req.companyId,
//       workOrderId: req.validated.params.workOrderId,
//       attachmentId: req.validated.params.attachmentId,
//       userId: req.session.userId,
//       membership: req.membership,
//     });

//     return sendSuccess(res, {
//       message: "Work order attachment deleted successfully.",
//       data: result,
//     });
//   } catch (error) {
//     return next(error);
//   }
// }
