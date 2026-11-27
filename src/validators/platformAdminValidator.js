import { z } from "zod";

const objectIdSchema = z
  .string()
  .regex(/^[a-fA-F0-9]{24}$/, "A valid ID is required.");

const paginationSchema = {
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
};

const planFeaturesSchema = z
  .object({
    preventiveMaintenance: z.boolean().default(false),
    inventoryManagement: z.boolean().default(false),
    advancedReports: z.boolean().default(false),
  })
  .strict();

const editablePlanFeaturesSchema = z
  .object({
    preventiveMaintenance: z.boolean(),
    inventoryManagement: z.boolean(),
    advancedReports: z.boolean(),
  })
  .partial()
  .strict();

const planLimitsSchema = z
  .object({
    members: z.number().int().min(1).max(1_000_000),
    assets: z.number().int().min(1).max(10_000_000),
    workOrdersPerMonth: z.number().int().min(1).max(10_000_000),
  })
  .strict();

export const companyListQuerySchema = z
  .object({
    ...paginationSchema,
    search: z.string().trim().max(100).optional(),
    platformStatus: z.enum(["ACTIVE", "SUSPENDED"]).optional(),
  })
  .strict();

export const companyParamsSchema = z
  .object({
    companyId: objectIdSchema,
  })
  .strict();

export const suspendCompanySchema = z
  .object({
    reason: z.string().trim().min(3).max(1000),
  })
  .strict();

export const companyMemberQuerySchema = z
  .object({
    ...paginationSchema,
    search: z.string().trim().max(100).optional(),
  })
  .strict();

export const planParamsSchema = z
  .object({
    planId: objectIdSchema,
  })
  .strict();

export const createPlanSchema = z
  .object({
    code: z
      .string()
      .trim()
      .min(2)
      .max(50)
      .regex(/^[A-Za-z0-9_-]+$/),
    name: z.string().trim().min(2).max(100),
    description: z.string().trim().max(1000).default(""),
    currency: z.literal("INR").default("INR"),
    pricePaise: z.number().int().min(0).max(100_000_000),
    billingInterval: z.enum(["MONTHLY", "YEARLY"]),
    trialDays: z.number().int().min(0).max(90).default(0),
    limits: planLimitsSchema,
    features: planFeaturesSchema.default({
      preventiveMaintenance: false,
      inventoryManagement: false,
      advancedReports: false,
    }),
    sortOrder: z.number().int().min(0).max(100_000).default(0),
  })
  .strict();

export const updatePlanSchema = z
  .object({
    name: z.string().trim().min(2).max(100),
    description: z.string().trim().max(1000),
    pricePaise: z.number().int().min(0).max(100_000_000),
    billingInterval: z.enum(["MONTHLY", "YEARLY"]),
    trialDays: z.number().int().min(0).max(90),
    limits: planLimitsSchema,
    features: editablePlanFeaturesSchema,
    sortOrder: z.number().int().min(0).max(100_000),
  })
  .partial()
  .strict()
  .refine((payload) => Object.keys(payload).length > 0, {
    message: "At least one plan field must be provided.",
  });

export const planStatusSchema = z
  .object({
    isActive: z.boolean(),
  })
  .strict();

export const subscriptionListQuerySchema = z
  .object({
    ...paginationSchema,
    status: z
      .enum(["TRIALING", "ACTIVE", "PAST_DUE", "CANCELLED", "EXPIRED"])
      .optional(),
    companyId: objectIdSchema.optional(),
  })
  .strict();

// Platform support validation

export const supportTicketParamsSchema = z
  .object({
    ticketId: objectIdSchema,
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

export const supportAdminReplySchema = z
  .object({
    message: z.string().trim().min(2).max(5000),
  })
  .strict();

export const supportTicketStatusSchema = z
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

export const supportTicketPrioritySchema = z
  .object({
    priority: z.enum(["LOW", "NORMAL", "HIGH", "URGENT"]),
  })
  .strict();

export const supportTicketAssignmentSchema = z
  .object({
    assignedTo: objectIdSchema.nullable(),
  })
  .strict();
