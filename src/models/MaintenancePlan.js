import mongoose from "mongoose";

const maintenancePlanSchema = new mongoose.Schema(
  {
    // Company that owns this maintenance plan.
    company: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Company",
      required: true,
      immutable: true,
    },

    // Asset that requires recurring maintenance.
    asset: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Asset",
      required: true,
      immutable: true,
    },

    name: {
      type: String,
      required: true,
      trim: true,
      minlength: 3,
      maxlength: 160,
    },

    description: {
      type: String,
      trim: true,
      maxlength: 5000,
      default: undefined,
    },

    maintenanceInstructions: {
      type: String,
      required: true,
      trim: true,
      minlength: 10,
      maxlength: 10000,
    },

    priority: {
      type: String,
      enum: ["LOW", "MEDIUM", "HIGH", "URGENT"],
      required: true,
      default: "MEDIUM",
    },

    // Recurrence configuration.
    frequency: {
      type: String,
      enum: ["DAILY", "WEEKLY", "MONTHLY", "YEARLY"],
      required: true,
    },

    // Example: every 2 weeks or every 3 months.
    interval: {
      type: Number,
      required: true,
      min: 1,
      max: 365,
      default: 1,
      validate: {
        validator: Number.isSafeInteger,
        message: "Maintenance interval must be a whole number.",
      },
    },

    // First intended maintenance occurrence.
    startsAt: {
      type: Date,
      required: true,
    },

    // Scheduler-controlled next occurrence.
    nextDueAt: {
      type: Date,
      required: true,
    },

    // Optional final date on which maintenance may be scheduled.
    endsAt: {
      type: Date,
      default: undefined,
    },

    // Optional default technician for generated work orders.
    assignedTo: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      default: undefined,
    },

    estimatedDurationMinutes: {
      type: Number,
      min: 1,
      max: 100000,
      default: undefined,
      validate: {
        validator: (value) =>
          value === undefined || Number.isSafeInteger(value),
        message: "Estimated duration must be a whole number of minutes.",
      },
    },

    status: {
      type: String,
      enum: ["ACTIVE", "PAUSED", "ARCHIVED"],
      required: true,
      default: "ACTIVE",
    },

    // Scheduler bookkeeping.
    lastGeneratedAt: {
      type: Date,
      default: undefined,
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
      default: undefined,
    },
  },
  {
    timestamps: true,
    versionKey: false,
    strict: "throw",
  },
);

// Efficient queries for due maintenance plans.
maintenancePlanSchema.index(
  { company: 1, status: 1, nextDueAt: 1 },
  { name: "company_status_nextDueAt" },
);

// Efficient asset-specific maintenance history.
maintenancePlanSchema.index(
  { company: 1, asset: 1, status: 1 },
  { name: "company_asset_status" },
);

const MaintenancePlan = mongoose.model(
  "MaintenancePlan",
  maintenancePlanSchema,
);

export default MaintenancePlan;

// import mongoose from "mongoose";

// const maintenancePlanSchema = new mongoose.Schema(
//   {
//     company: {
//       type: mongoose.Schema.Types.ObjectId,
//       ref: "Company",
//       required: true,
//       immutable: true,
//     },
//     asset: {
//       type: mongoose.Schema.Types.ObjectId,
//       ref: "Asset",
//       required: true,
//       immutable: true,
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
//       maxlength: 5000,
//       default: undefined,
//     },
//     instructions: {
//       type: String,
//       trim: true,
//       maxlength: 5000,
//       default: undefined,
//     },
//     frequency: {
//       type: String,
//       enum: ["DAILY", "WEEKLY", "MONTHLY"],
//       required: true,
//     },
//     interval: {
//       type: Number,
//       required: true,
//       min: 1,
//       max: 365,
//       default: 1,
//     },
//     startAt: {
//       type: Date,
//       required: true,
//     },
//     nextRunAt: {
//       type: Date,
//       required: true,
//     },
//     endAt: {
//       type: Date,
//       default: undefined,
//     },
//     lastRunAt: {
//       type: Date,
//       default: undefined,
//     },
//     priority: {
//       type: String,
//       enum: ["LOW", "MEDIUM", "HIGH", "URGENT"],
//       required: true,
//       default: "MEDIUM",
//     },
//     assignedTo: {
//       type: mongoose.Schema.Types.ObjectId,
//       ref: "User",
//       default: undefined,
//     },
//     status: {
//       type: String,
//       enum: ["ACTIVE", "PAUSED", "COMPLETED", "ARCHIVED"],
//       required: true,
//       default: "ACTIVE",
//     },
//     createdBy: {
//       type: mongoose.Schema.Types.ObjectId,
//       ref: "User",
//       required: true,
//       immutable: true,
//     },
//   },
//   {
//     timestamps: true,
//     versionKey: false,
//   },
// );

// maintenancePlanSchema.index(
//   { company: 1, status: 1, nextRunAt: 1 },
//   { name: "company_status_nextRunAt" },
// );

// maintenancePlanSchema.index(
//   { company: 1, asset: 1, createdAt: -1 },
//   { name: "company_asset_plans" },
// );

// const MaintenancePlan = mongoose.model(
//   "MaintenancePlan",
//   maintenancePlanSchema,
// );

// export default MaintenancePlan;
