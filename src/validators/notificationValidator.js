import { z } from "zod";

const objectIdSchema = z.string().regex(/^[a-f\d]{24}$/i, "Invalid ID format.");

export const notificationParamsSchema = z.object({
  notificationId: objectIdSchema,
});

export const notificationListQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),

  unreadOnly: z.enum(["true", "false"]).default("false"),

  type: z.string().trim().min(1).max(100).optional(),
});

export const emptyNotificationBodySchema = z.object({}).strict();
