import { z } from "zod";

const objectIdSchema = z
  .string()
  .trim()
  .regex(/^[0-9a-fA-F]{24}$/, "Invalid ID format.");

const dateTimeSchema = z.iso
  .datetime({ offset: true })
  .transform((value) => new Date(value));

const frequencySchema = z.enum(["DAILY", "WEEKLY", "MONTHLY", "YEARLY"]);

const prioritySchema = z.enum(["LOW", "MEDIUM", "HIGH", "URGENT"]);

const statusSchema = z.enum(["ACTIVE", "PAUSED", "ARCHIVED"]);

const planFields = {
  name: z.string().trim().min(3).max(160),
  description: z.string().trim().max(5000),
  maintenanceInstructions: z.string().trim().min(10).max(10000),
  frequency: frequencySchema,
  interval: z.number().int().min(1).max(365),
  startsAt: dateTimeSchema,
  endsAt: dateTimeSchema,
  priority: prioritySchema,
  assignedTo: objectIdSchema,
  estimatedDurationMinutes: z.number().int().min(1).max(100000),
};

const validateDateRange = (body, context, startKey, endKey) => {
  const start = body[startKey];
  const end = body[endKey];

  if (start && end && end < start) {
    context.addIssue({
      code: "custom",
      path: [endKey],
      message: "End date cannot be before the start date.",
    });
  }
};

const createPlanBody = z
  .object({
    assetId: objectIdSchema,
    name: planFields.name,
    description: planFields.description.optional(),
    maintenanceInstructions: planFields.maintenanceInstructions,
    frequency: frequencySchema,
    interval: z.number().int().min(1).max(365).default(1),
    startsAt: dateTimeSchema,
    endsAt: dateTimeSchema.optional(),
    priority: prioritySchema.default("MEDIUM"),
    assignedTo: objectIdSchema.optional(),
    estimatedDurationMinutes: planFields.estimatedDurationMinutes.optional(),
  })
  .strict()
  .superRefine((body, context) => {
    validateDateRange(body, context, "startsAt", "endsAt");
  });

export const createMaintenancePlanSchema = {
  body: createPlanBody,
};

export const listMaintenancePlansSchema = {
  query: z
    .object({
      page: z.coerce.number().int().min(1).default(1),
      limit: z.coerce.number().int().min(1).max(100).default(20),
      status: statusSchema.optional(),
      assetId: objectIdSchema.optional(),
      search: z.string().trim().max(100).optional(),
    })
    .strict(),
};

export const maintenancePlanIdSchema = {
  params: z
    .object({
      planId: objectIdSchema,
    })
    .strict(),
};

export const updateMaintenancePlanSchema = {
  params: z
    .object({
      planId: objectIdSchema,
    })
    .strict(),

  body: z
    .object({
      name: planFields.name.optional(),
      description: planFields.description.nullable().optional(),
      maintenanceInstructions: planFields.maintenanceInstructions.optional(),
      frequency: frequencySchema.optional(),
      interval: planFields.interval.optional(),
      startsAt: dateTimeSchema.optional(),
      endsAt: dateTimeSchema.nullable().optional(),
      priority: prioritySchema.optional(),
      assignedTo: objectIdSchema.nullable().optional(),
      estimatedDurationMinutes: planFields.estimatedDurationMinutes
        .nullable()
        .optional(),
    })
    .strict()
    .superRefine((body, context) => {
      if (Object.keys(body).length === 0) {
        context.addIssue({
          code: "custom",
          message: "Provide at least one field to update.",
        });
      }

      validateDateRange(body, context, "startsAt", "endsAt");
    }),
};

export const maintenancePlanStatusSchema = {
  params: z
    .object({
      planId: objectIdSchema,
    })
    .strict(),

  body: z
    .object({
      status: statusSchema,
    })
    .strict(),
};
