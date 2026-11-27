import { z } from "zod";

const objectIdSchema = z
  .string()
  .regex(/^[a-fA-F0-9]{24}$/, "A valid ID is required.");

const paginationSchema = {
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
};

export const supportTicketParamsSchema = z
  .object({
    ticketId: objectIdSchema,
  })
  .strict();

export const createSupportTicketSchema = z
  .object({
    subject: z.string().trim().min(5).max(150),
    description: z.string().trim().min(10).max(5000),
    category: z.enum(["ACCOUNT", "BILLING", "WORKSPACE", "TECHNICAL", "OTHER"]),
    priority: z.enum(["LOW", "NORMAL", "HIGH", "URGENT"]).default("NORMAL"),
  })
  .strict();

export const supportReplySchema = z
  .object({
    message: z.string().trim().min(2).max(5000),
  })
  .strict();

export const userSupportListQuerySchema = z
  .object({
    ...paginationSchema,
    status: z
      .enum(["OPEN", "IN_PROGRESS", "WAITING_FOR_USER", "RESOLVED", "CLOSED"])
      .optional(),
  })
  .strict();

export const adminSupportListQuerySchema = z
  .object({
    ...paginationSchema,
    search: z.string().trim().max(150).optional(),
    status: z
      .enum(["OPEN", "IN_PROGRESS", "WAITING_FOR_USER", "RESOLVED", "CLOSED"])
      .optional(),
    category: z
      .enum(["ACCOUNT", "BILLING", "WORKSPACE", "TECHNICAL", "OTHER"])
      .optional(),
    priority: z.enum(["LOW", "NORMAL", "HIGH", "URGENT"]).optional(),
    assignedTo: objectIdSchema.optional(),
    unassigned: z.enum(["true", "false"]).optional(),
    sort: z.enum(["newest", "oldest", "priority"]).default("newest"),
  })
  .strict();

export const updateSupportStatusSchema = z
  .object({
    status: z.enum([
      "OPEN",
      "IN_PROGRESS",
      "WAITING_FOR_USER",
      "RESOLVED",
      "CLOSED",
    ]),
  })
  .strict();

export const updateSupportPrioritySchema = z
  .object({
    priority: z.enum(["LOW", "NORMAL", "HIGH", "URGENT"]),
  })
  .strict();

export const assignSupportTicketSchema = z
  .object({
    assignedTo: objectIdSchema.nullable(),
  })
  .strict();
