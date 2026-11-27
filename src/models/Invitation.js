import mongoose from "mongoose";

const invitationSchema = new mongoose.Schema(
  {
    company: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Company",
      required: true,
      immutable: true,
    },

    email: {
      type: String,
      required: true,
      trim: true,
      lowercase: true,
      maxlength: 254,
    },

    role: {
      type: String,
      enum: ["ADMIN", "MANAGER", "TECHNICIAN", "CUSTOMER"],
      required: true,
    },

    invitedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
      immutable: true,
    },

    tokenHash: {
      type: String,
      required: true,
      select: false,
    },

    // Used only when inviting a new FixFlow account.
    // The plaintext temporary password is never stored.
    temporaryPasswordHash: {
      type: String,
      default: null,
      select: false,
    },

    // Temporary password validity period.
    temporaryPasswordExpiresAt: {
      type: Date,
      default: null,
      select: false,
    },

    expiresAt: {
      type: Date,
      required: true,
    },

    status: {
      type: String,
      enum: ["PENDING", "ACCEPTED", "REVOKED", "EXPIRED"],
      default: "PENDING",
      required: true,
    },

    acceptedAt: {
      type: Date,
      default: null,
    },

    revokedAt: {
      type: Date,
      default: null,
    },
  },
  {
    timestamps: true,
    versionKey: false,
  },
);

// Find invitations belonging to a company.
invitationSchema.index({
  company: 1,
  status: 1,
  createdAt: -1,
});

// Prevent duplicate pending invitations for the same
// email within the same company.
invitationSchema.index(
  { company: 1, email: 1 },
  {
    unique: true,
    partialFilterExpression: {
      status: "PENDING",
    },
  },
);

// Support expiration cleanup.
invitationSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

const Invitation = mongoose.model("Invitation", invitationSchema);

export default Invitation;
