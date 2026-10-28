import mongoose from "mongoose";

const ticketSchema = new mongoose.Schema(
  {
    company: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Company",
      required: true,
      immutable: true,
    },

    // Allocated by the ticket-number service, never by the client.
    ticketNumber: {
      type: Number,
      required: true,
      immutable: true,
      min: 1,
    },

    // Customer/contact associated with the maintenance issue.
    customer: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Customer",
      required: true,
      immutable: true,
    },

    // Authenticated user who submitted the ticket.
    requester: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
      immutable: true,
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

    category: {
      type: String,
      required: true,
      trim: true,
      maxlength: 80,
      default: "GENERAL",
    },

    priority: {
      type: String,
      enum: ["LOW", "MEDIUM", "HIGH", "URGENT"],
      required: true,
      default: "MEDIUM",
    },

    status: {
      type: String,
      enum: [
        "NEW",
        "TRIAGED",
        "IN_PROGRESS",
        "ON_HOLD",
        "RESOLVED",
        "CLOSED",
        "CANCELLED",
      ],
      required: true,
      default: "NEW",
    },

    assignedTo: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      default: undefined,
    },

    resolutionSummary: {
      type: String,
      trim: true,
      maxlength: 5000,
      default: undefined,
    },

    resolvedAt: {
      type: Date,
      default: undefined,
    },

    closedAt: {
      type: Date,
      default: undefined,
    },
  },
  {
    timestamps: true,
    versionKey: false,
  },
);

// Ticket numbers are unique within each company.
ticketSchema.index(
  { company: 1, ticketNumber: 1 },
  { unique: true, name: "unique_company_ticket_number" },
);

// Common company-scoped queries.
ticketSchema.index(
  { company: 1, status: 1, createdAt: -1 },
  { name: "company_status_createdAt" },
);

ticketSchema.index(
  { company: 1, priority: 1, createdAt: -1 },
  { name: "company_priority_createdAt" },
);

ticketSchema.index(
  { company: 1, requester: 1, createdAt: -1 },
  { name: "company_requester_createdAt" },
);

ticketSchema.index(
  { company: 1, assignedTo: 1, status: 1 },
  { name: "company_assignee_status" },
);

const Ticket = mongoose.model("Ticket", ticketSchema);

export default Ticket;
