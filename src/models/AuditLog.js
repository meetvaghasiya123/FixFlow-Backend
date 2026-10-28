import mongoose from "mongoose";

const { Schema } = mongoose;

const auditLogSchema = new Schema(
  {
    company: {
      type: Schema.Types.ObjectId,
      ref: "Company",
      default: undefined,
      immutable: true,
    },

    actor: {
      type: Schema.Types.ObjectId,
      ref: "User",
      default: undefined,
      immutable: true,
    },

    actorType: {
      type: String,
      enum: ["USER", "SYSTEM", "ANONYMOUS"],
      default: "USER",
      required: true,
      immutable: true,
    },

    action: {
      type: String,
      required: true,
      trim: true,
      uppercase: true,
      minlength: 2,
      maxlength: 120,
      immutable: true,
    },

    entityType: {
      type: String,
      trim: true,
      uppercase: true,
      maxlength: 100,
      default: undefined,
      immutable: true,
    },

    entityId: {
      type: String,
      trim: true,
      maxlength: 100,
      default: undefined,
      immutable: true,
    },

    outcome: {
      type: String,
      enum: ["SUCCESS", "FAILURE", "DENIED"],
      default: "SUCCESS",
      required: true,
      immutable: true,
    },

    requestId: {
      type: String,
      trim: true,
      maxlength: 150,
      default: undefined,
      immutable: true,
    },

    ipAddress: {
      type: String,
      trim: true,
      maxlength: 100,
      default: undefined,
      immutable: true,
    },

    userAgent: {
      type: String,
      trim: true,
      maxlength: 500,
      default: undefined,
      immutable: true,
    },

    metadata: {
      type: Schema.Types.Mixed,
      default: undefined,
      immutable: true,
      validate: {
        validator(value) {
          if (value === undefined || value === null) {
            return true;
          }

          if (typeof value !== "object" || Array.isArray(value)) {
            return false;
          }

          try {
            return Buffer.byteLength(JSON.stringify(value), "utf8") <= 10_000;
          } catch {
            return false;
          }
        },
        message:
          "Audit metadata must be a JSON-serializable object of at most 10 KB.",
      },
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

// Company audit history.
auditLogSchema.index(
  { company: 1, createdAt: -1 },
  { name: "company_audit_history" },
);

// Filter company audit history by action.
auditLogSchema.index(
  { company: 1, action: 1, createdAt: -1 },
  { name: "company_audit_action_history" },
);

// Inspect the history of a particular entity.
auditLogSchema.index(
  { company: 1, entityType: 1, entityId: 1, createdAt: -1 },
  { name: "company_entity_audit_history" },
);

// Review activity associated with a user.
auditLogSchema.index(
  { actor: 1, createdAt: -1 },
  { name: "actor_audit_history" },
);

const AuditLog =
  mongoose.models.AuditLog || mongoose.model("AuditLog", auditLogSchema);

export default AuditLog;
