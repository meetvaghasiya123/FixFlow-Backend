import mongoose from "mongoose";

const purchaseOrderLineSchema = new mongoose.Schema(
  {
    item: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "InventoryItem",
      required: true,
      immutable: true,
    },

    sku: {
      type: String,
      required: true,
      trim: true,
      maxlength: 64,
      immutable: true,
    },

    itemName: {
      type: String,
      required: true,
      trim: true,
      maxlength: 160,
      immutable: true,
    },

    unit: {
      type: String,
      required: true,
      maxlength: 20,
      immutable: true,
    },

    orderedQuantity: {
      type: Number,
      required: true,
      min: 0.001,
      immutable: true,
    },

    receivedQuantity: {
      type: Number,
      required: true,
      min: 0,
      default: 0,
    },

    unitCost: {
      type: Number,
      required: true,
      min: 0,
      immutable: true,
    },

    lineTotal: {
      type: Number,
      required: true,
      min: 0,
      immutable: true,
    },
  },
  { _id: true },
);

const purchaseOrderSchema = new mongoose.Schema(
  {
    company: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Company",
      required: true,
      immutable: true,
    },

    orderNumber: {
      type: String,
      required: true,
      immutable: true,
      trim: true,
    },

    vendor: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Vendor",
      required: true,
      immutable: true,
    },

    items: {
      type: [purchaseOrderLineSchema],
      required: true,
      validate: {
        validator: (items) => Array.isArray(items) && items.length > 0,
        message: "A purchase order must contain at least one item.",
      },
    },

    currency: {
      type: String,
      required: true,
      uppercase: true,
      trim: true,
      minlength: 3,
      maxlength: 3,
      default: "INR",
      immutable: true,
    },

    subtotal: {
      type: Number,
      required: true,
      min: 0,
      immutable: true,
    },

    taxAmount: {
      type: Number,
      required: true,
      min: 0,
      default: 0,
      immutable: true,
    },

    shippingAmount: {
      type: Number,
      required: true,
      min: 0,
      default: 0,
      immutable: true,
    },

    totalAmount: {
      type: Number,
      required: true,
      min: 0,
      immutable: true,
    },

    status: {
      type: String,
      enum: [
        "DRAFT",
        "SUBMITTED",
        "APPROVED",
        "ORDERED",
        "PARTIALLY_RECEIVED",
        "RECEIVED",
        "CANCELLED",
      ],
      default: "DRAFT",
      required: true,
    },

    expectedDeliveryAt: {
      type: Date,
      default: undefined,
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

    submittedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      default: undefined,
    },

    submittedAt: {
      type: Date,
      default: undefined,
    },

    approvedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      default: undefined,
    },

    approvedAt: {
      type: Date,
      default: undefined,
    },

    orderedAt: {
      type: Date,
      default: undefined,
    },

    receivedAt: {
      type: Date,
      default: undefined,
    },

    cancelledBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      default: undefined,
    },

    cancelledAt: {
      type: Date,
      default: undefined,
    },

    cancellationReason: {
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

purchaseOrderSchema.index(
  { company: 1, orderNumber: 1 },
  { unique: true, name: "unique_company_purchase_order_number" },
);

purchaseOrderSchema.index(
  { company: 1, status: 1, createdAt: -1 },
  { name: "company_purchase_order_status_date" },
);

purchaseOrderSchema.index(
  { company: 1, vendor: 1, createdAt: -1 },
  { name: "company_vendor_purchase_orders" },
);

purchaseOrderSchema.index(
  { company: 1, expectedDeliveryAt: 1, status: 1 },
  { name: "company_expected_purchase_deliveries" },
);

const PurchaseOrder =
  mongoose.models.PurchaseOrder ||
  mongoose.model("PurchaseOrder", purchaseOrderSchema);

export default PurchaseOrder;
