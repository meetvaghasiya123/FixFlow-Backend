import { sendSuccess } from "../utils/apiResponse.js";

import {
  approvePurchaseOrder,
  cancelPurchaseOrder,
  createPurchaseOrder,
  createVendor,
  getPurchaseOrder,
  getVendor,
  listPurchaseOrderReceipts,
  listPurchaseOrders,
  listVendors,
  markPurchaseOrderOrdered,
  receivePurchaseOrder,
  submitPurchaseOrder,
  updateVendor,
} from "../services/purchasingService.js";

// const getUserId = (req) =>
//   req.session?.userId ||
//   req.session?.user?._id ||
//   req.session?.user?.id ||
//   req.user?._id ||
//   req.user?.id;
const getUserId = (req) =>
  req.membership?.userId ||
  req.session?.userId ||
  req.session?.user?._id ||
  req.session?.user?.id ||
  req.user?._id ||
  req.user?.id;

export const createVendorController = async (req, res, next) => {
  try {
    const vendor = await createVendor({
      companyId: req.companyId,
      userId: getUserId(req),
      data: req.validated.body,
    });

    return sendSuccess(res, {
      statusCode: 201,
      message: "Vendor created successfully.",
      data: { vendor },
    });
  } catch (error) {
    next(error);
  }
};

export const listVendorsController = async (req, res, next) => {
  try {
    const result = await listVendors({
      companyId: req.companyId,
      query: req.validated.query,
    });

    return sendSuccess(res, {
      message: "Vendors retrieved successfully.",
      data: { vendors: result.vendors },
      meta: { pagination: result.pagination },
    });
  } catch (error) {
    next(error);
  }
};

export const getVendorController = async (req, res, next) => {
  try {
    const vendor = await getVendor({
      companyId: req.companyId,
      vendorId: req.validated.params.vendorId,
    });

    return sendSuccess(res, {
      message: "Vendor retrieved successfully.",
      data: { vendor },
    });
  } catch (error) {
    next(error);
  }
};

export const updateVendorController = async (req, res, next) => {
  try {
    const vendor = await updateVendor({
      companyId: req.companyId,
      userId: getUserId(req),
      vendorId: req.validated.params.vendorId,
      data: req.validated.body,
    });

    return sendSuccess(res, {
      message: "Vendor updated successfully.",
      data: { vendor },
    });
  } catch (error) {
    next(error);
  }
};

export const createPurchaseOrderController = async (req, res, next) => {
  try {
    const purchaseOrder = await createPurchaseOrder({
      companyId: req.companyId,
      userId: getUserId(req),
      data: req.validated.body,
    });

    return sendSuccess(res, {
      statusCode: 201,
      message: "Purchase order created successfully.",
      data: { purchaseOrder },
    });
  } catch (error) {
    next(error);
  }
};

export const listPurchaseOrdersController = async (req, res, next) => {
  try {
    const result = await listPurchaseOrders({
      companyId: req.companyId,
      query: req.validated.query,
    });

    return sendSuccess(res, {
      message: "Purchase orders retrieved successfully.",
      data: { purchaseOrders: result.orders },
      meta: { pagination: result.pagination },
    });
  } catch (error) {
    next(error);
  }
};

export const getPurchaseOrderController = async (req, res, next) => {
  try {
    const purchaseOrder = await getPurchaseOrder({
      companyId: req.companyId,
      purchaseOrderId: req.validated.params.purchaseOrderId,
    });

    return sendSuccess(res, {
      message: "Purchase order retrieved successfully.",
      data: { purchaseOrder },
    });
  } catch (error) {
    next(error);
  }
};

const workflowController = (service, message) => async (req, res, next) => {
  try {
    const purchaseOrder = await service({
      companyId: req.companyId,
      userId: getUserId(req),
      purchaseOrderId: req.validated.params.purchaseOrderId,
    });

    return sendSuccess(res, {
      message,
      data: { purchaseOrder },
    });
  } catch (error) {
    next(error);
  }
};

export const submitPurchaseOrderController = workflowController(
  submitPurchaseOrder,
  "Purchase order submitted successfully.",
);

export const approvePurchaseOrderController = workflowController(
  approvePurchaseOrder,
  "Purchase order approved successfully.",
);

export const markPurchaseOrderOrderedController = workflowController(
  markPurchaseOrderOrdered,
  "Purchase order marked as ordered successfully.",
);

export const cancelPurchaseOrderController = async (req, res, next) => {
  try {
    const purchaseOrder = await cancelPurchaseOrder({
      companyId: req.companyId,
      userId: getUserId(req),
      purchaseOrderId: req.validated.params.purchaseOrderId,
      reason: req.validated.body.reason,
    });

    return sendSuccess(res, {
      message: "Purchase order cancelled successfully.",
      data: { purchaseOrder },
    });
  } catch (error) {
    next(error);
  }
};

// const workflowController = (service, message) => async (req, res, next) => {
//   try {
//     const purchaseOrder = await service({
//       companyId: req.companyId,
//       userId: getUserId(req),
//       purchaseOrderId: req.validated.params.purchaseOrderId,
//       ...(req.validated.body || {}),
//     });

//     return sendSuccess(res, {
//       message,
//       data: { purchaseOrder },
//     });
//   } catch (error) {
//     next(error);
//   }
// };

// export const submitPurchaseOrderController = workflowController(
//   submitPurchaseOrder,
//   "Purchase order submitted successfully.",
// );

// export const approvePurchaseOrderController = workflowController(
//   approvePurchaseOrder,
//   "Purchase order approved successfully.",
// );

// export const markPurchaseOrderOrderedController = workflowController(
//   markPurchaseOrderOrdered,
//   "Purchase order marked as ordered successfully.",
// );

// export const cancelPurchaseOrderController = workflowController(
//   cancelPurchaseOrder,
//   "Purchase order cancelled successfully.",
// );

export const receivePurchaseOrderController = async (req, res, next) => {
  try {
    const result = await receivePurchaseOrder({
      companyId: req.companyId,
      userId: getUserId(req),
      purchaseOrderId: req.validated.params.purchaseOrderId,
      data: req.validated.body,
    });

    return sendSuccess(res, {
      statusCode: 201,
      message: "Purchase order receipt recorded successfully.",
      data: result,
    });
  } catch (error) {
    next(error);
  }
};

export const listPurchaseOrderReceiptsController = async (req, res, next) => {
  try {
    const result = await listPurchaseOrderReceipts({
      companyId: req.companyId,
      purchaseOrderId: req.validated.params.purchaseOrderId,
      query: req.validated.query,
    });

    return sendSuccess(res, {
      message: "Purchase order receipts retrieved successfully.",
      data: {
        purchaseOrder: result.order,
        receipts: result.receipts,
      },
      meta: { pagination: result.pagination },
    });
  } catch (error) {
    next(error);
  }
};
