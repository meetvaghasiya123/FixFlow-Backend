import { z } from "zod";

const objectIdSchema = z
  .string()
  .regex(/^[a-f\d]{24}$/i, "A valid MongoDB ObjectId is required.");

const moneySchema = z
  .number()
  .finite()
  .positive()
  .refine(
    (value) => Math.abs(value * 100 - Math.round(value * 100)) < 1e-7,
    "Amount must have at most two decimal places.",
  );

const paymentMethodSchema = z.enum([
  "BANK_TRANSFER",
  "UPI",
  "CHEQUE",
  "CASH",
  "CARD",
  "OTHER",
]);

const paginationSchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
});

export const recordVendorPaymentSchema = z
  .object({
    amount: moneySchema,
    method: paymentMethodSchema,
    paidAt: z.string().datetime({ offset: true }),
    reference: z.string().trim().max(160).optional().default(""),
    notes: z.string().trim().max(2000).optional().default(""),
    allocations: z
      .array(
        z
          .object({
            invoiceId: objectIdSchema,
            amount: moneySchema,
          })
          .strict(),
      )
      .min(1)
      .max(100),
  })
  .strict()
  .superRefine((data, ctx) => {
    const invoiceIds = data.allocations.map((item) =>
      item.invoiceId.toLowerCase(),
    );

    if (new Set(invoiceIds).size !== invoiceIds.length) {
      ctx.addIssue({
        code: "custom",
        path: ["allocations"],
        message: "Each invoice can only appear once per payment.",
      });
    }

    const allocatedAmount = data.allocations.reduce(
      (sum, item) => sum + item.amount,
      0,
    );

    if (allocatedAmount > data.amount + 1e-7) {
      ctx.addIssue({
        code: "custom",
        path: ["allocations"],
        message: "Allocations cannot exceed the payment amount.",
      });
    }
  });

export const listVendorPaymentsQuerySchema = paginationSchema.extend({
  vendorId: objectIdSchema.optional(),
  status: z.enum(["RECORDED", "VOID"]).optional(),
});

export const invoicePaymentsParamsSchema = z.object({
  invoiceId: objectIdSchema,
});

export const paymentParamsSchema = z.object({
  paymentId: objectIdSchema,
});

export const listInvoicePaymentsQuerySchema = paginationSchema;

export const voidVendorPaymentSchema = z
  .object({
    reason: z.string().trim().min(1).max(1000),
  })
  .strict();
