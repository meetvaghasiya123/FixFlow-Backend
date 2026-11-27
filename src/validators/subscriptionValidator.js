import { z } from "zod";

const objectIdSchema = z.string().regex(/^[a-f\d]{24}$/i, "Invalid ID format.");

export const subscriptionPlanParamsSchema = z.object({
  planId: objectIdSchema,
});

export const createCheckoutSchema = z
  .object({
    planId: objectIdSchema,
  })
  .strict();

export const verifyCheckoutSchema = z
  .object({
    planId: objectIdSchema,
    orderId: z.string().trim().min(1).max(100),
    paymentId: z.string().trim().min(1).max(100),
    signature: z.string().trim().min(1).max(500),
  })
  .strict();

export const billingHistoryQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
});

export const activateFreePlanSchema = z
  .object({
    planId: objectIdSchema,
  })
  .strict();
