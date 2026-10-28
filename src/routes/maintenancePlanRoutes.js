import express from "express";

import { requireAuth } from "../middleware/requireAuth.js";
import { requireCompanyMembership } from "../middleware/requireCompanyMembership.js";
import { requireCompanyPermission } from "../middleware/requireCompanyPermission.js";
import { requireCompanyRole } from "../middleware/requireCompanyRole.js";
import { validateRequest } from "../middleware/validateRequest.js";

import {
  createMaintenancePlanSchema,
  listMaintenancePlansSchema,
  maintenancePlanIdSchema,
  updateMaintenancePlanSchema,
  maintenancePlanStatusSchema,
} from "../validators/maintenancePlanValidator.js";

import {
  createMaintenancePlanController,
  listMaintenancePlansController,
  getMaintenancePlanController,
  updateMaintenancePlanController,
  updateMaintenancePlanStatusController,
} from "../controllers/maintenancePlanController.js";

const maintenancePlanRouter = express.Router();

maintenancePlanRouter.use(requireAuth, requireCompanyMembership);

maintenancePlanRouter.get(
  "/",
  requireCompanyPermission("work-orders:read"),
  validateRequest(listMaintenancePlansSchema),
  listMaintenancePlansController,
);

maintenancePlanRouter.post(
  "/",
  requireCompanyRole("OWNER", "ADMIN", "MANAGER"),
  validateRequest(createMaintenancePlanSchema),
  createMaintenancePlanController,
);

maintenancePlanRouter.get(
  "/:planId",
  requireCompanyPermission("work-orders:read"),
  validateRequest(maintenancePlanIdSchema),
  getMaintenancePlanController,
);

maintenancePlanRouter.patch(
  "/:planId",
  requireCompanyRole("OWNER", "ADMIN", "MANAGER"),
  validateRequest(updateMaintenancePlanSchema),
  updateMaintenancePlanController,
);

maintenancePlanRouter.patch(
  "/:planId/status",
  requireCompanyRole("OWNER", "ADMIN", "MANAGER"),
  validateRequest(maintenancePlanStatusSchema),
  updateMaintenancePlanStatusController,
);

export default maintenancePlanRouter;
