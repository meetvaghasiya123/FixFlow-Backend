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

// import mongoose from "mongoose";
// import { z } from "zod";

// const objectIdSchema = z
//   .string()
//   .refine(
//     (value) => mongoose.isValidObjectId(value),
//     "A valid ID is required.",
//   );

// const paginationSchema = {
//   page: z.coerce.number().int().min(1).default(1),
//   limit: z.coerce.number().int().min(1).max(100).default(20),
// };

// export const companyListQuerySchema = z.object({
//   ...paginationSchema,
//   search: z.string().trim().max(100).optional(),
//   platformStatus: z.enum(["ACTIVE", "SUSPENDED"]).optional(),
// });

// export const companyParamsSchema = z.object({
//   companyId: objectIdSchema,
// });

// export const suspendCompanySchema = z.object({
//   reason: z.string().trim().min(3).max(1000),
// });

// export const companyMemberQuerySchema = z.object({
//   ...paginationSchema,
//   search: z.string().trim().max(100).optional(),
// });

// export const planParamsSchema = z.object({
//   planId: objectIdSchema,
// });

// export const createPlanSchema = z.object({
//   code: z
//     .string()
//     .trim()
//     .min(2)
//     .max(40)
//     .regex(/^[A-Za-z0-9_-]+$/),
//   name: z.string().trim().min(2).max(100),
//   description: z.string().trim().max(1000).optional().default(""),
//   currency: z.literal("INR").default("INR"),
//   pricePaise: z.number().int().min(0).max(100_000_000),
//   billingInterval: z.enum(["MONTHLY", "YEARLY"]),
//   trialDays: z.number().int().min(0).max(90).default(0),
//   limits: z.object({
//     members: z.number().int().min(1).max(1_000_000),
//     assets: z.number().int().min(1).max(10_000_000),
//     workOrdersPerMonth: z.number().int().min(1).max(10_000_000),
//   }),
//   features: z.array(z.string().trim().min(1).max(100)).max(100).default([]),
//   sortOrder: z.number().int().min(0).max(100_000).default(0),
// });

// export const updatePlanSchema = createPlanSchema.omit({ code: true }).partial();

// export const planStatusSchema = z.object({
//   isActive: z.boolean(),
// });

// export const subscriptionListQuerySchema = z.object({
//   ...paginationSchema,
//   status: z
//     .enum(["TRIALING", "ACTIVE", "PAST_DUE", "CANCELLED", "EXPIRED"])
//     .optional(),
//   companyId: objectIdSchema.optional(),
// });
