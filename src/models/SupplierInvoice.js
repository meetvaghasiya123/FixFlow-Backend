import mongoose from "mongoose";

const supplierInvoiceLineSchema = new mongoose.Schema(
  {
    purchaseOrderLineId: {
      type: mongoose.Schema.Types.ObjectId,
      required: true,
    },
    item: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "InventoryItem",
      required: true,
    },
    sku: {
      type: String,
      required: true,
      trim: true,
      maxlength: 64,
    },
    itemName: {
      type: String,
      required: true,
      trim: true,
      maxlength: 160,
    },
    quantity: {
      type: Number,
      required: true,
      min: 0.001,
    },
    unitCost: {
      type: Number,
      required: true,
      min: 0,
    },
    lineTotal: {
      type: Number,
      required: true,
      min: 0,
    },
  },
  { _id: false },
);

const supplierInvoiceSchema = new mongoose.Schema(
  {
    company: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Company",
      required: true,
      immutable: true,
      index: true,
    },

    vendor: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Vendor",
      required: true,
    },

    purchaseOrder: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "PurchaseOrder",
      required: true,
    },

    invoiceNumber: {
      type: String,
      required: true,
      trim: true,
      uppercase: true,
      maxlength: 100,
    },

    currency: {
      type: String,
      required: true,
      uppercase: true,
      trim: true,
      minlength: 3,
      maxlength: 3,
      default: "INR",
    },

    invoiceDate: {
      type: Date,
      required: true,
    },

    dueDate: {
      type: Date,
      required: true,
    },

    lines: {
      type: [supplierInvoiceLineSchema],
      required: true,
      validate: {
        validator: (lines) => Array.isArray(lines) && lines.length > 0,
        message: "An invoice must contain at least one line.",
      },
    },

    subtotal: {
      type: Number,
      required: true,
      min: 0,
    },

    taxAmount: {
      type: Number,
      required: true,
      min: 0,
      default: 0,
    },

    shippingAmount: {
      type: Number,
      required: true,
      min: 0,
      default: 0,
    },

    totalAmount: {
      type: Number,
      required: true,
      min: 0,
    },

    amountPaid: {
      type: Number,
      required: true,
      min: 0,
      default: 0,
    },

    balanceDue: {
      type: Number,
      required: true,
      min: 0,
    },

    status: {
      type: String,
      enum: ["DRAFT", "POSTED", "PARTIALLY_PAID", "PAID", "VOID"],
      default: "DRAFT",
      required: true,
    },

    notes: {
      type: String,
      trim: true,
      maxlength: 3000,
      default: "",
    },

    createdBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
      immutable: true,
    },

    postedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      default: undefined,
    },

    postedAt: {
      type: Date,
      default: undefined,
    },

    paidAt: {
      type: Date,
      default: undefined,
    },

    voidedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      default: undefined,
    },

    voidedAt: {
      type: Date,
      default: undefined,
    },

    voidReason: {
      type: String,
      trim: true,
      maxlength: 1000,
      default: "",
    },

    updatedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
    },
  },
  {
    timestamps: true,
    versionKey: false,
    strict: "throw",
  },
);

supplierInvoiceSchema.index(
  { company: 1, vendor: 1, invoiceNumber: 1 },
  {
    unique: true,
    name: "unique_company_vendor_invoice_number",
  },
);

supplierInvoiceSchema.index(
  { company: 1, status: 1, dueDate: 1 },
  { name: "company_invoice_status_due_date" },
);

supplierInvoiceSchema.index(
  { company: 1, purchaseOrder: 1, createdAt: -1 },
  { name: "company_purchase_order_invoices" },
);

supplierInvoiceSchema.index(
  { company: 1, vendor: 1, invoiceDate: -1 },
  { name: "company_vendor_invoice_date" },
);

const SupplierInvoice =
  mongoose.models.SupplierInvoice ||
  mongoose.model("SupplierInvoice", supplierInvoiceSchema);

export default SupplierInvoice;

// import mongoose from "mongoose";

// const supplierInvoiceLineSchema = new mongoose.Schema(
//   {
//     purchaseOrderLineId: {
//       type: mongoose.Schema.Types.ObjectId,
//       required: true,
//       immutable: true,
//     },
//     item: {
//       type: mongoose.Schema.Types.ObjectId,
//       ref: "InventoryItem",
//       required: true,
//       immutable: true,
//     },
//     sku: {
//       type: String,
//       required: true,
//       trim: true,
//       maxlength: 64,
//       immutable: true,
//     },
//     itemName: {
//       type: String,
//       required: true,
//       trim: true,
//       maxlength: 160,
//       immutable: true,
//     },
//     quantity: {
//       type: Number,
//       required: true,
//       min: 0.001,
//       immutable: true,
//     },
//     unitCost: {
//       type: Number,
//       required: true,
//       min: 0,
//       immutable: true,
//     },
//     lineTotal: {
//       type: Number,
//       required: true,
//       min: 0,
//       immutable: true,
//     },
//   },
//   { _id: false },
// );

