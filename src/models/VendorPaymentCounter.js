import mongoose from "mongoose";

const vendorPaymentCounterSchema = new mongoose.Schema(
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
      validate: {
        validator(value) {
          return Number.isSafeInteger(value);
        },
        message: "Payment counter sequence must be a safe integer.",
      },
    },
  },
  {
    timestamps: false,
    versionKey: false,
    strict: "throw",
  },
);

vendorPaymentCounterSchema.index(
  { company: 1 },
  {
    unique: true,
    name: "unique_company_vendor_payment_counter",
  },
);

const VendorPaymentCounter =
  mongoose.models.VendorPaymentCounter ||
  mongoose.model("VendorPaymentCounter", vendorPaymentCounterSchema);

export default VendorPaymentCounter;

// import mongoose from "mongoose";

// const vendorPaymentCounterSchema = new mongoose.Schema(
//   {
//     company: {
//       type: mongoose.Schema.Types.ObjectId,
//       ref: "Company",
//       required: true,
//     },
//     sequence: {
//       type: Number,
//       required: true,
//       default: 0,
//       min: 0,
//     },
//   },
//   {
//     timestamps: false,
//     versionKey: false,
//   },
// );

// vendorPaymentCounterSchema.index(
//   { company: 1 },
//   { unique: true, name: "unique_company_vendor_payment_counter" },
// );

// const VendorPaymentCounter =
//   mongoose.models.VendorPaymentCounter ||
//   mongoose.model("VendorPaymentCounter", vendorPaymentCounterSchema);

// export default VendorPaymentCounter;
