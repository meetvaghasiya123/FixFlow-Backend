import express from "express";

import { requireAuth } from "../middleware/requireAuth.js";
import { requireCompanyMembership } from "../middleware/requireCompanyMembership.js";
import { requireCompanyRole } from "../middleware/requireCompanyRole.js";
import { validateRequest } from "../middleware/validateRequest.js";

import {
  cancelPurchaseOrderSchema,
  createPurchaseOrderSchema,
  createVendorSchema,
  purchaseOrderListQuerySchema,
  purchaseOrderParamsSchema,
  receiptListQuerySchema,
  receivePurchaseOrderSchema,
  updateVendorSchema,
  vendorListQuerySchema,
  vendorParamsSchema,
} from "../validators/purchasingValidator.js";

import {
  approvePurchaseOrderController,
  cancelPurchaseOrderController,
  createPurchaseOrderController,
  createVendorController,
  getPurchaseOrderController,
  getVendorController,
  listPurchaseOrderReceiptsController,
  listPurchaseOrdersController,
  listVendorsController,
  markPurchaseOrderOrderedController,
  receivePurchaseOrderController,
  submitPurchaseOrderController,
  updateVendorController,
} from "../controllers/purchasingController.js";

const PurchasingRouter = express.Router();

const managers = ["OWNER", "ADMIN", "MANAGER"];
const approvers = ["OWNER", "ADMIN"];

PurchasingRouter.use(requireAuth, requireCompanyMembership);

// Vendors
PurchasingRouter.get(
  "/vendors",
  requireCompanyRole(...managers),
  validateRequest({ query: vendorListQuerySchema }),
  listVendorsController,
);

PurchasingRouter.post(
  "/vendors",
  requireCompanyRole(...managers),
  validateRequest({ body: createVendorSchema }),
  createVendorController,
);

PurchasingRouter.get(
  "/vendors/:vendorId",
  requireCompanyRole(...managers),
  validateRequest({ params: vendorParamsSchema }),
  getVendorController,
);

PurchasingRouter.patch(
  "/vendors/:vendorId",
  requireCompanyRole(...managers),
  validateRequest({
    params: vendorParamsSchema,
    body: updateVendorSchema,
  }),
  updateVendorController,
);

// Purchase orders
PurchasingRouter.get(
  "/purchase-orders",
  requireCompanyRole(...managers),
  validateRequest({ query: purchaseOrderListQuerySchema }),
  listPurchaseOrdersController,
);

PurchasingRouter.post(
  "/purchase-orders",
  requireCompanyRole(...managers),
  validateRequest({ body: createPurchaseOrderSchema }),
  createPurchaseOrderController,
);

PurchasingRouter.get(
  "/purchase-orders/:purchaseOrderId",
  requireCompanyRole(...managers),
  validateRequest({ params: purchaseOrderParamsSchema }),
  getPurchaseOrderController,
);

PurchasingRouter.post(
  "/purchase-orders/:purchaseOrderId/submit",
  requireCompanyRole(...managers),
  validateRequest({ params: purchaseOrderParamsSchema }),
  submitPurchaseOrderController,
);

PurchasingRouter.post(
  "/purchase-orders/:purchaseOrderId/approve",
  requireCompanyRole(...approvers),
  validateRequest({ params: purchaseOrderParamsSchema }),
  approvePurchaseOrderController,
);

PurchasingRouter.post(
  "/purchase-orders/:purchaseOrderId/mark-ordered",
  requireCompanyRole(...managers),
  validateRequest({ params: purchaseOrderParamsSchema }),
  markPurchaseOrderOrderedController,
);

PurchasingRouter.post(
  "/purchase-orders/:purchaseOrderId/cancel",
  requireCompanyRole(...managers),
  validateRequest({
    params: purchaseOrderParamsSchema,
    body: cancelPurchaseOrderSchema,
  }),
  cancelPurchaseOrderController,
);

PurchasingRouter.post(
  "/purchase-orders/:purchaseOrderId/receipts",
  requireCompanyRole(...managers),
  validateRequest({
    params: purchaseOrderParamsSchema,
    body: receivePurchaseOrderSchema,
  }),
  receivePurchaseOrderController,
);

PurchasingRouter.get(
  "/purchase-orders/:purchaseOrderId/receipts",
  requireCompanyRole(...managers),
  validateRequest({
    params: purchaseOrderParamsSchema,
    query: receiptListQuerySchema,
  }),
  listPurchaseOrderReceiptsController,
);

export default PurchasingRouter;
