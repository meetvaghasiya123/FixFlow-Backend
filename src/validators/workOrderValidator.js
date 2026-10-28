import { z } from "zod";

const objectIdSchema = z
  .string()
  .regex(/^[0-9a-fA-F]{24}$/, "Invalid ID format.");

const workOrderStatusSchema = z.enum([
  "OPEN",
  "ASSIGNED",
  "IN_PROGRESS",
  "ON_HOLD",
  "COMPLETED",
  "CANCELLED",
]);

const workOrderPrioritySchema = z.enum(["LOW", "MEDIUM", "HIGH", "URGENT"]);

const titleSchema = z.string().trim().min(5).max(160);

const descriptionSchema = z.string().trim().min(10).max(10000);

const workPerformedSchema = z.string().trim().min(1).max(10000);

const recommendationsSchema = z.string().trim().min(1).max(5000);

const dateSchema = z
  .string()
  .datetime({ offset: true })
  .transform((value) => new Date(value));

const optionalDateSchema = dateSchema.optional();

// Create a work order.
export const createWorkOrderSchema = {
  body: z
    .object({
      ticketId: objectIdSchema,
      title: titleSchema,
      description: descriptionSchema,
      priority: workOrderPrioritySchema.optional(),
      assignedTo: objectIdSchema.optional(),
      scheduledStartAt: optionalDateSchema,
      scheduledEndAt: optionalDateSchema,
    })
    .strict()
    .superRefine((body, context) => {
      if (
        body.scheduledStartAt &&
        body.scheduledEndAt &&
        body.scheduledEndAt <= body.scheduledStartAt
      ) {
        context.addIssue({
          code: "custom",
          path: ["scheduledEndAt"],
          message: "Scheduled end time must be after the start time.",
        });
      }
    }),
};

// List work orders with filtering and pagination.
export const listWorkOrdersSchema = {
  query: z
    .object({
      page: z.coerce.number().int().min(1).default(1),
      limit: z.coerce.number().int().min(1).max(100).default(20),
      search: z.string().trim().max(100).optional(),
      status: workOrderStatusSchema.optional(),
      priority: workOrderPrioritySchema.optional(),
      assignedTo: objectIdSchema.optional(),
      ticketId: objectIdSchema.optional(),
    })
    .strict(),
};

// Validate a work-order route parameter.
export const workOrderIdSchema = {
  params: z
    .object({
      workOrderId: objectIdSchema,
    })
    .strict(),
};

// Update editable work-order details.
// export const updateWorkOrderSchema = {
//   params: z
//     .object({
//       workOrderId: objectIdSchema,
//     })
//     .strict(),

//   body: z
//     .object({
//       title: titleSchema.optional(),
//       description: descriptionSchema.optional(),
//       priority: workOrderPrioritySchema.optional(),
//       scheduledStartAt: optionalDateSchema,
//       scheduledEndAt: optionalDateSchema,
//       workPerformed: workPerformedSchema.optional(),
//       recommendations: recommendationsSchema.optional(),
//       laborMinutes: z.number().min(0).max(100000).optional(),
//     })
//     .strict()
//     .refine(
//       (body) => Object.keys(body).length > 0,
//       "Provide at least one field to update.",
//     )
//     .superRefine((body, context) => {
//       if (
//         body.scheduledStartAt &&
//         body.scheduledEndAt &&
//         body.scheduledEndAt <= body.scheduledStartAt
//       ) {
//         context.addIssue({
//           code: "custom",
//           path: ["scheduledEndAt"],
//           message: "Scheduled end time must be after the start time.",
//         });
//       }
//     }),
// };

export const updateWorkOrderSchema = {
  params: z
    .object({
      workOrderId: objectIdSchema,
    })
    .strict(),

  body: z
    .object({
      title: titleSchema.optional(),
      description: descriptionSchema.optional(),
      priority: workOrderPrioritySchema.optional(),
      scheduledStartAt: optionalDateSchema,
      scheduledEndAt: optionalDateSchema,
    })
    .strict()
    .refine(
      (body) => Object.keys(body).length > 0,
      "Provide at least one field to update.",
    )
    .superRefine((body, context) => {
      if (
        body.scheduledStartAt &&
        body.scheduledEndAt &&
        body.scheduledEndAt <= body.scheduledStartAt
      ) {
        context.addIssue({
          code: "custom",
          path: ["scheduledEndAt"],
          message: "Scheduled end time must be after the start time.",
        });
      }
    }),
};

// Assign or unassign a technician.
export const assignWorkOrderSchema = {
  params: z
    .object({
      workOrderId: objectIdSchema,
    })
    .strict(),

  body: z
    .object({
      assignedTo: z.union([objectIdSchema, z.null()]),
    })
    .strict(),
};

// Update work-order progress.
export const updateWorkOrderStatusSchema = {
  params: z
    .object({
      workOrderId: objectIdSchema,
    })
    .strict(),

  body: z
    .object({
      status: workOrderStatusSchema,
      workPerformed: workPerformedSchema.optional(),
      recommendations: recommendationsSchema.optional(),
      laborMinutes: z.number().min(0).max(100000).optional(),
    })
    .strict()
    .superRefine((body, context) => {
      if (body.status === "COMPLETED" && !body.workPerformed) {
        context.addIssue({
          code: "custom",
          path: ["workPerformed"],
          message: "Work performed is required to complete a work order.",
        });
      }
    }),
};
