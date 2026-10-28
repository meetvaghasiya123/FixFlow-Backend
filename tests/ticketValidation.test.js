import { describe, expect, it } from "vitest";

import {
  createTicketSchema,
  listTicketsSchema,
  ticketIdSchema,
  updateTicketSchema,
  assignTicketSchema,
  updateTicketStatusSchema,
} from "../src/validators/ticketValidator.js";

const VALID_CUSTOMER_ID = "507f1f77bcf86cd799439011";
const VALID_TICKET_ID = "507f191e810c19729de860ea";
const VALID_TECHNICIAN_ID = "507f191e810c19729de860eb";

describe("Ticket request validation", () => {
  describe("Create ticket", () => {
    const validBody = {
      customerId: VALID_CUSTOMER_ID,
      title: "Air conditioner failure",
      description: "The office air conditioner stopped working.",
    };

    it("accepts a valid ticket creation request", () => {
      const result = createTicketSchema.body.safeParse(validBody);

      expect(result.success).toBe(true);
    });

    it("rejects an invalid customer ID", () => {
      const result = createTicketSchema.body.safeParse({
        ...validBody,
        customerId: "invalid-id",
      });

      expect(result.success).toBe(false);
    });

    it("rejects a title that is too short", () => {
      const result = createTicketSchema.body.safeParse({
        ...validBody,
        title: "Fail",
      });

      expect(result.success).toBe(false);
    });

    it("rejects unexpected fields such as requester", () => {
      const result = createTicketSchema.body.safeParse({
        ...validBody,
        requester: VALID_TECHNICIAN_ID,
      });

      expect(result.success).toBe(false);
    });
  });

  describe("List tickets", () => {
    it("applies pagination defaults", () => {
      const result = listTicketsSchema.query.safeParse({});

      expect(result.success).toBe(true);

      if (result.success) {
        expect(result.data.page).toBe(1);
        expect(result.data.limit).toBe(20);
      }
    });

    it("rejects a limit above 100", () => {
      const result = listTicketsSchema.query.safeParse({
        limit: "101",
      });

      expect(result.success).toBe(false);
    });

    it("rejects an unsupported status", () => {
      const result = listTicketsSchema.query.safeParse({
        status: "PENDING",
      });

      expect(result.success).toBe(false);
    });
  });

  describe("Ticket ID", () => {
    it("accepts a valid ticket ID", () => {
      const result = ticketIdSchema.params.safeParse({
        ticketId: VALID_TICKET_ID,
      });

      expect(result.success).toBe(true);
    });

    it("rejects a malformed ticket ID", () => {
      const result = ticketIdSchema.params.safeParse({
        ticketId: "not-an-object-id",
      });

      expect(result.success).toBe(false);
    });
  });

  describe("Update ticket", () => {
    it("rejects an empty update body", () => {
      const result = updateTicketSchema.body.safeParse({});

      expect(result.success).toBe(false);
    });

    it("rejects unexpected fields", () => {
      const result = updateTicketSchema.body.safeParse({
        requester: VALID_TECHNICIAN_ID,
      });

      expect(result.success).toBe(false);
    });
  });

  describe("Assign technician", () => {
    it("accepts a valid technician ID", () => {
      const result = assignTicketSchema.body.safeParse({
        assignedTo: VALID_TECHNICIAN_ID,
      });

      expect(result.success).toBe(true);
    });

    it("allows null to unassign a technician", () => {
      const result = assignTicketSchema.body.safeParse({
        assignedTo: null,
      });

      expect(result.success).toBe(true);
    });

    it("rejects an invalid technician ID", () => {
      const result = assignTicketSchema.body.safeParse({
        assignedTo: "invalid-id",
      });

      expect(result.success).toBe(false);
    });
  });

  describe("Update ticket status", () => {
    it("accepts a valid status transition request shape", () => {
      const result = updateTicketStatusSchema.body.safeParse({
        status: "IN_PROGRESS",
      });

      expect(result.success).toBe(true);
    });

    it("rejects an unsupported status", () => {
      const result = updateTicketStatusSchema.body.safeParse({
        status: "PENDING",
      });

      expect(result.success).toBe(false);
    });

    it("requires a resolution summary when resolving a ticket", () => {
      const result = updateTicketStatusSchema.body.safeParse({
        status: "RESOLVED",
      });

      expect(result.success).toBe(false);
    });

    it("accepts a resolution summary when resolving a ticket", () => {
      const result = updateTicketStatusSchema.body.safeParse({
        status: "RESOLVED",
        resolutionSummary: "Replaced the faulty component and tested the unit.",
      });

      expect(result.success).toBe(true);
    });
  });
});
