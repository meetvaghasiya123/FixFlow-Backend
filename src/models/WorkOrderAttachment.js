import mongoose from "mongoose";

const MAX_ATTACHMENT_SIZE = 10 * 1024 * 1024;

const workOrderAttachmentSchema = new mongoose.Schema(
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
    uploadedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
      immutable: true,
    },
    storageKey: {
      type: String,
      required: true,
      unique: true,
      select: false,
      immutable: true,
    },
    originalName: {
      type: String,
      required: true,
      trim: true,
      maxlength: 255,
    },
    mimeType: {
      type: String,
      required: true,
      enum: ["application/pdf", "image/jpeg", "image/png", "image/webp"],
    },
    sizeBytes: {
      type: Number,
      required: true,
      min: 1,
      max: MAX_ATTACHMENT_SIZE,
      validate: {
        validator: Number.isSafeInteger,
        message: "Attachment size must be a safe integer.",
      },
    },
    deletedAt: {
      type: Date,
      default: undefined,
    },
    deletedBy: {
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

workOrderAttachmentSchema.index(
  { company: 1, workOrder: 1, createdAt: -1, _id: -1 },
  { name: "company_workOrder_attachments" },
);

const WorkOrderAttachment = mongoose.model(
  "WorkOrderAttachment",
  workOrderAttachmentSchema,
);

export default WorkOrderAttachment;

// import mongoose from "mongoose";

// const workOrderAttachmentSchema = new mongoose.Schema(
//   {
//     company: {
//       type: mongoose.Schema.Types.ObjectId,
//       ref: "Company",
//       required: true,
//       immutable: true,
//     },
//     workOrder: {
//       type: mongoose.Schema.Types.ObjectId,
//       ref: "WorkOrder",
//       required: true,
//       immutable: true,
//     },
//     uploadedBy: {
//       type: mongoose.Schema.Types.ObjectId,
//       ref: "User",
//       required: true,
//       immutable: true,
//     },
//     storageKey: {
//       type: String,
//       required: true,
//       unique: true,
//       select: false,
//       immutable: true,
//     },
//     originalName: {
//       type: String,
//       required: true,
//       trim: true,
//       maxlength: 255,
//     },
//     mimeType: {
//       type: String,
//       required: true,
//       enum: ["application/pdf", "image/jpeg", "image/png", "image/webp"],
//     },
//     sizeBytes: {
//       type: Number,
//       required: true,
//       min: 1,
//       max: 10 * 1024 * 1024,
//     },
//     deletedAt: {
//       type: Date,
//       default: undefined,
//     },
//     deletedBy: {
//       type: mongoose.Schema.Types.ObjectId,
//       ref: "User",
//       default: undefined,
//     },
//   },
//   {
//     timestamps: true,
//     versionKey: false,
//   },
// );

// workOrderAttachmentSchema.index(
//   { company: 1, workOrder: 1, createdAt: -1 },
//   { name: "company_workOrder_attachments" },
// );

// const WorkOrderAttachment = mongoose.model(
//   "WorkOrderAttachment",
//   workOrderAttachmentSchema,
// );

// export default WorkOrderAttachment;
