import mongoose from "mongoose";

const inventoryItemSchema = new mongoose.Schema(
  {
    company: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Company",
      required: true,
      immutable: true,
    },

    sku: {
      type: String,
      required: true,
      trim: true,
      uppercase: true,
      minlength: 2,
      maxlength: 64,
    },

    name: {
      type: String,
      required: true,
      trim: true,
      minlength: 2,
      maxlength: 160,
    },

    description: {
      type: String,
      trim: true,
      maxlength: 3000,
      default: "",
    },

    category: {
      type: String,
      trim: true,
      maxlength: 100,
      default: "General",
    },

    manufacturer: {
      type: String,
      trim: true,
      maxlength: 160,
      default: "",
    },

    unit: {
      type: String,
      required: true,
      enum: ["PIECE", "PACK", "METER", "LITER", "KILOGRAM", "SET", "OTHER"],
      default: "PIECE",
    },

    quantityOnHand: {
      type: Number,
      required: true,
      min: 0,
      default: 0,
      validate: {
        validator(value) {
          return Number.isFinite(value) && Number.isSafeInteger(value * 1000);
        },
        message:
          "Quantity must be finite and support at most three decimal places.",
      },
    },

    reorderLevel: {
      type: Number,
      required: true,
      min: 0,
      default: 0,
      validate: {
        validator(value) {
          return Number.isFinite(value) && Number.isSafeInteger(value * 1000);
        },
        message:
          "Reorder level must be finite and support at most three decimal places.",
      },
    },

    unitCost: {
      type: Number,
      required: true,
      min: 0,
      default: 0,
      validate: {
        validator(value) {
          return (
            Number.isFinite(value) &&
            Number.isSafeInteger(Math.round(value * 100))
          );
        },
        message: "Unit cost must be finite and support two decimal places.",
      },
    },

    storageLocation: {
      type: String,
      trim: true,
      maxlength: 200,
      default: "",
    },

    status: {
      type: String,
      enum: ["ACTIVE", "ARCHIVED"],
      required: true,
      default: "ACTIVE",
    },

    createdBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
      immutable: true,
    },

    updatedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
    },

    archivedAt: {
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

inventoryItemSchema.index(
  { company: 1, sku: 1 },
  {
    unique: true,
    name: "unique_company_inventory_sku",
  },
);

inventoryItemSchema.index(
  { company: 1, status: 1, name: 1 },
  { name: "company_inventory_status_name" },
);

inventoryItemSchema.index(
  { company: 1, status: 1, quantityOnHand: 1, reorderLevel: 1 },
  { name: "company_inventory_stock_levels" },
);

inventoryItemSchema.index(
  { company: 1, category: 1, status: 1 },
  { name: "company_inventory_category_status" },
);

const InventoryItem =
  mongoose.models.InventoryItem ||
  mongoose.model("InventoryItem", inventoryItemSchema);

export default InventoryItem;

// import mongoose from "mongoose";

// const inventoryItemSchema = new mongoose.Schema(
//   {
//     company: {
//       type: mongoose.Schema.Types.ObjectId,
//       ref: "Company",
//       required: true,
//       immutable: true,
//       index: false,
//     },

//     sku: {
//       type: String,
//       required: true,
//       trim: true,
//       uppercase: true,
//       minlength: 2,
//       maxlength: 64,
//     },

//     name: {
//       type: String,
//       required: true,
//       trim: true,
//       minlength: 2,
//       maxlength: 160,
//     },

//     description: {
//       type: String,
//       trim: true,
//       maxlength: 3000,
//       default: "",
//     },

//     category: {
//       type: String,
//       trim: true,
//       maxlength: 100,
//       default: "General",
//     },

//     manufacturer: {
//       type: String,
//       trim: true,
//       maxlength: 160,
//       default: "",
//     },

//     unit: {
//       type: String,
//       required: true,
//       enum: ["PIECE", "PACK", "METER", "LITER", "KILOGRAM", "SET", "OTHER"],
//       default: "PIECE",
//     },

//     quantityOnHand: {
//       type: Number,
//       required: true,
//       min: 0,
//       default: 0,
//     },

//     reorderLevel: {
//       type: Number,
//       required: true,
//       min: 0,
//       default: 0,
//     },

//     unitCost: {
//       type: Number,
//       required: true,
//       min: 0,
//       default: 0,
//     },

//     storageLocation: {
//       type: String,
//       trim: true,
//       maxlength: 200,
//       default: "",
//     },

//     status: {
//       type: String,
//       enum: ["ACTIVE", "ARCHIVED"],
//       default: "ACTIVE",
//       required: true,
//     },

//     createdBy: {
//       type: mongoose.Schema.Types.ObjectId,
//       ref: "User",
//       required: true,
//       immutable: true,
//     },

//     updatedBy: {
//       type: mongoose.Schema.Types.ObjectId,
//       ref: "User",
//       required: true,
//     },

//     archivedAt: {
//       type: Date,
//       default: undefined,
//     },
//   },
//   {
//     timestamps: true,
//     versionKey: false,
//     strict: "throw",
//   },
// );

// inventoryItemSchema.index(
//   { company: 1, sku: 1 },
//   { unique: true, name: "unique_company_inventory_sku" },
// );

// inventoryItemSchema.index(
//   { company: 1, status: 1, name: 1 },
//   { name: "company_inventory_status_name" },
// );

// inventoryItemSchema.index(
//   { company: 1, status: 1, quantityOnHand: 1, reorderLevel: 1 },
//   { name: "company_inventory_stock_levels" },
// );

// const InventoryItem =
//   mongoose.models.InventoryItem ||
//   mongoose.model("InventoryItem", inventoryItemSchema);

// export default InventoryItem;
