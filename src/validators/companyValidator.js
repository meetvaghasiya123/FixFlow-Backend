import { z } from "zod";

export const createCompanySchema = {
  body: z
    .object({
      name: z
        .string()
        .trim()
        .min(2, "Company name must be at least 2 characters.")
        .max(120, "Company name cannot exceed 120 characters."),

      slug: z
        .string()
        .trim()
        .toLowerCase()
        .min(2, "Company slug must be at least 2 characters.")
        .max(80, "Company slug cannot exceed 80 characters.")
        .regex(
          /^[a-z0-9]+(?:-[a-z0-9]+)*$/,
          "Use lowercase letters, numbers, and single hyphens.",
        )
        .optional(),

      timezone: z.string().trim().min(1).max(100).optional(),

      defaultCurrency: z
        .string()
        .trim()
        .toUpperCase()
        .regex(/^[A-Z]{3}$/, "Use a three-letter currency code.")
        .optional(),
    })
    .strict(),
};

export const companyIdSchema = {
  params: z.object({
    companyId: z.string().regex(/^[0-9a-fA-F]{24}$/, "Invalid company ID."),
  }),
};

export const updateMemberRoleSchema = {
  params: z.object({
    membershipId: z
      .string()
      .regex(/^[0-9a-fA-F]{24}$/, "Invalid membership ID."),
  }),

  body: z
    .object({
      role: z.enum(["ADMIN", "MANAGER", "TECHNICIAN", "CUSTOMER"]),
    })
    .strict(),
};

export const removeMemberSchema = {
  params: z.object({
    membershipId: z
      .string()
      .regex(/^[0-9a-fA-F]{24}$/, "Invalid membership ID."),
  }),
};

export const updateCompanySettingsSchema = {
  body: z
    .object({
      name: z
        .string()
        .trim()
        .min(2, "Company name must be at least 2 characters.")
        .max(120, "Company name cannot exceed 120 characters.")
        .optional(),

      slug: z
        .string()
        .trim()
        .toLowerCase()
        .min(2, "Company slug must be at least 2 characters.")
        .max(80, "Company slug cannot exceed 80 characters.")
        .regex(
          /^[a-z0-9]+(?:-[a-z0-9]+)*$/,
          "Use lowercase letters, numbers, and single hyphens.",
        )
        .optional(),

      timezone: z
        .string()
        .trim()
        .min(1, "Timezone is required.")
        .max(100, "Timezone cannot exceed 100 characters.")
        .optional(),

      defaultCurrency: z
        .string()
        .trim()
        .toUpperCase()
        .regex(/^[A-Z]{3}$/, "Use a three-letter currency code.")
        .optional(),
    })
    .strict()
    .refine(
      (data) => Object.keys(data).length > 0,
      "At least one workspace setting must be provided.",
    ),
};
