import express from "express";

import { requireAuth } from "../middleware/requireAuth.js";
import { requireCompanyMembership } from "../middleware/requireCompanyMembership.js";
import { requireCompanyRole } from "../middleware/requireCompanyRole.js";
import { validateRequest } from "../middleware/validateRequest.js";

import {
  recordVendorPayment,
  listVendorPayments,
  getVendorPayment,
  listInvoicePayments,
  voidVendorPayment,
} from "../controllers/vendorPaymentController.js";

import {
  recordVendorPaymentSchema,
  listVendorPaymentsQuerySchema,
  invoicePaymentsParamsSchema,
  paymentParamsSchema,
  listInvoicePaymentsQuerySchema,
  voidVendorPaymentSchema,
} from "../validators/vendorPaymentValidator.js";

const vendorPaymentRouter = express.Router();

const readers = ["OWNER", "ADMIN", "MANAGER"];
const paymentManagers = ["OWNER", "ADMIN"];

vendorPaymentRouter.use(requireAuth, requireCompanyMembership);

// List payments in the current company.
vendorPaymentRouter.get(
  "/",
  requireCompanyRole(...readers),
  validateRequest({ query: listVendorPaymentsQuerySchema }),
  listVendorPayments,
);

// Payment history for a specific supplier invoice.
// Register this before "/:paymentId".
vendorPaymentRouter.get(
  "/invoice/:invoiceId",
  requireCompanyRole(...readers),
  validateRequest({
    params: invoicePaymentsParamsSchema,
    query: listInvoicePaymentsQuerySchema,
  }),
  listInvoicePayments,
);

// Record a payment and allocate it across one or more invoices.
vendorPaymentRouter.post(
  "/",
  requireCompanyRole(...paymentManagers),
  validateRequest({ body: recordVendorPaymentSchema }),
  recordVendorPayment,
);

// Void a payment and reverse its invoice allocations.
vendorPaymentRouter.post(
  "/:paymentId/void",
  requireCompanyRole(...paymentManagers),
  validateRequest({
    params: paymentParamsSchema,
    body: voidVendorPaymentSchema,
  }),
  voidVendorPayment,
);

// Retrieve a specific payment.
vendorPaymentRouter.get(
  "/:paymentId",
  requireCompanyRole(...readers),
  validateRequest({ params: paymentParamsSchema }),
  getVendorPayment,
);

export default vendorPaymentRouter;
