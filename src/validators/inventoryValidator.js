import { z } from "zod";

const objectId = z.string().regex(/^[a-f\d]{24}$/i, "A valid ID is required.");

const optionalText = (max) => z.string().trim().max(max).optional();

const nonNegativeNumber = z.number().finite().min(0);

const positiveNumber = z.number().finite().positive();

const unitValues = [
  "PIECE",
  "PACK",
  "METER",
  "LITER",
  "KILOGRAM",
  "SET",
  "OTHER",
];

const movementTypes = [
  "RECEIPT",
  "ISSUE",
  "RETURN",
  "ADJUSTMENT_IN",
  "ADJUSTMENT_OUT",
];

const paginationSchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
});

export const createInventoryItemSchema = z
  .object({
    sku: z
      .string()
      .trim()
      .min(2)
      .max(64)
      .regex(/^[A-Za-z0-9][A-Za-z0-9._/-]*$/),

    name: z.string().trim().min(2).max(160),

    description: optionalText(3000),
    category: optionalText(100),
    manufacturer: optionalText(160),

    unit: z.enum(unitValues).default("PIECE"),

    openingQuantity: nonNegativeNumber.default(0),
    reorderLevel: nonNegativeNumber.default(0),
    unitCost: nonNegativeNumber.default(0),

    storageLocation: optionalText(200),
  })
  .strict();

export const updateInventoryItemSchema = z
  .object({
    name: z.string().trim().min(2).max(160).optional(),
    description: optionalText(3000),
    category: optionalText(100),
    manufacturer: optionalText(160),
    unit: z.enum(unitValues).optional(),
    reorderLevel: nonNegativeNumber.optional(),
    unitCost: nonNegativeNumber.optional(),
    storageLocation: optionalText(200),
  })
  .strict()
  .refine((body) => Object.keys(body).length > 0, {
    message: "Provide at least one field to update.",
  });

export const inventoryItemParamsSchema = z
  .object({
    itemId: objectId,
  })
  .strict();

export const inventoryListQuerySchema = paginationSchema
  .extend({
    search: z.string().trim().max(100).optional(),
    category: z.string().trim().max(100).optional(),
    status: z.enum(["ACTIVE", "ARCHIVED"]).default("ACTIVE"),
    lowStock: z.enum(["true", "false"]).optional(),
  })
  .strict();

export const inventoryMovementSchema = z
  .object({
    type: z.enum(movementTypes),
    quantity: positiveNumber,
    workOrderId: objectId.optional(),
    reference: optionalText(160),
    notes: optionalText(2000),
  })
  .strict()
  .superRefine((body, context) => {
    if (body.type === "ISSUE" && !body.workOrderId) {
      context.addIssue({
        code: "custom",
        path: ["workOrderId"],
        message:
          "A workOrderId is required when issuing parts to a work order.",
      });
    }
  });

export const inventoryMovementListQuerySchema = paginationSchema
  .extend({
    type: z.enum(movementTypes).optional(),
  })
  .strict();

export const workOrderPartsParamsSchema = z
  .object({
    workOrderId: objectId,
  })
  .strict();

export const archiveInventoryItemSchema = z
  .object({
    reason: z.string().trim().min(3).max(500).optional(),
  })
  .strict();
