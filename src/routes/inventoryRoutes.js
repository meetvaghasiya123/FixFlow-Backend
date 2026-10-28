import express from "express";

import { requireAuth } from "../middleware/requireAuth.js";
import { requireCompanyMembership } from "../middleware/requireCompanyMembership.js";
import { requireCompanyRole } from "../middleware/requireCompanyRole.js";
import { validateRequest } from "../middleware/validateRequest.js";
import AppError from "../utils/AppError.js";

import {
  archiveInventoryItemSchema,
  createInventoryItemSchema,
  inventoryItemParamsSchema,
  inventoryListQuerySchema,
  inventoryMovementListQuerySchema,
  inventoryMovementSchema,
  updateInventoryItemSchema,
  workOrderPartsParamsSchema,
} from "../validators/inventoryValidator.js";

import {
  archiveInventoryItemController,
  createInventoryItemController,
  createInventoryMovementController,
  getInventoryItemController,
  listInventoryItemsController,
  listInventoryMovementsController,
  listWorkOrderPartsController,
  updateInventoryItemController,
} from "../controllers/inventoryController.js";

const inventoryRouter = express.Router();

const managementRoles = ["OWNER", "ADMIN", "MANAGER"];
const inventoryReadRoles = ["OWNER", "ADMIN", "MANAGER", "TECHNICIAN"];

const validate = (schemas) => validateRequest(schemas);

inventoryRouter.use(requireAuth, requireCompanyMembership);

// List items. Supports search, category, low-stock filtering, and pagination.
inventoryRouter.get(
  "/items",
  requireCompanyRole(...inventoryReadRoles),
  validate({ query: inventoryListQuerySchema }),
  listInventoryItemsController,
);

// Create an item, including optional opening stock.
inventoryRouter.post(
  "/items",
  requireCompanyRole(...managementRoles),
  validate({ body: createInventoryItemSchema }),
  createInventoryItemController,
);

// Work order part history.
inventoryRouter.get(
  "/work-orders/:workOrderId/parts",
  requireCompanyRole(...inventoryReadRoles),
  validate({
    params: workOrderPartsParamsSchema,
    query: inventoryMovementListQuerySchema,
  }),
  listWorkOrderPartsController,
);

// View a single item.
inventoryRouter.get(
  "/items/:itemId",
  requireCompanyRole(...inventoryReadRoles),
  validate({ params: inventoryItemParamsSchema }),
  getInventoryItemController,
);

// Update descriptive and purchasing details, not stock quantity.
inventoryRouter.patch(
  "/items/:itemId",
  requireCompanyRole(...managementRoles),
  validate({
    params: inventoryItemParamsSchema,
    body: updateInventoryItemSchema,
  }),
  updateInventoryItemController,
);

// Archive an item only after its stock has reached zero.
inventoryRouter.patch(
  "/items/:itemId/archive",
  requireCompanyRole(...managementRoles),
  validate({
    params: inventoryItemParamsSchema,
    body: archiveInventoryItemSchema,
  }),
  archiveInventoryItemController,
);

// Record a receipt, issue, return, or adjustment.
inventoryRouter.post(
  "/items/:itemId/movements",
  requireCompanyRole(...inventoryReadRoles),
  validate({
    params: inventoryItemParamsSchema,
    body: inventoryMovementSchema,
  }),
  (req, res, next) => {
    const { type } = req.validated.body;

    if (
      ["RECEIPT", "ADJUSTMENT_IN", "ADJUSTMENT_OUT"].includes(type) &&
      !managementRoles.includes(req.membership?.role)
    ) {
      return next(
        new AppError("Your company role cannot perform this stock operation.", {
          statusCode: 403,
          code: "INVENTORY_MOVEMENT_FORBIDDEN",
        }),
      );
    }

    return createInventoryMovementController(req, res, next);
  },
);

// View the history for an item.
inventoryRouter.get(
  "/items/:itemId/movements",
  requireCompanyRole(...inventoryReadRoles),
  validate({
    params: inventoryItemParamsSchema,
    query: inventoryMovementListQuerySchema,
  }),
  listInventoryMovementsController,
);

export default inventoryRouter;
