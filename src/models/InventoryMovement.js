import mongoose from "mongoose";

const inventoryMovementSchema = new mongoose.Schema(
  {
    company: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Company",
      required: true,
      immutable: true,
    },

    item: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "InventoryItem",
      required: true,
      immutable: true,
    },

    type: {
      type: String,
      required: true,
      enum: ["RECEIPT", "ISSUE", "RETURN", "ADJUSTMENT_IN", "ADJUSTMENT_OUT"],
      immutable: true,
    },

    quantity: {
      type: Number,
      required: true,
      min: Number.MIN_VALUE,
      immutable: true,
      validate: {
        validator(value) {
          return (
            Number.isFinite(value) &&
            value > 0 &&
            Number.isSafeInteger(value * 1000)
          );
        },
        message:
          "Movement quantity must be positive, finite, and support at most three decimal places.",
      },
    },

    quantityBefore: {
      type: Number,
      required: true,
      min: 0,
      immutable: true,
      validate: {
        validator(value) {
          return Number.isFinite(value) && Number.isSafeInteger(value * 1000);
        },
        message: "Previous quantity must be finite and valid.",
      },
    },

    quantityAfter: {
      type: Number,
      required: true,
      min: 0,
      immutable: true,
      validate: {
        validator(value) {
          return Number.isFinite(value) && Number.isSafeInteger(value * 1000);
        },
        message: "Resulting quantity must be finite and valid.",
      },
    },

    workOrder: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "WorkOrder",
      default: undefined,
      immutable: true,
    },

    reference: {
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

    performedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
      immutable: true,
    },
  },
  {
    timestamps: {
      createdAt: true,
      updatedAt: false,
    },
    versionKey: false,
    strict: "throw",
  },
);

inventoryMovementSchema.index(
  { company: 1, item: 1, createdAt: -1 },
  { name: "company_item_movement_history" },
);

inventoryMovementSchema.index(
  { company: 1, workOrder: 1, createdAt: -1 },
  { name: "company_work_order_part_history" },
);

inventoryMovementSchema.index(
  { company: 1, type: 1, createdAt: -1 },
  { name: "company_movement_type_history" },
);

const InventoryMovement =
  mongoose.models.InventoryMovement ||
  mongoose.model("InventoryMovement", inventoryMovementSchema);

export default InventoryMovement;

// import mongoose from "mongoose";

// const inventoryMovementSchema = new mongoose.Schema(
//   {
//     company: {
//       type: mongoose.Schema.Types.ObjectId,
//       ref: "Company",
//       required: true,
//       immutable: true,
//     },

//     item: {
//       type: mongoose.Schema.Types.ObjectId,
//       ref: "InventoryItem",
//       required: true,
//       immutable: true,
//     },

//     type: {
//       type: String,
//       required: true,
//       enum: ["RECEIPT", "ISSUE", "RETURN", "ADJUSTMENT_IN", "ADJUSTMENT_OUT"],
//       immutable: true,
//     },

//     quantity: {
//       type: Number,
//       required: true,
//       min: Number.MIN_VALUE,
//       immutable: true,
//     },

//     quantityBefore: {
//       type: Number,
//       required: true,
//       min: 0,
//       immutable: true,
//     },

//     quantityAfter: {
//       type: Number,
//       required: true,
//       min: 0,
//       immutable: true,
//     },

//     workOrder: {
//       type: mongoose.Schema.Types.ObjectId,
//       ref: "WorkOrder",
//       default: undefined,
//       immutable: true,
//     },

//     reference: {
//       type: String,
//       trim: true,
//       maxlength: 160,
//       default: "",
//       immutable: true,
//     },

//     notes: {
//       type: String,
//       trim: true,
//       maxlength: 2000,
//       default: "",
//       immutable: true,
//     },

//     performedBy: {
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

// inventoryMovementSchema.index(
//   { company: 1, item: 1, createdAt: -1 },
//   { name: "company_item_movement_history" },
// );

// inventoryMovementSchema.index(
//   { company: 1, workOrder: 1, createdAt: -1 },
//   { name: "company_work_order_part_history" },
// );

// inventoryMovementSchema.index(
//   { company: 1, type: 1, createdAt: -1 },
//   { name: "company_movement_type_history" },
// );

// const InventoryMovement =
//   mongoose.models.InventoryMovement ||
//   mongoose.model("InventoryMovement", inventoryMovementSchema);

// export default InventoryMovement;
