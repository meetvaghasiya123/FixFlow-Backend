import mongoose from "mongoose";

import Company from "../models/Company.js";
import InventoryItem from "../models/InventoryItem.js";
import InventoryMovement from "../models/InventoryMovement.js";
import WorkOrder from "../models/WorkOrder.js";
import AppError from "../utils/AppError.js";

const MANAGEMENT_ROLES = ["OWNER", "ADMIN", "MANAGER"];
const SUPPORTED_ROLES = [...MANAGEMENT_ROLES, "TECHNICIAN"];

const DISCRETE_UNITS = ["PIECE", "PACK", "SET"];

const INBOUND_MOVEMENTS = ["RECEIPT", "RETURN", "ADJUSTMENT_IN"];
const OUTBOUND_MOVEMENTS = ["ISSUE", "ADJUSTMENT_OUT"];

const MAX_STOCK_DECIMAL_PLACES = 3;
const STOCK_PRECISION_FACTOR = 10 ** MAX_STOCK_DECIMAL_PLACES;

const MAX_UNIT_COST_DECIMAL_PLACES = 2;
const UNIT_COST_PRECISION_FACTOR = 10 ** MAX_UNIT_COST_DECIMAL_PLACES;

const MAX_DESCRIPTION_LENGTH = 3000;

const fail = (message, statusCode, code) => {
  throw new AppError(message, { statusCode, code });
};

const escapeRegex = (value) => value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

const assertObjectId = (value, fieldName) => {
  if (!mongoose.isValidObjectId(value)) {
    fail(`Invalid ${fieldName}.`, 400, "INVALID_RESOURCE_IDENTIFIER");
  }
};

const assertSupportedRole = (role) => {
  if (!SUPPORTED_ROLES.includes(role)) {
    fail(
      "You are not authorized to perform this inventory operation.",
      403,
      "INVENTORY_PERMISSION_DENIED",
    );
  }
};

const assertActiveCompany = async (companyId) => {
  assertObjectId(companyId, "company identifier");

  const company = await Company.findOne({
    _id: companyId,
    status: "ACTIVE",
    platformStatus: { $ne: "SUSPENDED" },
  })
    .select("_id")
    .lean();

  if (!company) {
    fail("Company is unavailable.", 403, "COMPANY_UNAVAILABLE");
  }
};

const runTransaction = async (callback) => {
  const session = await mongoose.startSession();

  try {
    let result;

    await session.withTransaction(async () => {
      result = await callback(session);
    });

    return result;
  } finally {
    await session.endSession();
  }
};

// Rounds stock quantities to the supported precision.
const roundStockQuantity = (value) =>
  Math.round(value * STOCK_PRECISION_FACTOR) / STOCK_PRECISION_FACTOR;

// Validates that a stock quantity has at most three decimal places.
const assertStockQuantityPrecision = (value, fieldName = "quantity") => {
  if (
    typeof value !== "number" ||
    !Number.isFinite(value) ||
    Math.abs(
      value * STOCK_PRECISION_FACTOR -
        Math.round(value * STOCK_PRECISION_FACTOR),
    ) > 1e-8
  ) {
    fail(
      `${fieldName} cannot have more than ${MAX_STOCK_DECIMAL_PLACES} decimal places.`,
      400,
      "INVALID_STOCK_QUANTITY_PRECISION",
    );
  }
};

// Validates positive or non-negative stock quantities.
const assertValidStockQuantity = (
  value,
  { fieldName = "quantity", allowZero = false } = {},
) => {
  if (
    typeof value !== "number" ||
    !Number.isFinite(value) ||
    (allowZero ? value < 0 : value <= 0)
  ) {
    fail(
      allowZero
        ? `${fieldName} must be a non-negative finite number.`
        : `${fieldName} must be a positive finite number.`,
      400,
      "INVALID_STOCK_QUANTITY",
    );
  }

  assertStockQuantityPrecision(value, fieldName);
};

// PIECE, PACK and SET must always use whole-number quantities.
const assertCompatibleUnitQuantity = (unit, quantity, fieldName) => {
  if (DISCRETE_UNITS.includes(unit) && !Number.isInteger(quantity)) {
    fail(
      `${fieldName} must be a whole number for unit ${unit}.`,
      400,
      "INVALID_DISCRETE_UNIT_QUANTITY",
    );
  }
};

