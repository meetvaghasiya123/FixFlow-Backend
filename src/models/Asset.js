import mongoose from "mongoose";

const assetSchema = new mongoose.Schema(
  {
    company: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Company",
      required: true,
      immutable: true,
    },

    assetCode: {
      type: String,
      required: true,
      trim: true,
      uppercase: true,
      minlength: 2,
      maxlength: 50,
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
      maxlength: 5000,
      default: undefined,
    },

    category: {
      type: String,
      required: true,
      trim: true,
      maxlength: 80,
    },

    serialNumber: {
      type: String,
      trim: true,
      maxlength: 120,
      default: undefined,
    },

    manufacturer: {
      type: String,
      trim: true,
      maxlength: 120,
      default: undefined,
    },

    modelNumber: {
      type: String,
      trim: true,
      maxlength: 120,
      default: undefined,
    },

    location: {
      type: String,
      trim: true,
      maxlength: 200,
      default: undefined,
    },

    purchaseDate: {
      type: Date,
      default: undefined,
    },

    warrantyExpiryDate: {
      type: Date,
      default: undefined,
    },

    status: {
      type: String,
      enum: ["ACTIVE", "UNDER_MAINTENANCE", "RETIRED", "ARCHIVED"],
      required: true,
      default: "ACTIVE",
    },

    notes: {
      type: String,
      trim: true,
      maxlength: 5000,
      default: undefined,
    },

    createdBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
      immutable: true,
    },

    archivedAt: {
      type: Date,
      default: undefined,
    },
  },
  {
    timestamps: true,
    versionKey: false,
  },
);

// Asset codes must be unique within each company.
assetSchema.index(
  { company: 1, assetCode: 1 },
  {
    unique: true,
    name: "unique_company_asset_code",
  },
);

// Prevent duplicate serial numbers within a company when supplied.
assetSchema.index(
  { company: 1, serialNumber: 1 },
  {
    unique: true,
    partialFilterExpression: {
      serialNumber: { $type: "string" },
    },
    name: "unique_company_asset_serial_number",
  },
);

// Company-scoped filtering and listing.
assetSchema.index(
  { company: 1, status: 1, createdAt: -1 },
  { name: "company_status_createdAt" },
);

assetSchema.index(
  { company: 1, category: 1, createdAt: -1 },
  { name: "company_category_createdAt" },
);

const Asset = mongoose.model("Asset", assetSchema);

export default Asset;
