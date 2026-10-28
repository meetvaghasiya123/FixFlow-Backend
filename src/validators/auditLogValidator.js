import { z } from "zod";

const MAX_PAGE = 100_000;
const MAX_LIMIT = 100;

const objectIdSchema = z.string().regex(/^[a-f\d]{24}$/i, "Invalid ID format.");

const dateTimeSchema = z.iso.datetime({
  offset: true,
});

export const auditLogParamsSchema = z
  .object({
    auditLogId: objectIdSchema,
  })
  .strict();

export const auditLogListQuerySchema = z
  .object({
    page: z.coerce.number().int().min(1).max(MAX_PAGE).default(1),

    limit: z.coerce.number().int().min(1).max(MAX_LIMIT).default(25),

    action: z
      .string()
      .trim()
      .min(1)
      .max(120)
      .transform((value) => value.toUpperCase())
      .optional(),

    entityType: z
      .string()
      .trim()
      .min(1)
      .max(100)
      .transform((value) => value.toUpperCase())
      .optional(),

    entityId: z.string().trim().min(1).max(100).optional(),

    outcome: z
      .string()
      .trim()
      .transform((value) => value.toUpperCase())
      .pipe(z.enum(["SUCCESS", "FAILURE", "DENIED"]))
      .optional(),

    actorId: objectIdSchema.optional(),

    from: dateTimeSchema.optional(),

    to: dateTimeSchema.optional(),
  })
  .strict()
  .refine(
    (query) =>
      !query.from ||
      !query.to ||
      new Date(query.from).getTime() <= new Date(query.to).getTime(),
    {
      message: "`from` must be earlier than or equal to `to`.",
      path: ["from"],
    },
  );
