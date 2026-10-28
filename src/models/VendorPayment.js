import mongoose from "mongoose";

const { Schema } = mongoose;

const paymentAllocationSchema = new Schema(
  {
    invoice: {
      type: Schema.Types.ObjectId,
      ref: "SupplierInvoice",
      required: true,
      immutable: true,
    },
    amount: {
      type: Number,
      required: true,
      min: 0.01,
      immutable: true,
    },
  },
  {
    _id: false,
    strict: "throw",
  },
);

const vendorPaymentSchema = new Schema(
  {
    company: {
      type: Schema.Types.ObjectId,
      ref: "Company",
      required: true,
      immutable: true,
      index: true,
    },

    paymentNumber: {
      type: String,
      required: true,
      trim: true,
      uppercase: true,
      maxlength: 100,
      immutable: true,
    },

    vendor: {
      type: Schema.Types.ObjectId,
      ref: "Vendor",
      required: true,
      immutable: true,
    },

    amount: {
      type: Number,
      required: true,
      min: 0.01,
      immutable: true,
    },

    currency: {
      type: String,
      required: true,
      uppercase: true,
      trim: true,
      minlength: 3,
      maxlength: 3,
      immutable: true,
    },

    method: {
      type: String,
      enum: ["BANK_TRANSFER", "UPI", "CHEQUE", "CASH", "CARD", "OTHER"],
      required: true,
      immutable: true,
    },

    reference: {
      type: String,
      trim: true,
      maxlength: 160,
      default: "",
      immutable: true,
    },

    paidAt: {
      type: Date,
      required: true,
      immutable: true,
    },

    allocations: {
      type: [paymentAllocationSchema],
      required: true,
      validate: {
        validator(allocations) {
          if (!Array.isArray(allocations)) return false;

          const invoiceIds = allocations.map((allocation) =>
            String(allocation.invoice),
          );

          return (
            invoiceIds.length > 0 &&
            invoiceIds.every(Boolean) &&
            new Set(invoiceIds).size === invoiceIds.length
          );
        },
        message:
          "A payment must allocate to at least one unique supplier invoice.",
      },
      immutable: true,
    },

    notes: {
      type: String,
      trim: true,
      maxlength: 2000,
      default: "",
      immutable: true,
    },

    status: {
      type: String,
      enum: ["RECORDED", "VOID"],
      default: "RECORDED",
      required: true,
    },

    recordedBy: {
      type: Schema.Types.ObjectId,
      ref: "User",
      required: true,
      immutable: true,
    },

    voidedBy: {
      type: Schema.Types.ObjectId,
      ref: "User",
      default: null,
    },

    voidedAt: {
      type: Date,
      default: null,
    },

    voidReason: {
      type: String,
      trim: true,
      maxlength: 1000,
      default: "",
    },
  },
  {
    timestamps: { createdAt: true, updatedAt: false },
    versionKey: false,
    strict: "throw",
  },
);

vendorPaymentSchema.index(
  { company: 1, paymentNumber: 1 },
  {
    unique: true,
    name: "unique_company_vendor_payment_number",
  },
);

vendorPaymentSchema.index(
  { company: 1, vendor: 1, paidAt: -1 },
  { name: "company_vendor_payment_history" },
);

vendorPaymentSchema.index(
  { company: 1, "allocations.invoice": 1, createdAt: -1 },
  { name: "company_invoice_payment_history" },
);

const VendorPayment =
  mongoose.models.VendorPayment ||
  mongoose.model("VendorPayment", vendorPaymentSchema);

export default VendorPayment;

// import mongoose from "mongoose";

// const vendorPaymentSchema = new mongoose.Schema(
//   {
//     company: {
//       type: mongoose.Schema.Types.ObjectId,
//       ref: "Company",
//       required: true,
//       immutable: true,
//     },
//     paymentNumber: {
//       type: String,
//       required: true,
//       trim: true,
//       immutable: true,
//     },
//     invoice: {
//       type: mongoose.Schema.Types.ObjectId,
//       ref: "SupplierInvoice",
//       required: true,
//       immutable: true,
//     },
//     vendor: {
//       type: mongoose.Schema.Types.ObjectId,
//       ref: "Vendor",
//       required: true,
//       immutable: true,
//     },
//     amount: {
//       type: Number,
//       required: true,
//       min: 0.01,
//       immutable: true,
//     },
//     currency: {
//       type: String,
//       required: true,
//       uppercase: true,
//       minlength: 3,
//       maxlength: 3,
//       immutable: true,
//     },
//     method: {
//       type: String,
//       enum: ["BANK_TRANSFER", "UPI", "CHEQUE", "CASH", "CARD", "OTHER"],
//       required: true,
//       immutable: true,
//     },
//     reference: {
//       type: String,
//       trim: true,
//       maxlength: 160,
//       default: "",
//       immutable: true,
//     },
//     paidAt: {
//       type: Date,
//       required: true,
//       immutable: true,
//     },
//     notes: {
//       type: String,
//       trim: true,
//       maxlength: 2000,
//       default: "",
//       immutable: true,
//     },
//     recordedBy: {
//       type: mongoose.Schema.Types.ObjectId,
//       ref: "User",
//       required: true,
//       immutable: true,
//     },
//   },
//   {
//     timestamps: { createdAt: true, updatedAt: false },
//     versionKey: false,
//     strict: "throw",
//   },
// );

// vendorPaymentSchema.index(
//   { company: 1, paymentNumber: 1 },
//   { unique: true, name: "unique_company_vendor_payment_number" },
// );

// vendorPaymentSchema.index(
//   { company: 1, invoice: 1, createdAt: -1 },
//   { name: "company_invoice_payment_history" },
// );

// vendorPaymentSchema.index(
//   { company: 1, vendor: 1, paidAt: -1 },
//   { name: "company_vendor_payment_history" },
// );

// const VendorPayment =
//   mongoose.models.VendorPayment ||
//   mongoose.model("VendorPayment", vendorPaymentSchema);

// export default VendorPayment;
