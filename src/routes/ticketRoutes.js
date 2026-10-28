import express from "express";

import { requireAuth } from "../middleware/requireAuth.js";
import { requireCompanyMembership } from "../middleware/requireCompanyMembership.js";
import { requireCompanyPermission } from "../middleware/requireCompanyPermission.js";
import { validateRequest } from "../middleware/validateRequest.js";

import {
  createTicketSchema,
  listTicketsSchema,
  ticketIdSchema,
  updateTicketSchema,
  assignTicketSchema,
  updateTicketStatusSchema,
} from "../validators/ticketValidator.js";

import {
  createTicketController,
  listTicketsController,
  getTicketController,
  updateTicketController,
  assignTicketController,
  updateTicketStatusController,
} from "../controllers/ticketController.js";

const ticketRouter = express.Router();

// Every ticket route requires authentication and an active company membership.
ticketRouter.use(requireAuth, requireCompanyMembership);

// Create a ticket.
ticketRouter.post(
  "/",
  requireCompanyPermission("tickets:write"),
  validateRequest(createTicketSchema),
  createTicketController,
);

// List tickets visible to the current membership.
ticketRouter.get(
  "/",
  requireCompanyPermission("tickets:read"),
  validateRequest(listTicketsSchema),
  listTicketsController,
);

// Retrieve a single ticket.
ticketRouter.get(
  "/:ticketId",
  requireCompanyPermission("tickets:read"),
  validateRequest(ticketIdSchema),
  getTicketController,
);

// Update ticket details.
ticketRouter.patch(
  "/:ticketId",
  requireCompanyPermission("tickets:write"),
  validateRequest(updateTicketSchema),
  updateTicketController,
);

// Assign or unassign a technician.
ticketRouter.patch(
  "/:ticketId/assignment",
  requireCompanyPermission("tickets:write"),
  validateRequest(assignTicketSchema),
  assignTicketController,
);

// Change ticket status.
ticketRouter.patch(
  "/:ticketId/status",
  requireCompanyPermission("tickets:write"),
  validateRequest(updateTicketStatusSchema),
  updateTicketStatusController,
);

export default ticketRouter;
