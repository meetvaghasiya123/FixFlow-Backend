import express from "express";

import { requireAuth } from "../middleware/requireAuth.js";
import { requireCompanyMembership } from "../middleware/requireCompanyMembership.js";
import { requireCompanyRole } from "../middleware/requireCompanyRole.js";
import { validateRequest } from "../middleware/validateRequest.js";

import {
  createSupplierInvoiceSchema,
  invoiceListQuerySchema,
  invoiceParamsSchema,
  paymentListQuerySchema,
  postInvoiceSchema,
  createVendorPaymentSchema,
  voidInvoiceSchema,
} from "../validators/vendorInvoiceValidator.js";

import {
  createSupplierInvoiceController,
  getSupplierInvoiceController,
  listInvoicePaymentsController,
  listSupplierInvoicesController,
  postSupplierInvoiceController,
  recordVendorPaymentController,
  voidSupplierInvoiceController,
} from "../controllers/vendorInvoiceController.js";

const vendorInvoiceRouter = express.Router();
const financeRoles = ["OWNER", "ADMIN", "MANAGER"];

vendorInvoiceRouter.use(
  requireAuth,
  requireCompanyMembership,
  requireCompanyRole(...financeRoles),
);

vendorInvoiceRouter.get(
  "/",
  validateRequest({ query: invoiceListQuerySchema }),
  listSupplierInvoicesController,
);

vendorInvoiceRouter.post(
  "/",
  validateRequest({ body: createSupplierInvoiceSchema }),
  createSupplierInvoiceController,
);

vendorInvoiceRouter.get(
  "/:invoiceId",
  validateRequest({ params: invoiceParamsSchema }),
  getSupplierInvoiceController,
);

vendorInvoiceRouter.post(
  "/:invoiceId/post",
  validateRequest({
    params: invoiceParamsSchema,
    body: postInvoiceSchema,
  }),
  postSupplierInvoiceController,
);

vendorInvoiceRouter.post(
  "/:invoiceId/void",
  validateRequest({
    params: invoiceParamsSchema,
    body: voidInvoiceSchema,
  }),
  voidSupplierInvoiceController,
);

vendorInvoiceRouter.post(
  "/:invoiceId/payments",
  validateRequest({
    params: invoiceParamsSchema,
    body: createVendorPaymentSchema,
  }),
  recordVendorPaymentController,
);

vendorInvoiceRouter.get(
  "/:invoiceId/payments",
  validateRequest({
    params: invoiceParamsSchema,
    query: paymentListQuerySchema,
  }),
  listInvoicePaymentsController,
);

export default vendorInvoiceRouter;
