import mongoose from "mongoose";

const ticketCounterSchema = new mongoose.Schema(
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

ticketCounterSchema.index(
  { company: 1 },
  { unique: true, name: "unique_ticket_counter_company" },
);

const TicketCounter = mongoose.model("TicketCounter", ticketCounterSchema);

export default TicketCounter;
