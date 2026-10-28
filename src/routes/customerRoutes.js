import express from "express";

import { requireAuth } from "../middleware/requireAuth.js";
import { requireCompanyMembership } from "../middleware/requireCompanyMembership.js";
import { requireCompanyPermission } from "../middleware/requireCompanyPermission.js";
import { validateRequest } from "../middleware/validateRequest.js";

import {
  createCustomerSchema,
  listCustomersSchema,
  customerIdSchema,
  updateCustomerSchema,
} from "../validators/customerValidator.js";

import {
  createCustomerController,
  listCustomersController,
  getCustomerController,
  updateCustomerController,
  archiveCustomerController,
  restoreCustomerController,
} from "../controllers/customerController.js";

const customerRouter = express.Router();

// All customer routes require an authenticated user
// and an authorized active company membership.
customerRouter.use(requireAuth, requireCompanyMembership);

customerRouter.post(
  "/",
  requireCompanyPermission("customers:write"),
  validateRequest(createCustomerSchema),
  createCustomerController,
);

customerRouter.get(
  "/",
  requireCompanyPermission("customers:read"),
  validateRequest(listCustomersSchema),
  listCustomersController,
);

customerRouter.get(
  "/:customerId",
  requireCompanyPermission("customers:read"),
  validateRequest(customerIdSchema),
  getCustomerController,
);

customerRouter.patch(
  "/:customerId",
  requireCompanyPermission("customers:write"),
  validateRequest(updateCustomerSchema),
  updateCustomerController,
);

customerRouter.patch(
  "/:customerId/archive",
  requireCompanyPermission("customers:write"),
  validateRequest(customerIdSchema),
  archiveCustomerController,
);

customerRouter.post(
  "/:customerId/restore",
  requireCompanyPermission("customers:write"),
  validateRequest(customerIdSchema),
  restoreCustomerController,
);

export default customerRouter;