// Common validation for every inventory quantity.
const assertInventoryQuantity = (
  unit,
  quantity,
  { fieldName = "quantity", allowZero = false } = {},
) => {
  assertValidStockQuantity(quantity, {
    fieldName,
    allowZero,
  });

  assertCompatibleUnitQuantity(unit, quantity, fieldName);
};

// Unit cost supports a maximum of two decimal places.
const assertValidUnitCost = (value, fieldName = "Unit cost") => {
  if (typeof value !== "number" || !Number.isFinite(value) || value < 0) {
    fail(
      `${fieldName} must be a non-negative finite number.`,
      400,
      "INVALID_INVENTORY_UNIT_COST",
    );
  }

  if (
    Math.abs(
      value * UNIT_COST_PRECISION_FACTOR -
        Math.round(value * UNIT_COST_PRECISION_FACTOR),
    ) > 1e-8
  ) {
    fail(
      `${fieldName} cannot have more than ${MAX_UNIT_COST_DECIMAL_PLACES} decimal places.`,
      400,
      "INVALID_INVENTORY_UNIT_COST_PRECISION",
    );
  }
};

const assertMovementPermission = (role, type) => {
  assertSupportedRole(role);

  if (MANAGEMENT_ROLES.includes(role)) {
    return;
  }

  if (role === "TECHNICIAN" && ["ISSUE", "RETURN"].includes(type)) {
    return;
  }

  fail(
    "Your role is not permitted to perform this inventory movement.",
    403,
    "INVENTORY_MOVEMENT_PERMISSION_DENIED",
  );
};

const getActiveItem = async (companyId, itemId, session) => {
  assertObjectId(itemId, "inventory item identifier");

  const item = await InventoryItem.findOne({
    _id: itemId,
    company: companyId,
    status: "ACTIVE",
  }).session(session);

  if (!item) {
    fail(
      "Inventory item was not found or is archived.",
      404,
      "INVENTORY_ITEM_NOT_FOUND",
    );
  }

  return item;
};

const validateWorkOrder = async (
  companyId,
  workOrderId,
  session,
  userId,
  role,
  movementType,
) => {
  if (!workOrderId) {
    return null;
  }

  assertObjectId(workOrderId, "work order identifier");

  const workOrder = await WorkOrder.findOne({
    _id: workOrderId,
    company: companyId,
  })
    .select("_id status workOrderNumber assignedTo")
    .session(session);

  if (!workOrder) {
    fail(
      "Work order was not found in this company.",
      404,
      "WORK_ORDER_NOT_FOUND",
    );
  }

  if (
    movementType === "ISSUE" &&
    ["COMPLETED", "CANCELLED"].includes(workOrder.status)
  ) {
    fail(
      "Parts cannot be issued to a completed or cancelled work order.",
      409,
      "WORK_ORDER_NOT_OPEN_FOR_PARTS",
    );
  }

  if (role === "TECHNICIAN") {
    if (!userId || String(workOrder.assignedTo) !== String(userId)) {
      fail(
        "You can only manage parts for work orders assigned to you.",
        403,
        "WORK_ORDER_ASSIGNMENT_REQUIRED",
      );
    }
  }

  return workOrder;
};

const movementDelta = (type, quantity) => {
  if (INBOUND_MOVEMENTS.includes(type)) {
    return quantity;
  }

  if (OUTBOUND_MOVEMENTS.includes(type)) {
    return -quantity;
  }

  fail("Unsupported inventory movement type.", 400, "INVALID_MOVEMENT_TYPE");
};

const validateActor = ({ companyId, userId }) => {
  assertObjectId(companyId, "company identifier");
  assertObjectId(userId, "user identifier");
};

const toPagination = (page, limit, total) => ({
  page,
  limit,
  total,
  totalPages: Math.ceil(total / limit),
  hasNextPage: page * limit < total,
  hasPreviousPage: page > 1,
});

