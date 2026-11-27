import { z } from "zod";

export const createInvitationSchema = {
  body: z
    .object({
      email: z
        .string()
        .trim()
        .email()
        .max(254)
        .transform((value) => value.toLowerCase()),

      role: z.enum(["ADMIN", "MANAGER", "TECHNICIAN", "CUSTOMER"]),
    })
    .strict(),
};

// Existing FixFlow account acceptance.
export const acceptInvitationSchema = {
  body: z
    .object({
      token: z.string().regex(/^[a-f0-9]{64}$/i, "Invalid invitation token."),
    })
    .strict(),
};

// New FixFlow account acceptance.
export const acceptNewInvitationSchema = {
  body: z
    .object({
      token: z.string().regex(/^[a-f0-9]{64}$/i, "Invalid invitation token."),

      fullName: z
        .string()
        .trim()
        .min(2, "Full name must contain at least 2 characters.")
        .max(100, "Full name cannot exceed 100 characters."),
    })
    .strict(),
};

export const invitationIdSchema = {
  params: z.object({
    invitationId: z
      .string()
      .regex(/^[0-9a-fA-F]{24}$/, "Invalid invitation ID."),
  }),
};
