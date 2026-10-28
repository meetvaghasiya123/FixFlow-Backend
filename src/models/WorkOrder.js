import mongoose from "mongoose";

const workOrderSchema = new mongoose.Schema(
  {
    // Company that owns this work order.
    // This field is immutable to prevent tenant reassignment.
    company: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Company",
      required: true,
      immutable: true,
    },

    // Ticket associated with this maintenance work.
    // ticket: {
    //   type: mongoose.Schema.Types.ObjectId,
    //   ref: "Ticket",
    //   required: true,
    //   immutable: true,
    // },

    // // Unique, sequential work-order number within a company.
    // workOrderNumber: {
    //   type: Number,
    //   required: true,
    //   immutable: true,
    //   min: 1,
    // },

    ticket: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Ticket",
      required: false,
      immutable: true,
      default: undefined,
    },

    workOrderNumber: {
      type: Number,
      required: true,
      immutable: true,
      min: 1,
    },

    // User who created the work order.
    createdBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
      immutable: true,
    },

    // Technician responsible for performing the work.
    assignedTo: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      default: undefined,
    },

    title: {
      type: String,
      required: true,
      trim: true,
      minlength: 5,
      maxlength: 160,
    },

    description: {
      type: String,
      required: true,
      trim: true,
      minlength: 10,
      maxlength: 10000,
    },

    status: {
      type: String,
      enum: [
        "OPEN",
        "ASSIGNED",
        "IN_PROGRESS",
        "ON_HOLD",
        "COMPLETED",
        "CANCELLED",
      ],
      required: true,
      default: "OPEN",
    },

    priority: {
      type: String,
      enum: ["LOW", "MEDIUM", "HIGH", "URGENT"],
      required: true,
      default: "MEDIUM",
    },

    scheduledStartAt: {
      type: Date,
      default: undefined,
    },

    scheduledEndAt: {
      type: Date,
      default: undefined,
    },

    startedAt: {
      type: Date,
      default: undefined,
    },

    completedAt: {
      type: Date,
      default: undefined,
    },

    // Technician's description of the work performed.
    workPerformed: {
      type: String,
      trim: true,
      maxlength: 10000,
      default: undefined,
    },

    // Optional follow-up recommendations.
    recommendations: {
      type: String,
      trim: true,
      maxlength: 5000,
      default: undefined,
    },

    // Actual labor time, measured in minutes.
    laborMinutes: {
      type: Number,
      min: 0,
      max: 100000,
      default: undefined,
    },

    asset: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Asset",
      default: undefined,
      immutable: true,
    },

    maintenancePlan: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "MaintenancePlan",
      default: undefined,
      immutable: true,
    },

    scheduledFor: {
      type: Date,
      default: undefined,
      immutable: true,
    },
  },
  {
    timestamps: true,
    versionKey: false,
  },
);

// A work-order number must be unique within its company.
workOrderSchema.index(
  { company: 1, workOrderNumber: 1 },
  {
    unique: true,
    name: "unique_company_work_order_number",
  },
);

// Efficient company-scoped listing and status filtering.
workOrderSchema.index(
  { company: 1, status: 1, createdAt: -1 },
  { name: "company_status_createdAt" },
);

// Efficient technician workload queries.
workOrderSchema.index(
  { company: 1, assignedTo: 1, status: 1 },
  { name: "company_assignee_status" },
);

// Efficient lookup of work orders associated with a ticket.
workOrderSchema.index(
  { company: 1, ticket: 1, createdAt: -1 },
  { name: "company_ticket_createdAt" },
);

workOrderSchema.index(
  {
    company: 1,
    maintenancePlan: 1,
    scheduledFor: 1,
  },
  {
    unique: true,
    partialFilterExpression: {
      maintenancePlan: { $type: "objectId" },
      scheduledFor: { $type: "date" },
    },
    name: "unique_maintenance_plan_occurrence",
  },
);

workOrderSchema.index(
  { company: 1, asset: 1, createdAt: -1 },
  { name: "company_asset_work_orders" },
);

const WorkOrder = mongoose.model("WorkOrder", workOrderSchema);

export default WorkOrder;
