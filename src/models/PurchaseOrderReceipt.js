import mongoose from "mongoose";

const receiptLineSchema = new mongoose.Schema(
  {
    purchaseOrderLineId: {
      type: mongoose.Schema.Types.ObjectId,
      required: true,
      immutable: true,
    },

    item: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "InventoryItem",
      required: true,
      immutable: true,
    },

    quantityReceived: {
      type: Number,
      required: true,
      min: 0.001,
      immutable: true,
    },
  },
  { _id: false },
);

const purchaseOrderReceiptSchema = new mongoose.Schema(
  {
    company: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Company",
      required: true,
      immutable: true,
    },

    purchaseOrder: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "PurchaseOrder",
      required: true,
      immutable: true,
    },

    receiptNumber: {
      type: String,
      required: true,
      trim: true,
      maxlength: 100,
      immutable: true,
    },

    lines: {
      type: [receiptLineSchema],
      required: true,
      validate: {
        validator: (lines) => Array.isArray(lines) && lines.length > 0,
        message: "A receipt must contain at least one line.",
      },
    },

    deliveryReference: {
      type: String,
      trim: true,
      maxlength: 160,
      default: "",
      immutable: true,
    },

    notes: {
      type: String,
      trim: true,
      maxlength: 2000,
      default: "",
      immutable: true,
    },

    receivedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
      immutable: true,
    },
  },
  {
    timestamps: { createdAt: true, updatedAt: false },
    versionKey: false,
    strict: "throw",
  },
);

purchaseOrderReceiptSchema.index(
  { company: 1, receiptNumber: 1 },
  { unique: true, name: "unique_company_receipt_number" },
);

purchaseOrderReceiptSchema.index(
  { company: 1, purchaseOrder: 1, createdAt: -1 },
  { name: "company_purchase_order_receipts" },
);

const PurchaseOrderReceipt =
  mongoose.models.PurchaseOrderReceipt ||
  mongoose.model("PurchaseOrderReceipt", purchaseOrderReceiptSchema);

export default PurchaseOrderReceipt;
