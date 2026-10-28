import mongoose from "mongoose";

const purchaseOrderCounterSchema = new mongoose.Schema(
  {
    company: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Company",
      required: true,
    },

    sequence: {
      type: Number,
      required: true,
      min: 0,
      default: 0,
    },
  },
  {
    timestamps: false,
    versionKey: false,
  },
);

purchaseOrderCounterSchema.index(
  { company: 1 },
  { unique: true, name: "unique_company_purchase_order_counter" },
);

const PurchaseOrderCounter =
  mongoose.models.PurchaseOrderCounter ||
  mongoose.model("PurchaseOrderCounter", purchaseOrderCounterSchema);

export default PurchaseOrderCounter;
