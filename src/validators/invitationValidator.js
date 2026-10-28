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

export const acceptInvitationSchema = {
  body: z
    .object({
      token: z.string().regex(/^[a-f0-9]{64}$/i, "Invalid invitation token."),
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