// CREATE INVENTORY ITEM
export const createInventoryItem = async ({ companyId, userId, data }) => {
  validateActor({ companyId, userId });

  await assertActiveCompany(companyId);

  const openingQuantity = data.openingQuantity ?? 0;
  const unit = data.unit || "PIECE";
  const reorderLevel = data.reorderLevel ?? 0;
  const unitCost = data.unitCost ?? 0;

  assertInventoryQuantity(unit, openingQuantity, {
    fieldName: "Opening quantity",
    allowZero: true,
  });

  assertInventoryQuantity(unit, reorderLevel, {
    fieldName: "Reorder level",
    allowZero: true,
  });

  assertValidUnitCost(unitCost);

  try {
    return await runTransaction(async (session) => {
      const [item] = await InventoryItem.create(
        [
          {
            company: companyId,
            sku: data.sku,
            name: data.name,
            description: data.description || "",
            category: data.category || "General",
            manufacturer: data.manufacturer || "",
            unit,
            quantityOnHand: openingQuantity,
            reorderLevel,
            unitCost,
            storageLocation: data.storageLocation || "",
            createdBy: userId,
            updatedBy: userId,
          },
        ],
        { session },
      );

      if (openingQuantity > 0) {
        await InventoryMovement.create(
          [
            {
              company: companyId,
              item: item._id,
              type: "RECEIPT",
              quantity: openingQuantity,
              quantityBefore: 0,
              quantityAfter: openingQuantity,
              reference: "OPENING_STOCK",
              notes:
                "Initial stock recorded when the inventory item was created.",
              performedBy: userId,
            },
          ],
          { session },
        );
      }

      return item;
    });
  } catch (error) {
    if (error?.code === 11000) {
      fail(
        "An inventory item with this SKU already exists in this company.",
        409,
        "INVENTORY_SKU_ALREADY_EXISTS",
      );
    }

    throw error;
  }
};

// LIST INVENTORY ITEMS
export const listInventoryItems = async ({ companyId, query }) => {
  assertObjectId(companyId, "company identifier");

  await assertActiveCompany(companyId);

  const { page, limit, search, category, status, lowStock } = query;

  const filter = {
    company: companyId,
  };

  if (status) {
    filter.status = status;
  }

  if (category) {
    filter.category = category;
  }

  if (search) {
    const pattern = new RegExp(escapeRegex(search), "i");

    filter.$or = [
      { sku: pattern },
      { name: pattern },
      { category: pattern },
      { manufacturer: pattern },
    ];
  }

  if (lowStock === "true") {
    filter.$expr = {
      $lte: ["$quantityOnHand", "$reorderLevel"],
    };
  } else if (lowStock === "false") {
    filter.$expr = {
      $gt: ["$quantityOnHand", "$reorderLevel"],
    };
  }

  const [items, total] = await Promise.all([
    InventoryItem.find(filter)
      .sort({ name: 1, _id: 1 })
      .skip((page - 1) * limit)
      .limit(limit)
      .populate("createdBy", "fullName email")
      .populate("updatedBy", "fullName email")
      .lean(),

    InventoryItem.countDocuments(filter),
  ]);

  return {
    items,
    pagination: toPagination(page, limit, total),
  };
};

// GET INVENTORY ITEM
export const getInventoryItem = async ({ companyId, itemId }) => {
  assertObjectId(itemId, "inventory item identifier");

  await assertActiveCompany(companyId);

  const item = await InventoryItem.findOne({
    _id: itemId,
    company: companyId,
  })
    .populate("createdBy", "fullName email")
    .populate("updatedBy", "fullName email")
    .lean();

  if (!item) {
    fail("Inventory item was not found.", 404, "INVENTORY_ITEM_NOT_FOUND");
  }

  return item;
};

