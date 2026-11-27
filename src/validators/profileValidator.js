import { z } from "zod";

const updateProfileBodySchema = z
  .object({
    fullName: z
      .string()
      .trim()
      .min(2, "Full name must contain at least 2 characters.")
      .max(100, "Full name cannot exceed 100 characters."),
  })
  .strict();

const changePasswordBodySchema = z
  .object({
    currentPassword: z
      .string()
      .min(1, "Current password is required.")
      .max(128, "Current password is too long."),

    newPassword: z
      .string()
      .min(8, "New password must contain at least 8 characters.")
      .max(128, "New password cannot exceed 128 characters."),
  })
  .strict()
  .refine((data) => data.currentPassword !== data.newPassword, {
    message: "New password must be different from the current password.",
    path: ["newPassword"],
  });

export const updateProfileSchema = z.object({
  body: updateProfileBodySchema,
});

export const changePasswordSchema = z.object({
  body: changePasswordBodySchema,
});
