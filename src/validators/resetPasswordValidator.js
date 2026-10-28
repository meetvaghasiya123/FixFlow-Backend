import { z } from "zod";

export const resetPasswordSchema = {
  body: z
    .object({
      token: z
        .string()
        .min(1, "Reset token is required.")
        .max(256, "Invalid reset token."),

      newPassword: z
        .string()
        .min(12, "Password must be at least 12 characters.")
        .max(128, "Password cannot exceed 128 characters."),
    })
    .strict(),
};
