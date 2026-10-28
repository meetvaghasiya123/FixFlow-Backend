import express from "express";

import { requireAuth } from "../middleware/requireAuth.js";
import { requireCompanyMembership } from "../middleware/requireCompanyMembership.js";
import { requireCompanyPermission } from "../middleware/requireCompanyPermission.js";
import { validateRequest } from "../middleware/validateRequest.js";

import {
  createWorkOrderSchema,
  listWorkOrdersSchema,
  workOrderIdSchema,
  updateWorkOrderSchema,
  assignWorkOrderSchema,
  updateWorkOrderStatusSchema,
} from "../validators/workOrderValidator.js";

import {
  createWorkOrderController,
  listWorkOrdersController,
  getWorkOrderController,
  updateWorkOrderController,
  assignWorkOrderController,
  updateWorkOrderStatusController,
} from "../controllers/workOrderController.js";

const workOrderRouter = express.Router();

// Require an authenticated user with active company membership.
workOrderRouter.use(requireAuth, requireCompanyMembership);

// Create a work order.
workOrderRouter.post(
  "/",
  requireCompanyPermission("work-orders:write"),
  validateRequest(createWorkOrderSchema),
  createWorkOrderController,
);

// List work orders.
workOrderRouter.get(
  "/",
  requireCompanyPermission("work-orders:read"),
  validateRequest(listWorkOrdersSchema),
  listWorkOrdersController,
);

// Retrieve a specific work order.
workOrderRouter.get(
  "/:workOrderId",
  requireCompanyPermission("work-orders:read"),
  validateRequest(workOrderIdSchema),
  getWorkOrderController,
);

// Update work-order details and schedule.
workOrderRouter.patch(
  "/:workOrderId",
  requireCompanyPermission("work-orders:write"),
  validateRequest(updateWorkOrderSchema),
  updateWorkOrderController,
);

// Assign or unassign a technician.
workOrderRouter.patch(
  "/:workOrderId/assignment",
  requireCompanyPermission("work-orders:write"),
  validateRequest(assignWorkOrderSchema),
  assignWorkOrderController,
);

// Update work-order progress.
workOrderRouter.patch(
  "/:workOrderId/status",
  requireCompanyPermission("work-orders:write"),
  validateRequest(updateWorkOrderStatusSchema),
  updateWorkOrderStatusController,
);

export default workOrderRouter;
