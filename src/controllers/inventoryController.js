import { sendSuccess } from "../utils/apiResponse.js";

import {
  archiveInventoryItem,
  createInventoryItem,
  createInventoryMovement,
  getInventoryItem,
  listInventoryItems,
  listInventoryMovements,
  listWorkOrderParts,
  updateInventoryItem,
} from "../services/inventoryService.js";

const getUserId = (req) =>
  req.membership?.userId ||
  req.session?.userId ||
  req.session?.user?._id ||
  req.session?.user?.id ||
  req.user?._id ||
  req.user?.id;

const getMembershipRole = (req) => req.membership?.role;

const getInventoryContext = (req) => ({
  companyId: req.companyId,
  userId: getUserId(req),
  role: getMembershipRole(req),
});

export const createInventoryItemController = async (req, res, next) => {
  try {
    const item = await createInventoryItem({
      companyId: req.companyId,
      userId: getUserId(req),
      data: req.validated.body,
    });

    return sendSuccess(res, {
      statusCode: 201,
      message: "Inventory item created successfully.",
      data: { item },
    });
  } catch (error) {
    next(error);
  }
};

export const listInventoryItemsController = async (req, res, next) => {
  try {
    const result = await listInventoryItems({
      companyId: req.companyId,
      query: req.validated.query,
    });

    return sendSuccess(res, {
      message: "Inventory items retrieved successfully.",
      data: { items: result.items },
      meta: { pagination: result.pagination },
    });
  } catch (error) {
    next(error);
  }
};

export const getInventoryItemController = async (req, res, next) => {
  try {
    const item = await getInventoryItem({
      companyId: req.companyId,
      itemId: req.validated.params.itemId,
    });

    return sendSuccess(res, {
      message: "Inventory item retrieved successfully.",
      data: { item },
    });
  } catch (error) {
    next(error);
  }
};

export const updateInventoryItemController = async (req, res, next) => {
  try {
    const item = await updateInventoryItem({
      companyId: req.companyId,
      userId: getUserId(req),
      itemId: req.validated.params.itemId,
      data: req.validated.body,
    });

    return sendSuccess(res, {
      message: "Inventory item updated successfully.",
      data: { item },
    });
  } catch (error) {
    next(error);
  }
};

export const archiveInventoryItemController = async (req, res, next) => {
  try {
    const item = await archiveInventoryItem({
      companyId: req.companyId,
      userId: getUserId(req),
      itemId: req.validated.params.itemId,
      reason: req.validated.body.reason,
    });

    return sendSuccess(res, {
      message: "Inventory item archived successfully.",
      data: { item },
    });
  } catch (error) {
    next(error);
  }
};

export const createInventoryMovementController = async (req, res, next) => {
  try {
    const result = await createInventoryMovement({
      ...getInventoryContext(req),
      itemId: req.validated.params.itemId,
      data: req.validated.body,
    });

    return sendSuccess(res, {
      statusCode: 201,
      message: "Stock movement recorded successfully.",
      data: result,
    });
  } catch (error) {
    next(error);
  }
};

export const listInventoryMovementsController = async (req, res, next) => {
  try {
    const result = await listInventoryMovements({
      companyId: req.companyId,
      itemId: req.validated.params.itemId,
      query: req.validated.query,
    });

    return sendSuccess(res, {
      message: "Inventory movement history retrieved successfully.",
      data: { movements: result.movements },
      meta: { pagination: result.pagination },
    });
  } catch (error) {
    next(error);
  }
};

export const listWorkOrderPartsController = async (req, res, next) => {
  try {
    const result = await listWorkOrderParts({
      ...getInventoryContext(req),
      workOrderId: req.validated.params.workOrderId,
      query: req.validated.query,
    });

    return sendSuccess(res, {
      message: "Work order parts retrieved successfully.",
      data: {
        workOrder: result.workOrder,
        movements: result.movements,
      },
      meta: { pagination: result.pagination },
    });
  } catch (error) {
    next(error);
  }
};
