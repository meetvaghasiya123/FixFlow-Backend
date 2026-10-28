import { z } from "zod";

export const resendVerificationSchema = {
  body: z
    .object({
      email: z
        .string()
        .trim()
        .email("Enter a valid email address.")
        .max(254, "Email cannot exceed 254 characters.")
        .transform((value) => value.toLowerCase()),
    })
    .strict(),
};
