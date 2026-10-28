import { z } from "zod";

const objectIdSchema = z
  .string()
  .regex(/^[0-9a-fA-F]{24}$/, "Invalid ID format.");

const ticketStatusSchema = z.enum([
  "NEW",
  "TRIAGED",
  "IN_PROGRESS",
  "ON_HOLD",
  "RESOLVED",
  "CLOSED",
  "CANCELLED",
]);

const ticketPrioritySchema = z.enum(["LOW", "MEDIUM", "HIGH", "URGENT"]);

const titleSchema = z.string().trim().min(5).max(160);

const descriptionSchema = z.string().trim().min(10).max(10000);

const categorySchema = z.string().trim().min(1).max(80);

const resolutionSummarySchema = z.string().trim().min(1).max(5000);

export const createTicketSchema = {
  body: z
    .object({
      customerId: objectIdSchema,
      title: titleSchema,
      description: descriptionSchema,
      category: categorySchema.optional(),
      priority: ticketPrioritySchema.optional(),
    })
    .strict(),
};

export const listTicketsSchema = {
  query: z
    .object({
      page: z.coerce.number().int().min(1).default(1),
      limit: z.coerce.number().int().min(1).max(100).default(20),
      search: z.string().trim().max(100).optional(),
      status: ticketStatusSchema.optional(),
      priority: ticketPrioritySchema.optional(),
      assignedTo: objectIdSchema.optional(),
    })
    .strict(),
};

export const ticketIdSchema = {
  params: z
    .object({
      ticketId: objectIdSchema,
    })
    .strict(),
};

export const updateTicketSchema = {
  params: z
    .object({
      ticketId: objectIdSchema,
    })
    .strict(),

  body: z
    .object({
      title: titleSchema.optional(),
      description: descriptionSchema.optional(),
      category: categorySchema.optional(),
      priority: ticketPrioritySchema.optional(),
    })
    .strict()
    .refine(
      (body) => Object.keys(body).length > 0,
      "Provide at least one field to update.",
    ),
};

export const assignTicketSchema = {
  params: z
    .object({
      ticketId: objectIdSchema,
    })
    .strict(),

  body: z
    .object({
      // null explicitly means unassign the current technician.
      assignedTo: z.union([objectIdSchema, z.null()]),
    })
    .strict(),
};

export const updateTicketStatusSchema = {
  params: z
    .object({
      ticketId: objectIdSchema,
    })
    .strict(),

  body: z
    .object({
      status: ticketStatusSchema,
      resolutionSummary: resolutionSummarySchema.optional(),
    })
    .strict()
    .superRefine((body, context) => {
      if (body.status === "RESOLVED" && !body.resolutionSummary) {
        context.addIssue({
          code: "custom",
          path: ["resolutionSummary"],
          message: "A resolution summary is required to resolve a ticket.",
        });
      }
    }),
};