// UPDATE INVENTORY ITEM
export const updateInventoryItem = async ({
  companyId,
  userId,
  itemId,
  data,
}) => {
  validateActor({ companyId, userId });
  assertObjectId(itemId, "inventory item identifier");
  await assertActiveCompany(companyId);

  const allowedFields = [
    "name",
    "description",
    "category",
    "manufacturer",
    "unit",
    "reorderLevel",
    "unitCost",
    "storageLocation",
  ];

  return runTransaction(async (session) => {
    const item = await getActiveItem(companyId, itemId, session);

    const set = {
      updatedBy: userId,
    };

    for (const field of allowedFields) {
      if (data[field] !== undefined) {
        set[field] = data[field];
      }
    }

    const nextUnit = set.unit ?? item.unit;

    const nextReorderLevel = set.reorderLevel ?? item.reorderLevel;

    assertInventoryQuantity(nextUnit, item.quantityOnHand, {
      fieldName: "Current stock quantity",
      allowZero: true,
    });

    // Validate reorder level using the new unit.
    assertInventoryQuantity(nextUnit, nextReorderLevel, {
      fieldName: "Reorder level",
      allowZero: true,
    });

    // Validate unit cost when it is being updated.
    if (set.unitCost !== undefined) {
      assertValidUnitCost(set.unitCost);
    }

    const updatedItem = await InventoryItem.findOneAndUpdate(
      {
        _id: item._id,
        company: companyId,
        status: "ACTIVE",
      },
      {
        $set: set,
      },
      {
        new: true,
        session,
        runValidators: true,
      },
    );

    if (!updatedItem) {
      fail(
        "The inventory item changed during this operation. Please retry.",
        409,
        "INVENTORY_ITEM_UPDATE_CONFLICT",
      );
    }

    return updatedItem;
  });
};

// ARCHIVE INVENTORY ITEM
export const archiveInventoryItem = async ({
  companyId,
  userId,
  itemId,
  reason,
}) => {
  validateActor({ companyId, userId });

  assertObjectId(itemId, "inventory item identifier");

  await assertActiveCompany(companyId);

  return runTransaction(async (session) => {
    const item = await InventoryItem.findOne({
      _id: itemId,
      company: companyId,
      status: "ACTIVE",
    }).session(session);

    if (!item) {
      fail(
        "Active inventory item was not found.",
        404,
        "INVENTORY_ITEM_NOT_FOUND",
      );
    }

    if (item.quantityOnHand !== 0) {
      fail(
        "An item can only be archived after its stock reaches zero.",
        409,
        "INVENTORY_STOCK_REMAINS",
      );
    }

    const update = {
      $set: {
        status: "ARCHIVED",
        archivedAt: new Date(),
        updatedBy: userId,
      },
    };

    if (reason) {
      const archiveNote = `Archive reason: ${reason}`;

      const nextDescription = item.description
        ? `${item.description}\n${archiveNote}`
        : archiveNote;

      if (nextDescription.length > MAX_DESCRIPTION_LENGTH) {
        fail(
          "The archive reason cannot be added because the description would exceed its maximum length.",
          400,
          "ARCHIVE_REASON_EXCEEDS_DESCRIPTION_LIMIT",
        );
      }

      update.$set.description = nextDescription;
    }

    const archived = await InventoryItem.findOneAndUpdate(
      {
        _id: item._id,
        company: companyId,
        status: "ACTIVE",
        quantityOnHand: 0,
      },
      update,
      {
        new: true,
        session,
        runValidators: true,
      },
    );

    if (!archived) {
      fail(
        "The inventory item changed during archiving. Please retry.",
        409,
        "INVENTORY_ITEM_UPDATE_CONFLICT",
      );
    }

    return archived;
  });
};