// const supplierInvoiceSchema = new mongoose.Schema(
//   {
//     company: {
//       type: mongoose.Schema.Types.ObjectId,
//       ref: "Company",
//       required: true,
//       immutable: true,
//     },
//     vendor: {
//       type: mongoose.Schema.Types.ObjectId,
//       ref: "Vendor",
//       required: true,
//       immutable: true,
//     },
//     purchaseOrder: {
//       type: mongoose.Schema.Types.ObjectId,
//       ref: "PurchaseOrder",
//       required: true,
//       immutable: true,
//     },
//     invoiceNumber: {
//       type: String,
//       required: true,
//       trim: true,
//       maxlength: 100,
//       immutable: true,
//     },
//     currency: {
//       type: String,
//       required: true,
//       uppercase: true,
//       minlength: 3,
//       maxlength: 3,
//       default: "INR",
//       immutable: true,
//     },
//     invoiceDate: {
//       type: Date,
//       required: true,
//       immutable: true,
//     },
//     dueDate: {
//       type: Date,
//       required: true,
//       immutable: true,
//     },
//     lines: {
//       type: [supplierInvoiceLineSchema],
//       required: true,
//       validate: {
//         validator: (lines) => Array.isArray(lines) && lines.length > 0,
//         message: "An invoice must contain at least one line.",
//       },
//     },
//     subtotal: {
//       type: Number,
//       required: true,
//       min: 0,
//       immutable: true,
//     },
//     taxAmount: {
//       type: Number,
//       required: true,
//       min: 0,
//       default: 0,
//       immutable: true,
//     },
//     shippingAmount: {
//       type: Number,
//       required: true,
//       min: 0,
//       default: 0,
//       immutable: true,
//     },
//     totalAmount: {
//       type: Number,
//       required: true,
//       min: 0,
//       immutable: true,
//     },
//     amountPaid: {
//       type: Number,
//       required: true,
//       min: 0,
//       default: 0,
//     },
//     balanceDue: {
//       type: Number,
//       required: true,
//       min: 0,
//     },
//     status: {
//       type: String,
//       enum: ["DRAFT", "POSTED", "PARTIALLY_PAID", "PAID", "VOID"],
//       default: "DRAFT",
//       required: true,
//     },
//     notes: {
//       type: String,
//       trim: true,
//       maxlength: 3000,
//       default: "",
//     },
//     createdBy: {
//       type: mongoose.Schema.Types.ObjectId,
//       ref: "User",
//       required: true,
//       immutable: true,
//     },
//     postedBy: {
//       type: mongoose.Schema.Types.ObjectId,
//       ref: "User",
//       default: undefined,
//     },
//     postedAt: {
//       type: Date,
//       default: undefined,
//     },
//     voidedBy: {
//       type: mongoose.Schema.Types.ObjectId,
//       ref: "User",
//       default: undefined,
//     },
//     voidedAt: {
//       type: Date,
//       default: undefined,
//     },
//     voidReason: {
//       type: String,
//       trim: true,
//       maxlength: 1000,
//       default: "",
//     },
//     updatedBy: {
//       type: mongoose.Schema.Types.ObjectId,
//       ref: "User",
//       required: true,
//     },
//   },
//   {
//     timestamps: true,
//     versionKey: false,
//     strict: "throw",
//   },
// );

// supplierInvoiceSchema.index(
//   { company: 1, vendor: 1, invoiceNumber: 1 },
//   { unique: true, name: "unique_company_vendor_invoice_number" },
// );

// supplierInvoiceSchema.index(
//   { company: 1, status: 1, dueDate: 1 },
//   { name: "company_invoice_status_due_date" },
// );

// supplierInvoiceSchema.index(
//   { company: 1, purchaseOrder: 1, createdAt: -1 },
//   { name: "company_purchase_order_invoices" },
// );

// const SupplierInvoice =
//   mongoose.models.SupplierInvoice ||
//   mongoose.model("SupplierInvoice", supplierInvoiceSchema);

// export default SupplierInvoice;
