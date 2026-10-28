import { z } from "zod";

const customerId = z
  .string()
  .regex(/^[0-9a-fA-F]{24}$/, "Invalid customer ID.");

const optionalText = (maxLength) => z.string().trim().max(maxLength).optional();

const customerFields = {
  name: z.string().trim().min(2).max(120),
  email: z
    .string()
    .trim()
    .email()
    .max(254)
    .transform((value) => value.toLowerCase())
    .optional(),
  phone: optionalText(30),
  organization: optionalText(120),
  address: optionalText(500),
  notes: optionalText(2000),
};

export const createCustomerSchema = {
  body: z.object(customerFields).strict(),
};

export const listCustomersSchema = {
  query: z
    .object({
      page: z.coerce.number().int().min(1).default(1),
      limit: z.coerce.number().int().min(1).max(100).default(20),
      search: z.string().trim().max(100).optional(),
      status: z.enum(["ACTIVE", "ARCHIVED"]).default("ACTIVE"),
    })
    .strict(),
};

export const customerIdSchema = {
  params: z
    .object({
      customerId,
    })
    .strict(),
};

export const updateCustomerSchema = {
  params: z
    .object({
      customerId,
    })
    .strict(),

  body: z
    .object({
      name: customerFields.name.optional(),
      email: customerFields.email,
      phone: customerFields.phone,
      organization: customerFields.organization,
      address: customerFields.address,
      notes: customerFields.notes,
    })
    .strict()
    .refine(
      (body) => Object.keys(body).length > 0,
      "Provide at least one field to update.",
    ),
};
