import { z } from "zod";

export const signupSchema = {
  body: z
    .object({
      fullName: z
        .string()
        .trim()
        .min(2, "Full name must be at least 2 characters.")
        .max(100, "Full name cannot exceed 100 characters."),

      email: z
        .string()
        .trim()
        .email("Enter a valid email address.")
        .max(254, "Email cannot exceed 254 characters.")
        .transform((value) => value.toLowerCase()),

      password: z
        .string()
        .min(12, "Password must be at least 12 characters.")
        .max(128, "Password cannot exceed 128 characters."),
    })
    .strict(),
};

export const loginSchema = {
  body: z
    .object({
      email: z
        .string()
        .trim()
        .email("Enter a valid email address.")
        .max(254, "Email cannot exceed 254 characters.")
        .transform((value) => value.toLowerCase()),

      password: z
        .string()
        .min(1, "Password is required.")
        .max(128, "Password is too long."),
    })
    .strict(),
};

// Invitation-only temporary password replacement.
export const changeInvitationPasswordSchema = {
  body: z
    .object({
      newPassword: z
        .string()
        .min(12, "Password must be at least 12 characters.")
        .max(128, "Password cannot exceed 128 characters."),

      confirmPassword: z
        .string()
        .min(12, "Confirm password must be at least 12 characters.")
        .max(128, "Confirm password cannot exceed 128 characters."),
    })
    .strict()
    .refine((data) => data.newPassword === data.confirmPassword, {
      message: "New password and confirm password must match.",
      path: ["confirmPassword"],
    }),
};
