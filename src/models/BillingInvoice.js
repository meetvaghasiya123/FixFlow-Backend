import mongoose from "mongoose";

const billingInvoiceSchema = new mongoose.Schema(
  {
    company: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Company",
      required: true,
      immutable: true,
    },

    subscription: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "CompanySubscription",
      required: true,
      immutable: true,
    },

    // Snapshot of the plan purchased for this invoice.
    // Existing invoices must be migrated before making this required.
    plan: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "SubscriptionPlan",
      required: true,
      immutable: true,
    },

    invoiceNumber: {
      type: String,
      required: true,
      trim: true,
      immutable: true,
      maxlength: 100,
    },

    providerPaymentId: {
      type: String,
      trim: true,
      maxlength: 200,
      default: undefined,
    },
    providerOrderId: {
      type: String,
      trim: true,
      default: undefined,
      immutable: true,
      maxlength: 100,
    },

    planName: {
      type: String,
      required: true,
      trim: true,
      immutable: true,
      maxlength: 150,
    },

    amountPaise: {
      type: Number,
      required: true,
      min: 0,
      immutable: true,
      validate: {
        validator: Number.isSafeInteger,
        message: "Invoice amount must be a safe integer in paise.",
      },
    },

    currency: {
      type: String,
      enum: ["INR"],
      required: true,
      default: "INR",
      immutable: true,
    },

    status: {
      type: String,
      enum: ["PENDING", "PAID", "FAILED", "REFUNDED"],
      default: "PENDING",
      required: true,
    },

    periodStart: {
      type: Date,
      required: true,
      immutable: true,
    },

    periodEnd: {
      type: Date,
      required: true,
      immutable: true,
      validate: {
        validator(value) {
          return (
            !this.periodStart || value.getTime() > this.periodStart.getTime()
          );
        },
        message: "Invoice period end must be after its start.",
      },
    },

    paidAt: {
      type: Date,
      default: undefined,
    },
  },
  {
    timestamps: true,
    versionKey: false,
    strict: "throw",
  },
);

billingInvoiceSchema.index(
  { company: 1, invoiceNumber: 1 },
  {
    unique: true,
    name: "unique_company_invoice_number",
  },
);

billingInvoiceSchema.index(
  { company: 1, createdAt: -1 },
  {
    name: "company_billing_history",
  },
);

billingInvoiceSchema.index(
  { providerPaymentId: 1 },
  {
    unique: true,
    partialFilterExpression: {
      providerPaymentId: { $type: "string" },
    },
    name: "unique_provider_payment_invoice",
  },
);

billingInvoiceSchema.index(
  { providerOrderId: 1 },
  {
    unique: true,
    partialFilterExpression: {
      providerOrderId: { $type: "string" },
    },
    name: "unique_provider_order_invoice",
  },
);

billingInvoiceSchema.pre("validate", function validateInvoicePeriod() {
  if (
    this.periodStart instanceof Date &&
    this.periodEnd instanceof Date &&
    this.periodEnd.getTime() <= this.periodStart.getTime()
  ) {
    this.invalidate("periodEnd", "Invoice period end must be after its start.");
  }
});

const BillingInvoice =
  mongoose.models.BillingInvoice ||
  mongoose.model("BillingInvoice", billingInvoiceSchema);

export default BillingInvoice;

// import mongoose from "mongoose";

// const billingInvoiceSchema = new mongoose.Schema(
//   {
//     company: {
//       type: mongoose.Schema.Types.ObjectId,
//       ref: "Company",
//       required: true,
//       immutable: true,
//     },

//     subscription: {
//       type: mongoose.Schema.Types.ObjectId,
//       ref: "CompanySubscription",
//       required: true,
//       immutable: true,
//     },

//     invoiceNumber: {
//       type: String,
//       required: true,
//       trim: true,
//       immutable: true,
//       maxlength: 100,
//     },

//     providerPaymentId: {
//       type: String,
//       default: undefined,
//       immutable: true,
//     },

//     providerOrderId: {
//       type: String,
//       default: undefined,
//       immutable: true,
//     },

//     planName: {
//       type: String,
//       required: true,
//       immutable: true,
//     },

//     amountPaise: {
//       type: Number,
//       required: true,
//       min: 0,
//       immutable: true,
//     },

//     currency: {
//       type: String,
//       enum: ["INR"],
//       required: true,
//       immutable: true,
//     },

//     status: {
//       type: String,
//       enum: ["PENDING", "PAID", "FAILED", "REFUNDED"],
//       default: "PENDING",
//       required: true,
//     },

//     periodStart: {
//       type: Date,
//       required: true,
//       immutable: true,
//     },

//     periodEnd: {
//       type: Date,
//       required: true,
//       immutable: true,
//     },

//     paidAt: {
//       type: Date,
//       default: undefined,
//     },
//   },
//   {
//     timestamps: true,
//     versionKey: false,
//   },
// );

// billingInvoiceSchema.index(
//   { company: 1, invoiceNumber: 1 },
//   { unique: true, name: "unique_company_invoice_number" },
// );

// billingInvoiceSchema.index(
//   { company: 1, createdAt: -1 },
//   { name: "company_billing_history" },
// );

// billingInvoiceSchema.index(
//   { providerPaymentId: 1 },
//   {
//     unique: true,
//     partialFilterExpression: {
//       providerPaymentId: { $type: "string" },
//     },
//     name: "unique_provider_payment_invoice",
//   },
// );

// billingInvoiceSchema.index(
//   { providerOrderId: 1 },
//   {
//     unique: true,
//     partialFilterExpression: {
//       providerOrderId: { $type: "string" },
//     },
//     name: "unique_provider_order_invoice",
//   },
// );

// const BillingInvoice =
//   mongoose.models.BillingInvoice ||
//   mongoose.model("BillingInvoice", billingInvoiceSchema);

// export default BillingInvoice;
