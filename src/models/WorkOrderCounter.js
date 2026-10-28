import mongoose from "mongoose";

const workOrderCounterSchema = new mongoose.Schema(
  {
    company: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Company",
      required: true,
      immutable: true,
    },

    sequence: {
      type: Number,
      required: true,
      default: 0,
      min: 0,
    },
  },
  {
    timestamps: true,
    versionKey: false,
  },
);

// Only one counter document per company.
workOrderCounterSchema.index(
  { company: 1 },
  {
    unique: true,
    name: "unique_work_order_counter_company",
  },
);

const WorkOrderCounter = mongoose.model(
  "WorkOrderCounter",
  workOrderCounterSchema,
);

export default WorkOrderCounter;
