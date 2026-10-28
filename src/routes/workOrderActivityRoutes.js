import express from "express";

import { requireAuth } from "../middleware/requireAuth.js";
import { requireCompanyMembership } from "../middleware/requireCompanyMembership.js";
import { requireCompanyPermission } from "../middleware/requireCompanyPermission.js";
import { validateRequest } from "../middleware/validateRequest.js";
import { uploadWorkOrderAttachment } from "../middleware/workOrderAttachmentUpload.js";

import {
  workOrderActivityIdSchema,
  listWorkOrderActivitiesSchema,
  createWorkOrderActivitySchema,
  workOrderAttachmentParamsSchema,
  workOrderAttachmentIdSchema,
} from "../validators/workOrderActivityValidator.js";

import {
  listWorkOrderActivitiesController,
  createWorkOrderActivityController,
  listWorkOrderAttachmentsController,
  uploadWorkOrderAttachmentController,
  downloadWorkOrderAttachmentController,
  deleteWorkOrderAttachmentController,
} from "../controllers/workOrderActivityController.js";

const workOrderActivityRouter = express.Router();

workOrderActivityRouter.use(requireAuth, requireCompanyMembership);

// Activity timeline.
workOrderActivityRouter.get(
  "/:workOrderId/activities",
  requireCompanyPermission("work-orders:read"),
  validateRequest(listWorkOrderActivitiesSchema),
  listWorkOrderActivitiesController,
);

// Add a comment or work log.
// Service-level checks restrict customers to public comments.
workOrderActivityRouter.post(
  "/:workOrderId/activities",
  requireCompanyPermission("work-orders:read"),
  validateRequest(createWorkOrderActivitySchema),
  createWorkOrderActivityController,
);

// List attachments.
workOrderActivityRouter.get(
  "/:workOrderId/attachments",
  requireCompanyPermission("work-orders:read"),
  validateRequest(workOrderAttachmentParamsSchema),
  listWorkOrderAttachmentsController,
);

// Upload a private attachment using multipart/form-data, field "file".
workOrderActivityRouter.post(
  "/:workOrderId/attachments",
  requireCompanyPermission("work-orders:write"),
  validateRequest(workOrderAttachmentParamsSchema),
  uploadWorkOrderAttachment,
  uploadWorkOrderAttachmentController,
);

// Download a private attachment.
workOrderActivityRouter.get(
  "/:workOrderId/attachments/:attachmentId/download",
  requireCompanyPermission("work-orders:read"),
  validateRequest(workOrderAttachmentIdSchema),
  downloadWorkOrderAttachmentController,
);

// Delete an attachment.
workOrderActivityRouter.delete(
  "/:workOrderId/attachments/:attachmentId",
  requireCompanyPermission("work-orders:write"),
  validateRequest(workOrderAttachmentIdSchema),
  deleteWorkOrderAttachmentController,
);

export default workOrderActivityRouter;
