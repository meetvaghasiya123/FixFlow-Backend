import { z } from "zod";

export const verifyEmailSchema = {
  body: z
    .object({
      token: z
        .string()
        .min(1, "Verification token is required.")
        .max(256, "Invalid verification token."),
    })
    .strict(),
};
