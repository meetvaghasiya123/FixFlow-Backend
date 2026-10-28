import { z } from "zod";

const dateTimeSchema = z.iso.datetime({ offset: true });

export const reportDateQuerySchema = z
  .object({
    from: dateTimeSchema.optional(),
    to: dateTimeSchema.optional(),
  })
  .refine(
    (value) =>
      !value.from || !value.to || new Date(value.from) <= new Date(value.to),
    {
      message: "`from` must be earlier than or equal to `to`.",
      path: ["from"],
    },
  );

export const reportTrendQuerySchema = reportDateQuerySchema.extend({
  interval: z.enum(["day", "week", "month"]).default("day"),
});

export const reportPaginationQuerySchema = reportDateQuerySchema.extend({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(25),
});
