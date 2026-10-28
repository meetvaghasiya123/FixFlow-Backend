import { z } from "zod";

const objectIdSchema = z
  .string()
  .regex(/^[0-9a-fA-F]{24}$/, "Invalid ID format.");

const workOrderIdParams = z
  .object({
    workOrderId: objectIdSchema,
  })
  .strict();

const attachmentParams = z
  .object({
    workOrderId: objectIdSchema,
    attachmentId: objectIdSchema,
  })
  .strict();

const pageQuery = z
  .object({
    page: z.coerce.number().int().min(1).default(1),
    limit: z.coerce.number().int().min(1).max(100).default(20),
  })
  .strict();

const activityBody = z
  .object({
    type: z.enum(["COMMENT", "WORK_LOG"]),
    content: z.string().trim().min(1).max(5000),
    visibility: z.enum(["INTERNAL", "PUBLIC"]).optional(),
    laborMinutes: z.number().int().min(1).max(1440).optional(),
  })
  .strict()
  .superRefine((body, context) => {
    if (body.type !== "WORK_LOG" && body.laborMinutes !== undefined) {
      context.addIssue({
        code: "custom",
        path: ["laborMinutes"],
        message: "Labor minutes are only allowed for work logs.",
      });
    }
  });

export const workOrderActivityIdSchema = {
  params: workOrderIdParams,
};

export const listWorkOrderActivitiesSchema = {
  params: workOrderIdParams,
  query: pageQuery,
};

export const createWorkOrderActivitySchema = {
  params: workOrderIdParams,
  body: activityBody,
};

export const workOrderAttachmentParamsSchema = {
  params: workOrderIdParams,
};

export const workOrderAttachmentIdSchema = {
  params: attachmentParams,
};
