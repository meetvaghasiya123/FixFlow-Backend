import { z } from "zod";

const preferencesSchema = z
  .object({
    language: z.enum(["en", "hi", "gu"]).optional(),

    timezone: z
      .string()
      .trim()
      .min(1, "Time zone is required.")
      .max(100, "Time zone is too long.")
      .optional(),

    dateFormat: z.enum(["DD/MM/YYYY", "MM/DD/YYYY", "YYYY-MM-DD"]).optional(),

    timeFormat: z.enum(["12h", "24h"]).optional(),

    theme: z.enum(["light", "dark", "system"]).optional(),

    dashboardLandingPage: z
      .enum(["dashboard", "tickets", "work-orders", "assets"])
      .optional(),
  })
  .strict()
  .refine((data) => Object.keys(data).length > 0, {
    message: "At least one preference must be provided.",
  });

export const updateUserPreferencesSchema = z.object({
  body: preferencesSchema,
});