// CREATE INVENTORY MOVEMENT
export const createInventoryMovement = async ({
  companyId,
  userId,
  role,
  itemId,
  data,
}) => {
  validateActor({ companyId, userId });

  assertObjectId(itemId, "inventory item identifier");

  assertMovementPermission(role, data.type);

  if (data.type === "ISSUE" && !data.workOrderId) {
    fail(
      "A work order is required when issuing inventory.",
      400,
      "WORK_ORDER_REQUIRED_FOR_ISSUE",
    );
  }

  await assertActiveCompany(companyId);

  return runTransaction(async (session) => {
    const item = await getActiveItem(companyId, itemId, session);

    // Validate movement quantity using the actual inventory unit.
    assertInventoryQuantity(item.unit, data.quantity, {
      fieldName: "Movement quantity",
    });

    const workOrder = await validateWorkOrder(
      companyId,
      data.workOrderId,
      session,
      userId,
      role,
      data.type,
    );

    const delta = movementDelta(data.type, data.quantity);

    const quantityBefore = item.quantityOnHand;

    const quantityAfter = roundStockQuantity(quantityBefore + delta);

    if (quantityAfter < 0) {
      fail(
        "Insufficient stock. The requested quantity exceeds available stock.",
        409,
        "INSUFFICIENT_INVENTORY_STOCK",
      );
    }

    // Validate the calculated stock before saving it.
    assertInventoryQuantity(item.unit, quantityAfter, {
      fieldName: "Resulting stock quantity",
      allowZero: true,
    });

    const stockFilter = {
      _id: item._id,
      company: companyId,
      status: "ACTIVE",
      $and: [
        {
          quantityOnHand: quantityBefore,
        },
        ...(delta < 0
          ? [
              {
                quantityOnHand: {
                  $gte: data.quantity,
                },
              },
            ]
          : []),
      ],
    };

    const updatedItem = await InventoryItem.findOneAndUpdate(
      stockFilter,
      {
        $set: {
          quantityOnHand: quantityAfter,
          updatedBy: userId,
        },
      },
      {
        new: true,
        session,
        runValidators: true,
      },
    );

    if (!updatedItem) {
      fail(
        "Stock changed during this operation. Please retry.",
        409,
        "INVENTORY_STOCK_CONFLICT",
      );
    }

    // Create the movement in the same transaction as the stock update.
    const [movement] = await InventoryMovement.create(
      [
        {
          company: companyId,
          item: item._id,
          type: data.type,
          quantity: data.quantity,
          quantityBefore,
          quantityAfter: updatedItem.quantityOnHand,
          workOrder: workOrder?._id,
          reference: data.reference || "",
          notes: data.notes || "",
          performedBy: userId,
        },
      ],
      { session },
    );

    return {
      item: updatedItem,
      movement,
    };
  });
};

// LIST INVENTORY MOVEMENTS
export const listInventoryMovements = async ({ companyId, itemId, query }) => {
  assertObjectId(itemId, "inventory item identifier");

  await assertActiveCompany(companyId);

  const item = await InventoryItem.findOne({
    _id: itemId,
    company: companyId,
  })
    .select("_id")
    .lean();

  if (!item) {
    fail("Inventory item was not found.", 404, "INVENTORY_ITEM_NOT_FOUND");
  }

  const filter = {
    company: companyId,
    item: itemId,
  };

  if (query.type) {
    filter.type = query.type;
  }

  const [movements, total] = await Promise.all([
    InventoryMovement.find(filter)
      .sort({ createdAt: -1, _id: -1 })
      .skip((query.page - 1) * query.limit)
      .limit(query.limit)
      .populate("performedBy", "fullName email")
      .populate("workOrder", "workOrderNumber title status")
      .lean(),

    InventoryMovement.countDocuments(filter),
  ]);

  return {
    movements,
    pagination: toPagination(query.page, query.limit, total),
  };
};

// LIST WORK ORDER PARTS
export const listWorkOrderParts = async ({
  companyId,
  workOrderId,
  query,
  userId,
  role,
}) => {
  assertObjectId(companyId, "company identifier");

  assertObjectId(workOrderId, "work order identifier");

  await assertActiveCompany(companyId);

  const workOrder = await WorkOrder.findOne({
    _id: workOrderId,
    company: companyId,
  })
    .select("_id workOrderNumber title status assignedTo")
    .lean();

  if (!workOrder) {
    fail("Work order was not found.", 404, "WORK_ORDER_NOT_FOUND");
  }

  if (role === "TECHNICIAN") {
    if (!userId || String(workOrder.assignedTo) !== String(userId)) {
      fail(
        "You can only view parts for work orders assigned to you.",
        403,
        "WORK_ORDER_ASSIGNMENT_REQUIRED",
      );
    }
  } else {
    assertSupportedRole(role);
  }

  const filter = {
    company: companyId,
    workOrder: workOrderId,
    type: {
      $in: ["ISSUE", "RETURN"],
    },
  };

  const [movements, total] = await Promise.all([
    InventoryMovement.find(filter)
      .sort({ createdAt: -1, _id: -1 })
      .skip((query.page - 1) * query.limit)
      .limit(query.limit)
      .populate("item", "sku name unit")
      .populate("performedBy", "fullName email")
      .lean(),

    InventoryMovement.countDocuments(filter),
  ]);

  return {
    workOrder,
    movements,
    pagination: toPagination(query.page, query.limit, total),
  };
};
