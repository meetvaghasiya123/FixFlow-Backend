import mongoose from "mongoose";

const customerSchema = new mongoose.Schema(
  {
    company: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Company",
      required: true,
      immutable: true,
      index: false,
    },

    name: {
      type: String,
      required: true,
      trim: true,
      minlength: 2,
      maxlength: 120,
    },

    email: {
      type: String,
      trim: true,
      lowercase: true,
      maxlength: 254,
      default: undefined,
    },

    phone: {
      type: String,
      trim: true,
      maxlength: 30,
      default: undefined,
    },

    organization: {
      type: String,
      trim: true,
      maxlength: 120,
      default: undefined,
    },

    address: {
      type: String,
      trim: true,
      maxlength: 500,
      default: undefined,
    },

    notes: {
      type: String,
      trim: true,
      maxlength: 2000,
      default: undefined,
    },

    status: {
      type: String,
      enum: ["ACTIVE", "ARCHIVED"],
      default: "ACTIVE",
      required: true,
    },

    createdBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
      immutable: true,
    },

    // Optional login account associated with this customer record.
    // Set this only through an authorized account-linking workflow.
    linkedUser: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      default: undefined,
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

// Company-scoped listing and filtering.
customerSchema.index({
  company: 1,
  status: 1,
  createdAt: -1,
});

// Support company-scoped name searches and sorting.
customerSchema.index({
  company: 1,
  name: 1,
});

customerSchema.index(
  { company: 1, linkedUser: 1 },
  {
    unique: true,
    partialFilterExpression: {
      linkedUser: { $type: "objectId" },
    },
    name: "unique_company_customer_linked_user",
  },
);

const Customer = mongoose.model("Customer", customerSchema);

export default Customer;
