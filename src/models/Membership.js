import mongoose from "mongoose";

const membershipSchema = new mongoose.Schema(
  {
    user: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
      immutable: true,
    },

    company: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Company",
      required: true,
      immutable: true,
    },

    role: {
      type: String,
      enum: ["OWNER", "ADMIN", "MANAGER", "TECHNICIAN", "CUSTOMER"],
      required: true,
      default: "CUSTOMER",
    },

    status: {
      type: String,
      enum: ["ACTIVE", "INVITED", "SUSPENDED", "REMOVED"],
      required: true,
      default: "ACTIVE",
    },

    joinedAt: {
      type: Date,
      default: Date.now,
    },
  },
  {
    timestamps: true,
    versionKey: false,
  },
);

// A user can have only one membership record per company.
membershipSchema.index({ user: 1, company: 1 }, { unique: true });

// Efficiently list members of a company.
membershipSchema.index({ company: 1, status: 1, role: 1 });

const Membership = mongoose.model("Membership", membershipSchema);

export default Membership;
