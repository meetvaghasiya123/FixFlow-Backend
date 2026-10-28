import { z } from "zod";

const objectId = z.string().regex(/^[a-f\d]{24}$/i, "A valid ID is required.");

const text = (max) => z.string().trim().max(max).optional();

const email = z.string().trim().email().max(254).optional().or(z.literal(""));

const pagination = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
});

export const createVendorSchema = z
  .object({
    name: z.string().trim().min(2).max(160),
    code: z
      .string()
      .trim()
      .min(2)
      .max(40)
      .regex(/^[A-Za-z0-9][A-Za-z0-9._/-]*$/)
      .transform((value) => value.toUpperCase()),
    email,
    phone: text(40),
    contactPerson: text(160),
    taxNumber: text(80),
    website: z.string().trim().url().max(500).optional().or(z.literal("")),
    address: z
      .object({
        line1: text(200),
        line2: text(200),
        city: text(100),
        state: text(100),
        postalCode: text(20),
        country: text(100),
      })
      .strict()
      .optional(),
    paymentTerms: text(500),
    notes: text(3000),
  })
  .strict();

export const updateVendorSchema = createVendorSchema
  .omit({ code: true })
  .partial()
  .extend({
    status: z.enum(["ACTIVE", "INACTIVE"]).optional(),
  })
  .strict()
  .refine((body) => Object.keys(body).length > 0, {
    message: "Provide at least one field to update.",
  });

export const vendorParamsSchema = z
  .object({
    vendorId: objectId,
  })
  .strict();

export const vendorListQuerySchema = pagination
  .extend({
    search: z.string().trim().max(100).optional(),
    status: z.enum(["ACTIVE", "INACTIVE"]).optional(),
  })
  .strict();

const purchaseOrderLineInput = z
  .object({
    itemId: objectId,
    quantity: z.number().finite().positive().max(100000000),
    unitCost: z.number().finite().min(0).max(1000000000),
  })
  .strict();

export const createPurchaseOrderSchema = z
  .object({
    vendorId: objectId,
    currency: z
      .string()
      .trim()
      .regex(/^[A-Za-z]{3}$/)
      .transform((value) => value.toUpperCase())
      .default("INR"),
    items: z.array(purchaseOrderLineInput).min(1).max(200),
    taxAmount: z.number().finite().min(0).max(1000000000).default(0),
    shippingAmount: z.number().finite().min(0).max(1000000000).default(0),
    expectedDeliveryAt: z.string().datetime({ offset: true }).optional(),
    notes: text(3000),
  })
  .strict()
  .superRefine((data, context) => {
    const itemIds = data.items.map((line) => line.itemId.toLowerCase());

    if (new Set(itemIds).size !== itemIds.length) {
      context.addIssue({
        code: "custom",
        path: ["items"],
        message: "Each inventory item can appear only once per purchase order.",
      });
    }
  });

export const purchaseOrderParamsSchema = z
  .object({
    purchaseOrderId: objectId,
  })
  .strict();

export const purchaseOrderListQuerySchema = pagination
  .extend({
    status: z
      .enum([
        "DRAFT",
        "SUBMITTED",
        "APPROVED",
        "ORDERED",
        "PARTIALLY_RECEIVED",
        "RECEIVED",
        "CANCELLED",
      ])
      .optional(),
    vendorId: objectId.optional(),
    search: z.string().trim().max(100).optional(),
  })
  .strict();

export const cancelPurchaseOrderSchema = z
  .object({
    reason: z.string().trim().min(3).max(1000),
  })
  .strict();

export const receivePurchaseOrderSchema = z
  .object({
    receiptNumber: z.string().trim().min(1).max(100),
    deliveryReference: text(160),
    notes: text(2000),
    items: z
      .array(
        z
          .object({
            purchaseOrderLineId: objectId,
            quantityReceived: z.number().finite().positive().max(100000000),
          })
          .strict(),
      )
      .min(1)
      .max(200),
  })
  .strict()
  .superRefine((data, context) => {
    const ids = data.items.map((line) =>
      line.purchaseOrderLineId.toLowerCase(),
    );

    if (new Set(ids).size !== ids.length) {
      context.addIssue({
        code: "custom",
        path: ["items"],
        message: "Each purchase order line can appear only once per receipt.",
      });
    }
  });

export const receiptListQuerySchema = pagination.strict();
