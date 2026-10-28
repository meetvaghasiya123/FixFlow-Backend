import { z } from "zod";

const objectId = z.string().regex(/^[a-f\d]{24}$/i, "A valid ID is required.");

const dateTime = z.string().datetime({ offset: true });

const pagination = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
});

export const createSupplierInvoiceSchema = z
  .object({
    vendorId: objectId,
    purchaseOrderId: objectId,
    invoiceNumber: z.string().trim().min(1).max(100),
    invoiceDate: dateTime,
    dueDate: dateTime,
    taxAmount: z.number().finite().min(0).max(1000000000).default(0),
    shippingAmount: z.number().finite().min(0).max(1000000000).default(0),
    notes: z.string().trim().max(3000).optional(),
    lines: z
      .array(
        z
          .object({
            purchaseOrderLineId: objectId,
            quantity: z.number().finite().positive().max(100000000),
            unitCost: z.number().finite().min(0).max(1000000000),
          })
          .strict(),
      )
      .min(1)
      .max(200),
  })
  .strict()
  .superRefine((data, context) => {
    if (new Date(data.dueDate) < new Date(data.invoiceDate)) {
      context.addIssue({
        code: "custom",
        path: ["dueDate"],
        message: "Due date cannot be earlier than invoice date.",
      });
    }

    const ids = data.lines.map((line) => line.purchaseOrderLineId);

    if (new Set(ids).size !== ids.length) {
      context.addIssue({
        code: "custom",
        path: ["lines"],
        message: "Each purchase order line can appear only once.",
      });
    }
  });

export const invoiceParamsSchema = z
  .object({
    invoiceId: objectId,
  })
  .strict();

export const invoiceListQuerySchema = pagination
  .extend({
    status: z
      .enum(["DRAFT", "POSTED", "PARTIALLY_PAID", "PAID", "VOID"])
      .optional(),
    vendorId: objectId.optional(),
    purchaseOrderId: objectId.optional(),
    overdueOnly: z.enum(["true", "false"]).optional(),
  })
  .strict();

export const postInvoiceSchema = z.object({}).strict();

export const voidInvoiceSchema = z
  .object({
    reason: z.string().trim().min(3).max(1000),
  })
  .strict();

export const createVendorPaymentSchema = z
  .object({
    amount: z.number().finite().positive().max(1000000000),
    method: z.enum(["BANK_TRANSFER", "UPI", "CHEQUE", "CASH", "CARD", "OTHER"]),
    reference: z.string().trim().max(160).optional(),
    paidAt: dateTime,
    notes: z.string().trim().max(2000).optional(),
  })
  .strict();

export const paymentParamsSchema = z
  .object({
    invoiceId: objectId,
  })
  .strict();

export const paymentListQuerySchema = pagination.strict();
