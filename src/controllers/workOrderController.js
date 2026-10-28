import {
  createWorkOrder,
  listWorkOrders,
  getWorkOrderById,
  updateWorkOrder,
  assignWorkOrder,
  updateWorkOrderStatus,
} from "../services/workOrderService.js";

import { sendSuccess } from "../utils/apiResponse.js";

// POST /api/v1/work-orders
export async function createWorkOrderController(req, res, next) {
  try {
    const workOrder = await createWorkOrder({
      companyId: req.companyId,
      userId: req.membership.userId,
      role: req.membership.role,
      input: req.validated.body,
    });

    return sendSuccess(res, {
      statusCode: 201,
      message: "Work order created successfully.",
      data: { workOrder },
    });
  } catch (error) {
    return next(error);
  }
}

// GET /api/v1/work-orders
export async function listWorkOrdersController(req, res, next) {
  try {
    const result = await listWorkOrders({
      companyId: req.companyId,
      userId: req.membership.userId,
      role: req.membership.role,
      ...req.validated.query,
    });

    return sendSuccess(res, {
      message: "Work orders retrieved successfully.",
      data: { workOrders: result.workOrders },
      meta: { pagination: result.pagination },
    });
  } catch (error) {
    return next(error);
  }
}

// GET /api/v1/work-orders/:workOrderId
export async function getWorkOrderController(req, res, next) {
  try {
    const workOrder = await getWorkOrderById({
      companyId: req.companyId,
      workOrderId: req.validated.params.workOrderId,
      membership: req.membership,
    });

    return sendSuccess(res, {
      message: "Work order retrieved successfully.",
      data: { workOrder },
    });
  } catch (error) {
    return next(error);
  }
}

// PATCH /api/v1/work-orders/:workOrderId
export async function updateWorkOrderController(req, res, next) {
  try {
    const workOrder = await updateWorkOrder({
      companyId: req.companyId,
      workOrderId: req.validated.params.workOrderId,
      membership: req.membership,
      input: req.validated.body,
    });

    return sendSuccess(res, {
      message: "Work order updated successfully.",
      data: { workOrder },
    });
  } catch (error) {
    return next(error);
  }
}

// PATCH /api/v1/work-orders/:workOrderId/assignment
export async function assignWorkOrderController(req, res, next) {
  try {
    const workOrder = await assignWorkOrder({
      companyId: req.companyId,
      workOrderId: req.validated.params.workOrderId,
      membership: req.membership,
      assignedTo: req.validated.body.assignedTo,
    });

    return sendSuccess(res, {
      message: "Work order assignment updated successfully.",
      data: { workOrder },
    });
  } catch (error) {
    return next(error);
  }
}

// PATCH /api/v1/work-orders/:workOrderId/status
export async function updateWorkOrderStatusController(req, res, next) {
  try {
    const workOrder = await updateWorkOrderStatus({
      companyId: req.companyId,
      workOrderId: req.validated.params.workOrderId,
      membership: req.membership,
      ...req.validated.body,
    });

    return sendSuccess(res, {
      message: "Work order status updated successfully.",
      data: { workOrder },
    });
  } catch (error) {
    return next(error);
  }
}

// import {
//   createWorkOrder,
//   listWorkOrders,
//   getWorkOrderById,
//   updateWorkOrder,
//   assignWorkOrder,
//   updateWorkOrderStatus,
// } from "../services/workOrderService.js";

// import { sendSuccess } from "../utils/apiResponse.js";

// // POST /api/v1/work-orders
// export async function createWorkOrderController(req, res, next) {
//   try {
//     // const workOrder = await createWorkOrder({
//     //   companyId: req.companyId,
//     //   userId: req.session.userId,
//     //   role: req.membership.role,
//     //   input: req.validated.body,
//     // });
//     const workOrder = await createWorkOrder({
//       companyId: req.companyId,
//       userId: req.membership.userId,
//       role: req.membership.role,
//       input: req.validated.body,
//     });

//     return sendSuccess(res, {
//       statusCode: 201,
//       message: "Work order created successfully.",
//       data: { workOrder },
//     });
//   } catch (error) {
//     return next(error);
//   }
// }

// // GET /api/v1/work-orders
// export async function listWorkOrdersController(req, res, next) {
//   try {
//     const result = await listWorkOrders({
//       companyId: req.companyId,
//       userId: req.membership.userId,
//       role: req.membership.role,
//       ...req.validated.query,
//     });

//     return sendSuccess(res, {
//       message: "Work orders retrieved successfully.",
//       data: { workOrders: result.workOrders },
//       meta: { pagination: result.pagination },
//     });
//   } catch (error) {
//     return next(error);
//   }
// }

// // GET /api/v1/work-orders/:workOrderId
// export async function getWorkOrderController(req, res, next) {
//   try {
//     const workOrder = await getWorkOrderById({
//       companyId: req.companyId,
//       workOrderId: req.validated.params.workOrderId,
//       membership: req.membership,
//     });

//     return sendSuccess(res, {
//       message: "Work order retrieved successfully.",
//       data: { workOrder },
//     });
//   } catch (error) {
//     return next(error);
//   }
// }

// // PATCH /api/v1/work-orders/:workOrderId
// export async function updateWorkOrderController(req, res, next) {
//   try {
//     const workOrder = await updateWorkOrder({
//       companyId: req.companyId,
//       workOrderId: req.validated.params.workOrderId,
//       membership: req.membership,
//       input: req.validated.body,
//     });

//     return sendSuccess(res, {
//       message: "Work order updated successfully.",
//       data: { workOrder },
//     });
//   } catch (error) {
//     return next(error);
//   }
// }

// // PATCH /api/v1/work-orders/:workOrderId/assignment
// export async function assignWorkOrderController(req, res, next) {
//   try {
//     const workOrder = await assignWorkOrder({
//       companyId: req.companyId,
//       workOrderId: req.validated.params.workOrderId,
//       membership: req.membership,
//       assignedTo: req.validated.body.assignedTo,
//     });

//     return sendSuccess(res, {
//       message: "Work order assignment updated successfully.",
//       data: { workOrder },
//     });
//   } catch (error) {
//     return next(error);
//   }
// }

// // PATCH /api/v1/work-orders/:workOrderId/status
// export async function updateWorkOrderStatusController(req, res, next) {
//   try {
//     const workOrder = await updateWorkOrderStatus({
//       companyId: req.companyId,
//       workOrderId: req.validated.params.workOrderId,
//       membership: req.membership,
//       ...req.validated.body,
//     });

//     return sendSuccess(res, {
//       message: "Work order status updated successfully.",
//       data: { workOrder },
//     });
//   } catch (error) {
//     return next(error);
//   }
// }
