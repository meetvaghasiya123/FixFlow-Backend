import mongoose from "mongoose";

const workOrderActivitySchema = new mongoose.Schema(
  {
    company: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Company",
      required: true,
      immutable: true,
    },
    workOrder: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "WorkOrder",
      required: true,
      immutable: true,
    },
    actor: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
      immutable: true,
    },
    type: {
      type: String,
      enum: [
        "COMMENT",
        "WORK_LOG",
        "WORK_ORDER_CREATED",
        "STATUS_CHANGED",
        "ASSIGNMENT_CHANGED",
        "ATTACHMENT_UPLOADED",
        "ATTACHMENT_DELETED",
      ],
      required: true,
      immutable: true,
    },
    content: {
      type: String,
      trim: true,
      maxlength: 5000,
      default: undefined,
    },
    visibility: {
      type: String,
      enum: ["INTERNAL", "PUBLIC"],
      required: true,
      default: "INTERNAL",
    },
    laborMinutes: {
      type: Number,
      min: 1,
      max: 1440,
      default: undefined,
    },
    fromValue: {
      type: String,
      maxlength: 200,
      default: undefined,
    },
    toValue: {
      type: String,
      maxlength: 200,
      default: undefined,
    },
    attachment: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "WorkOrderAttachment",
      default: undefined,
    },
  },
  {
    timestamps: true,
    versionKey: false,
  },
);

workOrderActivitySchema.index(
  { company: 1, workOrder: 1, createdAt: -1, _id: -1 },
  { name: "company_workOrder_timeline" },
);

workOrderActivitySchema.index(
  { company: 1, actor: 1, createdAt: -1 },
  { name: "company_actor_activity" },
);

const WorkOrderActivity = mongoose.model(
  "WorkOrderActivity",
  workOrderActivitySchema,
);

export default WorkOrderActivity;
