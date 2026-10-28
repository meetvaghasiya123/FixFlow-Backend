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

const roundStockQuantity = (value) =>
  Math.round(value * STOCK_PRECISION_FACTOR) / STOCK_PRECISION_FACTOR;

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

const assertCompatibleUnitQuantity = (unit, quantity, fieldName) => {
  if (DISCRETE_UNITS.includes(unit) && !Number.isInteger(quantity)) {
    fail(
      `${fieldName} must be a whole number for unit ${unit}.`,
      400,
      "INVALID_DISCRETE_UNIT_QUANTITY",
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

  // Do not issue new parts to completed or cancelled work orders.
  // Returns remain possible so unused parts can be returned to stock.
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

export const createInventoryItem = async ({ companyId, userId, data }) => {
  validateActor({ companyId, userId });
  await assertActiveCompany(companyId);

  const openingQuantity = data.openingQuantity ?? 0;
  const unit = data.unit || "PIECE";
  const reorderLevel = data.reorderLevel ?? 0;

  assertValidStockQuantity(openingQuantity, {
    fieldName: "Opening quantity",
    allowZero: true,
  });

  assertValidStockQuantity(reorderLevel, {
    fieldName: "Reorder level",
    allowZero: true,
  });

  assertCompatibleUnitQuantity(unit, openingQuantity, "Opening quantity");

  assertCompatibleUnitQuantity(unit, reorderLevel, "Reorder level");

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
            unitCost: data.unitCost ?? 0,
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

export const listInventoryItems = async ({ companyId, query }) => {
  assertObjectId(companyId, "company identifier");
  await assertActiveCompany(companyId);

  const { page, limit, search, category, status, lowStock } = query;
  const filter = { company: companyId };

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

export const updateInventoryItem = async ({
  companyId,
  userId,
  itemId,
  data,
}) => {
  validateActor({ companyId, userId });
  assertObjectId(itemId, "inventory item identifier");
  await assertActiveCompany(companyId);

  // Quantity on hand can only change through inventory movements.
  // SKU is also excluded because the update validator does not permit it.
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

    assertValidStockQuantity(nextReorderLevel, {
      fieldName: "Reorder level",
      allowZero: true,
    });

    assertCompatibleUnitQuantity(
      nextUnit,
      item.quantityOnHand,
      "Current stock quantity",
    );

    assertCompatibleUnitQuantity(nextUnit, nextReorderLevel, "Reorder level");

    const updatedItem = await InventoryItem.findOneAndUpdate(
      {
        _id: item._id,
        company: companyId,
        status: "ACTIVE",
      },
      { $set: set },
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

  assertValidStockQuantity(data.quantity);
  await assertActiveCompany(companyId);

  return runTransaction(async (session) => {
    const item = await getActiveItem(companyId, itemId, session);

    assertCompatibleUnitQuantity(item.unit, data.quantity, "Movement quantity");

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

    assertCompatibleUnitQuantity(
      item.unit,
      quantityAfter,
      "Resulting stock quantity",
    );

    // Match the observed stock value and enforce sufficient stock for
    // outbound movements. $and avoids duplicate object keys.
    const stockFilter = {
      _id: item._id,
      company: companyId,
      status: "ACTIVE",
      $and: [
        { quantityOnHand: quantityBefore },
        ...(delta < 0 ? [{ quantityOnHand: { $gte: data.quantity } }] : []),
      ],
    };

    const updatedItem = await InventoryItem.findOneAndUpdate(
      stockFilter,
      {
        $inc: { quantityOnHand: delta },
        $set: { updatedBy: userId },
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
    type: { $in: ["ISSUE", "RETURN"] },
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

// import mongoose from "mongoose";

// import Asset from "../models/Asset.js";
// import Company from "../models/Company.js";
// import InventoryItem from "../models/InventoryItem.js";
// import InventoryMovement from "../models/InventoryMovement.js";
// import WorkOrder from "../models/WorkOrder.js";
// import AppError from "../utils/AppError.js";

// const fail = (message, statusCode, code) => {
//   throw new AppError(message, { statusCode, code });
// };

// const escapeRegex = (value) => value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

// const assertObjectId = (value, fieldName) => {
//   if (!mongoose.isValidObjectId(value)) {
//     fail(`Invalid ${fieldName}.`, 400, "INVALID_RESOURCE_IDENTIFIER");
//   }
// };

// const assertActiveCompany = async (companyId) => {
//   assertObjectId(companyId, "company identifier");

//   const company = await Company.findOne({
//     _id: companyId,
//     status: "ACTIVE",
//     platformStatus: { $ne: "SUSPENDED" },
//   })
//     .select("_id")
//     .lean();

//   if (!company) {
//     fail("Company is unavailable.", 403, "COMPANY_UNAVAILABLE");
//   }
// };

// const runTransaction = async (callback) => {
//   const session = await mongoose.startSession();

//   try {
//     let result;

//     await session.withTransaction(async () => {
//       result = await callback(session);
//     });

//     return result;
//   } finally {
//     await session.endSession();
//   }
// };

// const getActiveItem = async (companyId, itemId, session) => {
//   assertObjectId(itemId, "inventory item identifier");

//   const item = await InventoryItem.findOne({
//     _id: itemId,
//     company: companyId,
//     status: "ACTIVE",
//   }).session(session);

//   if (!item) {
//     fail(
//       "Inventory item was not found or is archived.",
//       404,
//       "INVENTORY_ITEM_NOT_FOUND",
//     );
//   }

//   return item;
// };

// const validateWorkOrder = async (
//   companyId,
//   workOrderId,
//   session,
//   userId,
//   role,
// ) => {
//   if (!workOrderId) return null;

//   assertObjectId(workOrderId, "work order identifier");

//   const workOrder = await WorkOrder.findOne({
//     _id: workOrderId,
//     company: companyId,
//   })
//     .select("_id status workOrderNumber assignedTo")
//     .session(session);

//   if (!workOrder) {
//     fail(
//       "Work order was not found in this company.",
//       404,
//       "WORK_ORDER_NOT_FOUND",
//     );
//   }

//   if (["COMPLETED", "CANCELLED"].includes(workOrder.status)) {
//     fail(
//       "Parts cannot be issued to a completed or cancelled work order.",
//       409,
//       "WORK_ORDER_NOT_OPEN_FOR_PARTS",
//     );
//   }

//   if (role === "TECHNICIAN") {
//     if (!userId || String(workOrder.assignedTo) !== String(userId)) {
//       fail(
//         "You can only manage parts for work orders assigned to you.",
//         403,
//         "WORK_ORDER_ASSIGNMENT_REQUIRED",
//       );
//     }
//   }

//   return workOrder;
// };

// const movementDelta = (type, quantity) => {
//   if (["RECEIPT", "RETURN", "ADJUSTMENT_IN"].includes(type)) {
//     return quantity;
//   }

//   if (["ISSUE", "ADJUSTMENT_OUT"].includes(type)) {
//     return -quantity;
//   }

//   fail("Unsupported inventory movement type.", 400, "INVALID_MOVEMENT_TYPE");
// };

// const validateActor = ({ companyId, userId }) => {
//   assertObjectId(companyId, "company identifier");
//   assertObjectId(userId, "user identifier");
// };

// const toPagination = (page, limit, total) => ({
//   page,
//   limit,
//   total,
//   totalPages: Math.ceil(total / limit),
//   hasNextPage: page * limit < total,
//   hasPreviousPage: page > 1,
// });

// export const createInventoryItem = async ({ companyId, userId, data }) => {
//   validateActor({ companyId, userId });
//   await assertActiveCompany(companyId);

//   try {
//     return await runTransaction(async (session) => {
//       const [item] = await InventoryItem.create(
//         [
//           {
//             company: companyId,
//             sku: data.sku,
//             name: data.name,
//             description: data.description || "",
//             category: data.category || "General",
//             manufacturer: data.manufacturer || "",
//             unit: data.unit || "PIECE",
//             quantityOnHand: data.openingQuantity ?? 0,
//             reorderLevel: data.reorderLevel ?? 0,
//             unitCost: data.unitCost ?? 0,
//             storageLocation: data.storageLocation || "",
//             createdBy: userId,
//             updatedBy: userId,
//           },
//         ],
//         { session },
//       );

//       if (item.quantityOnHand > 0) {
//         await InventoryMovement.create(
//           [
//             {
//               company: companyId,
//               item: item._id,
//               type: "RECEIPT",
//               quantity: item.quantityOnHand,
//               quantityBefore: 0,
//               quantityAfter: item.quantityOnHand,
//               reference: "OPENING_STOCK",
//               notes:
//                 "Initial stock recorded when the inventory item was created.",
//               performedBy: userId,
//             },
//           ],
//           { session },
//         );
//       }

//       return item;
//     });
//   } catch (error) {
//     if (error?.code === 11000) {
//       fail(
//         "An inventory item with this SKU already exists in this company.",
//         409,
//         "INVENTORY_SKU_ALREADY_EXISTS",
//       );
//     }

//     throw error;
//   }
// };

// export const listInventoryItems = async ({ companyId, query }) => {
//   assertObjectId(companyId, "company identifier");
//   await assertActiveCompany(companyId);

//   const { page, limit, search, category, status, lowStock } = query;
//   const filter = { company: companyId };

//   if (status) filter.status = status;
//   if (category) filter.category = category;

//   if (search) {
//     const pattern = new RegExp(escapeRegex(search), "i");

//     filter.$or = [
//       { sku: pattern },
//       { name: pattern },
//       { category: pattern },
//       { manufacturer: pattern },
//     ];
//   }

//   if (lowStock === "true") {
//     filter.$expr = { $lte: ["$quantityOnHand", "$reorderLevel"] };
//   } else if (lowStock === "false") {
//     filter.$expr = { $gt: ["$quantityOnHand", "$reorderLevel"] };
//   }

//   const [items, total] = await Promise.all([
//     InventoryItem.find(filter)
//       .sort({ name: 1, _id: 1 })
//       .skip((page - 1) * limit)
//       .limit(limit)
//       .populate("createdBy", "fullName email")
//       .populate("updatedBy", "fullName email")
//       .lean(),

//     InventoryItem.countDocuments(filter),
//   ]);

//   return { items, pagination: toPagination(page, limit, total) };
// };

// export const getInventoryItem = async ({ companyId, itemId }) => {
//   assertObjectId(itemId, "inventory item identifier");
//   await assertActiveCompany(companyId);

//   const item = await InventoryItem.findOne({
//     _id: itemId,
//     company: companyId,
//   })
//     .populate("createdBy", "fullName email")
//     .populate("updatedBy", "fullName email")
//     .lean();

//   if (!item) {
//     fail("Inventory item was not found.", 404, "INVENTORY_ITEM_NOT_FOUND");
//   }

//   return item;
// };

// export const updateInventoryItem = async ({
//   companyId,
//   userId,
//   itemId,
//   data,
// }) => {
//   validateActor({ companyId, userId });
//   assertObjectId(itemId, "inventory item identifier");
//   await assertActiveCompany(companyId);

//   // Stock quantity must only be changed through inventory movements.
//   const allowedFields = [
//     "sku",
//     "name",
//     "description",
//     "category",
//     "manufacturer",
//     "unit",
//     "reorderLevel",
//     "unitCost",
//     "storageLocation",
//   ];

//   const set = { updatedBy: userId };

//   for (const field of allowedFields) {
//     if (data[field] !== undefined) {
//       set[field] = data[field];
//     }
//   }

//   const item = await InventoryItem.findOneAndUpdate(
//     {
//       _id: itemId,
//       company: companyId,
//       status: "ACTIVE",
//     },
//     { $set: set },
//     { new: true, runValidators: true },
//   );

//   if (!item) {
//     fail(
//       "Active inventory item was not found.",
//       404,
//       "INVENTORY_ITEM_NOT_FOUND",
//     );
//   }

//   return item;
// };

// export const archiveInventoryItem = async ({
//   companyId,
//   userId,
//   itemId,
//   reason,
// }) => {
//   validateActor({ companyId, userId });
//   assertObjectId(itemId, "inventory item identifier");
//   await assertActiveCompany(companyId);

//   return runTransaction(async (session) => {
//     const item = await InventoryItem.findOne({
//       _id: itemId,
//       company: companyId,
//       status: "ACTIVE",
//     }).session(session);

//     if (!item) {
//       fail(
//         "Active inventory item was not found.",
//         404,
//         "INVENTORY_ITEM_NOT_FOUND",
//       );
//     }

//     if (item.quantityOnHand !== 0) {
//       fail(
//         "An item can only be archived after its stock reaches zero.",
//         409,
//         "INVENTORY_STOCK_REMAINS",
//       );
//     }

//     const update = {
//       $set: {
//         status: "ARCHIVED",
//         archivedAt: new Date(),
//         updatedBy: userId,
//       },
//     };

//     if (reason) {
//       update.$set.description = item.description
//         ? `${item.description}\nArchive reason: ${reason}`
//         : `Archive reason: ${reason}`;
//     }

//     const archived = await InventoryItem.findOneAndUpdate(
//       {
//         _id: item._id,
//         company: companyId,
//         status: "ACTIVE",
//         quantityOnHand: 0,
//       },
//       update,
//       {
//         new: true,
//         session,
//         runValidators: true,
//       },
//     );

//     if (!archived) {
//       fail(
//         "The inventory item changed during archiving. Please retry.",
//         409,
//         "INVENTORY_ITEM_UPDATE_CONFLICT",
//       );
//     }

//     return archived;
//   });
// };

// export const createInventoryMovement = async ({
//   companyId,
//   userId,
//   role,
//   itemId,
//   data,
// }) => {
//   validateActor({ companyId, userId });
//   assertObjectId(itemId, "inventory item identifier");
//   await assertActiveCompany(companyId);

//   return runTransaction(async (session) => {
//     const item = await getActiveItem(companyId, itemId, session);

//     const workOrder = await validateWorkOrder(
//       companyId,
//       data.workOrderId,
//       session,
//       userId,
//       role,
//     );

//     const delta = movementDelta(data.type, data.quantity);
//     const quantityBefore = item.quantityOnHand;
//     const quantityAfter = quantityBefore + delta;

//     if (quantityAfter < 0) {
//       fail(
//         "Insufficient stock. The requested quantity exceeds available stock.",
//         409,
//         "INSUFFICIENT_INVENTORY_STOCK",
//       );
//     }

//     // Match the observed quantity as well as the item identity. This prevents
//     // writing a movement based on a stale quantity snapshot.
//     const updatedItem = await InventoryItem.findOneAndUpdate(
//       {
//         _id: item._id,
//         company: companyId,
//         status: "ACTIVE",
//         quantityOnHand: quantityBefore,
//         ...(delta < 0
//           ? { quantityOnHand: { $gte: data.quantity, $eq: quantityBefore } }
//           : {}),
//       },
//       {
//         $inc: { quantityOnHand: delta },
//         $set: { updatedBy: userId },
//       },
//       {
//         new: true,
//         session,
//         runValidators: true,
//       },
//     );

//     if (!updatedItem) {
//       fail(
//         "Stock changed during this operation. Please retry.",
//         409,
//         "INVENTORY_STOCK_CONFLICT",
//       );
//     }

//     const [movement] = await InventoryMovement.create(
//       [
//         {
//           company: companyId,
//           item: item._id,
//           type: data.type,
//           quantity: data.quantity,
//           quantityBefore,
//           quantityAfter: updatedItem.quantityOnHand,
//           workOrder: workOrder?._id,
//           reference: data.reference || "",
//           notes: data.notes || "",
//           performedBy: userId,
//         },
//       ],
//       { session },
//     );

//     return { item: updatedItem, movement };
//   });
// };

// export const listInventoryMovements = async ({ companyId, itemId, query }) => {
//   assertObjectId(itemId, "inventory item identifier");
//   await assertActiveCompany(companyId);

//   const item = await InventoryItem.findOne({
//     _id: itemId,
//     company: companyId,
//   })
//     .select("_id")
//     .lean();

//   if (!item) {
//     fail("Inventory item was not found.", 404, "INVENTORY_ITEM_NOT_FOUND");
//   }

//   const filter = { company: companyId, item: itemId };
//   if (query.type) filter.type = query.type;

//   const [movements, total] = await Promise.all([
//     InventoryMovement.find(filter)
//       .sort({ createdAt: -1, _id: -1 })
//       .skip((query.page - 1) * query.limit)
//       .limit(query.limit)
//       .populate("performedBy", "fullName email")
//       .populate("workOrder", "workOrderNumber title status")
//       .lean(),

//     InventoryMovement.countDocuments(filter),
//   ]);

//   return {
//     movements,
//     pagination: toPagination(query.page, query.limit, total),
//   };
// };

// export const listWorkOrderParts = async ({
//   companyId,
//   workOrderId,
//   query,
//   userId,
//   role,
// }) => {
//   assertObjectId(workOrderId, "work order identifier");
//   await assertActiveCompany(companyId);

//   const workOrder = await WorkOrder.findOne({
//     _id: workOrderId,
//     company: companyId,
//   })
//     .select("_id workOrderNumber title status assignedTo")
//     .lean();

//   if (!workOrder) {
//     fail("Work order was not found.", 404, "WORK_ORDER_NOT_FOUND");
//   }

//   if (
//     role === "TECHNICIAN" &&
//     String(workOrder.assignedTo) !== String(userId)
//   ) {
//     fail(
//       "You can only view parts for work orders assigned to you.",
//       403,
//       "WORK_ORDER_ASSIGNMENT_REQUIRED",
//     );
//   }

//   const filter = {
//     company: companyId,
//     workOrder: workOrderId,
//     type: { $in: ["ISSUE", "RETURN"] },
//   };

//   const [movements, total] = await Promise.all([
//     InventoryMovement.find(filter)
//       .sort({ createdAt: -1, _id: -1 })
//       .skip((query.page - 1) * query.limit)
//       .limit(query.limit)
//       .populate("item", "sku name unit")
//       .populate("performedBy", "fullName email")
//       .lean(),

//     InventoryMovement.countDocuments(filter),
//   ]);

//   return {
//     workOrder,
//     movements,
//     pagination: toPagination(query.page, query.limit, total),
//   };
// };

// // import mongoose from "mongoose";

// // import InventoryItem from "../models/InventoryItem.js";
// // import InventoryMovement from "../models/InventoryMovement.js";
// // import WorkOrder from "../models/WorkOrder.js";
// // import AppError from "../utils/AppError.js";

// // const fail = (message, statusCode, code) => {
// //   throw new AppError(message, { statusCode, code });
// // };

// // const escapeRegex = (value) => value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

// // const getObjectId = (value) => {
// //   if (value instanceof mongoose.Types.ObjectId) return value;
// //   return new mongoose.Types.ObjectId(value);
// // };

// // const runTransaction = async (callback) => {
// //   const session = await mongoose.startSession();

// //   try {
// //     let result;

// //     await session.withTransaction(async () => {
// //       result = await callback(session);
// //     });

// //     return result;
// //   } finally {
// //     await session.endSession();
// //   }
// // };

// // const getActiveItem = async (companyId, itemId, session) => {
// //   const item = await InventoryItem.findOne({
// //     _id: itemId,
// //     company: companyId,
// //     status: "ACTIVE",
// //   }).session(session || null);

// //   if (!item) {
// //     fail(
// //       "Inventory item was not found or is archived.",
// //       404,
// //       "INVENTORY_ITEM_NOT_FOUND",
// //     );
// //   }

// //   return item;
// // };

// // // const validateWorkOrder = async (companyId, workOrderId, session) => {
// // //   if (!workOrderId) return null;

// // //   const workOrder = await WorkOrder.findOne({
// // //     _id: workOrderId,
// // //     company: companyId,
// // //   })
// // //     .select("_id status workOrderNumber")
// // //     .session(session || null);

// // //   if (!workOrder) {
// // //     fail(
// // //       "Work order was not found in this company.",
// // //       404,
// // //       "WORK_ORDER_NOT_FOUND",
// // //     );
// // //   }

// // //   if (["COMPLETED", "CANCELLED"].includes(workOrder.status)) {
// // //     fail(
// // //       "Parts cannot be issued to a completed or cancelled work order.",
// // //       409,
// // //       "WORK_ORDER_NOT_OPEN_FOR_PARTS",
// // //     );
// // //   }

// // //   return workOrder;
// // // };

// // const validateWorkOrder = async (
// //   companyId,
// //   workOrderId,
// //   session,
// //   userId,
// //   role,
// // ) => {
// //   if (!workOrderId) return null;

// //   const workOrder = await WorkOrder.findOne({
// //     _id: workOrderId,
// //     company: companyId,
// //   })
// //     .select("_id status workOrderNumber assignedTo")
// //     .session(session || null);

// //   if (!workOrder) {
// //     fail(
// //       "Work order was not found in this company.",
// //       404,
// //       "WORK_ORDER_NOT_FOUND",
// //     );
// //   }

// //   if (["COMPLETED", "CANCELLED"].includes(workOrder.status)) {
// //     fail(
// //       "Parts cannot be issued to a completed or cancelled work order.",
// //       409,
// //       "WORK_ORDER_NOT_OPEN_FOR_PARTS",
// //     );
// //   }

// //   if (
// //     role === "TECHNICIAN" &&
// //     String(workOrder.assignedTo) !== String(userId)
// //   ) {
// //     fail(
// //       "You can only manage parts for work orders assigned to you.",
// //       403,
// //       "WORK_ORDER_ASSIGNMENT_REQUIRED",
// //     );
// //   }

// //   return workOrder;
// // };

// // const movementDelta = (type, quantity) => {
// //   if (["RECEIPT", "RETURN", "ADJUSTMENT_IN"].includes(type)) {
// //     return quantity;
// //   }

// //   return -quantity;
// // };

// // export const createInventoryItem = async ({ companyId, userId, data }) => {
// //   try {
// //     return await runTransaction(async (session) => {
// //       const [item] = await InventoryItem.create(
// //         [
// //           {
// //             company: companyId,
// //             sku: data.sku,
// //             name: data.name,
// //             description: data.description || "",
// //             category: data.category || "General",
// //             manufacturer: data.manufacturer || "",
// //             unit: data.unit || "PIECE",
// //             quantityOnHand: data.openingQuantity ?? 0,
// //             reorderLevel: data.reorderLevel ?? 0,
// //             unitCost: data.unitCost ?? 0,
// //             storageLocation: data.storageLocation || "",
// //             createdBy: userId,
// //             updatedBy: userId,
// //           },
// //         ],
// //         { session },
// //       );

// //       if (item.quantityOnHand > 0) {
// //         await InventoryMovement.create(
// //           [
// //             {
// //               company: companyId,
// //               item: item._id,
// //               type: "RECEIPT",
// //               quantity: item.quantityOnHand,
// //               quantityBefore: 0,
// //               quantityAfter: item.quantityOnHand,
// //               reference: "OPENING_STOCK",
// //               notes:
// //                 "Initial stock recorded when the inventory item was created.",
// //               performedBy: userId,
// //             },
// //           ],
// //           { session },
// //         );
// //       }

// //       return item;
// //     });
// //   } catch (error) {
// //     if (error?.code === 11000) {
// //       fail(
// //         "An inventory item with this SKU already exists in this company.",
// //         409,
// //         "INVENTORY_SKU_ALREADY_EXISTS",
// //       );
// //     }

// //     throw error;
// //   }
// // };

// // export const listInventoryItems = async ({ companyId, query }) => {
// //   const { page, limit, search, category, status, lowStock } = query;

// //   const filter = {
// //     company: companyId,
// //     status,
// //   };

// //   if (category) {
// //     filter.category = category;
// //   }

// //   if (search) {
// //     const pattern = new RegExp(escapeRegex(search), "i");
// //     filter.$or = [
// //       { sku: pattern },
// //       { name: pattern },
// //       { category: pattern },
// //       { manufacturer: pattern },
// //     ];
// //   }

// //   if (lowStock === "true") {
// //     filter.$expr = {
// //       $lte: ["$quantityOnHand", "$reorderLevel"],
// //     };
// //   } else if (lowStock === "false") {
// //     filter.$expr = {
// //       $gt: ["$quantityOnHand", "$reorderLevel"],
// //     };
// //   }

// //   const [items, total] = await Promise.all([
// //     InventoryItem.find(filter)
// //       .sort({ name: 1, _id: 1 })
// //       .skip((page - 1) * limit)
// //       .limit(limit)
// //       .populate("createdBy", "fullName email")
// //       .populate("updatedBy", "fullName email")
// //       .lean(),

// //     InventoryItem.countDocuments(filter),
// //   ]);

// //   return {
// //     items,
// //     pagination: {
// //       page,
// //       limit,
// //       total,
// //       totalPages: Math.ceil(total / limit),
// //     },
// //   };
// // };

// // export const getInventoryItem = async ({ companyId, itemId }) => {
// //   const item = await InventoryItem.findOne({
// //     _id: itemId,
// //     company: companyId,
// //   })
// //     .populate("createdBy", "fullName email")
// //     .populate("updatedBy", "fullName email")
// //     .lean();

// //   if (!item) {
// //     fail("Inventory item was not found.", 404, "INVENTORY_ITEM_NOT_FOUND");
// //   }

// //   return item;
// // };

// // export const updateInventoryItem = async ({
// //   companyId,
// //   userId,
// //   itemId,
// //   data,
// // }) => {
// //   const item = await InventoryItem.findOneAndUpdate(
// //     {
// //       _id: itemId,
// //       company: companyId,
// //       status: "ACTIVE",
// //     },
// //     {
// //       $set: {
// //         ...data,
// //         updatedBy: userId,
// //       },
// //     },
// //     {
// //       new: true,
// //       runValidators: true,
// //     },
// //   );

// //   if (!item) {
// //     fail(
// //       "Active inventory item was not found.",
// //       404,
// //       "INVENTORY_ITEM_NOT_FOUND",
// //     );
// //   }

// //   return item;
// // };

// // export const archiveInventoryItem = async ({
// //   companyId,
// //   userId,
// //   itemId,
// //   reason,
// // }) => {
// //   return runTransaction(async (session) => {
// //     const item = await InventoryItem.findOne({
// //       _id: itemId,
// //       company: companyId,
// //       status: "ACTIVE",
// //     }).session(session);

// //     if (!item) {
// //       fail(
// //         "Active inventory item was not found.",
// //         404,
// //         "INVENTORY_ITEM_NOT_FOUND",
// //       );
// //     }

// //     if (item.quantityOnHand !== 0) {
// //       fail(
// //         "An item can only be archived after its stock reaches zero.",
// //         409,
// //         "INVENTORY_STOCK_REMAINS",
// //       );
// //     }

// //     item.status = "ARCHIVED";
// //     item.archivedAt = new Date();
// //     item.updatedBy = userId;

// //     if (reason) {
// //       item.description = item.description
// //         ? `${item.description}\nArchive reason: ${reason}`
// //         : `Archive reason: ${reason}`;
// //     }

// //     await item.save({ session });

// //     return item;
// //   });
// // };

// // export const createInventoryMovement = async ({
// //   companyId,
// //   userId,
// //   itemId,
// //   data,
// // }) => {
// //   return runTransaction(async (session) => {
// //     const item = await getActiveItem(companyId, itemId, session);

// //     let workOrder = null;

// //     if (data.workOrderId) {
// //       workOrder = await validateWorkOrder(
// //         companyId,
// //         data.workOrderId,
// //         session,
// //         userId,
// //         role,
// //       );
// //     }

// //     const delta = movementDelta(data.type, data.quantity);
// //     const quantityBefore = item.quantityOnHand;
// //     const quantityAfter = quantityBefore + delta;

// //     if (quantityAfter < 0) {
// //       fail(
// //         "Insufficient stock. The requested quantity exceeds available stock.",
// //         409,
// //         "INSUFFICIENT_INVENTORY_STOCK",
// //       );
// //     }

// //     const updatedItem = await InventoryItem.findOneAndUpdate(
// //       {
// //         _id: item._id,
// //         company: companyId,
// //         status: "ACTIVE",
// //         ...(delta < 0 ? { quantityOnHand: { $gte: data.quantity } } : {}),
// //       },
// //       {
// //         $inc: { quantityOnHand: delta },
// //         $set: { updatedBy: userId },
// //       },
// //       {
// //         new: true,
// //         session,
// //         runValidators: true,
// //       },
// //     );

// //     if (!updatedItem) {
// //       fail(
// //         "Stock changed during this operation. Please retry.",
// //         409,
// //         "INVENTORY_STOCK_CONFLICT",
// //       );
// //     }

// //     const [movement] = await InventoryMovement.create(
// //       [
// //         {
// //           company: companyId,
// //           item: item._id,
// //           type: data.type,
// //           quantity: data.quantity,
// //           quantityBefore,
// //           quantityAfter: updatedItem.quantityOnHand,
// //           workOrder: workOrder?._id,
// //           reference: data.reference || "",
// //           notes: data.notes || "",
// //           performedBy: userId,
// //         },
// //       ],
// //       { session },
// //     );

// //     return {
// //       item: updatedItem,
// //       movement,
// //     };
// //   });
// // };

// // export const listInventoryMovements = async ({ companyId, itemId, query }) => {
// //   const item = await InventoryItem.findOne({
// //     _id: itemId,
// //     company: companyId,
// //   })
// //     .select("_id")
// //     .lean();

// //   if (!item) {
// //     fail("Inventory item was not found.", 404, "INVENTORY_ITEM_NOT_FOUND");
// //   }

// //   const filter = {
// //     company: companyId,
// //     item: itemId,
// //   };

// //   if (query.type) {
// //     filter.type = query.type;
// //   }

// //   const [movements, total] = await Promise.all([
// //     InventoryMovement.find(filter)
// //       .sort({ createdAt: -1, _id: -1 })
// //       .skip((query.page - 1) * query.limit)
// //       .limit(query.limit)
// //       .populate("performedBy", "fullName email")
// //       .populate("workOrder", "workOrderNumber title status")
// //       .lean(),

// //     InventoryMovement.countDocuments(filter),
// //   ]);

// //   return {
// //     movements,
// //     pagination: {
// //       page: query.page,
// //       limit: query.limit,
// //       total,
// //       totalPages: Math.ceil(total / query.limit),
// //     },
// //   };
// // };

// // export const listWorkOrderParts = async ({ companyId, workOrderId, query }) => {
// //   const workOrder = await WorkOrder.findOne({
// //     _id: workOrderId,
// //     company: companyId,
// //   })
// //     .select("_id workOrderNumber title status")
// //     .lean();

// //   if (!workOrder) {
// //     fail("Work order was not found.", 404, "WORK_ORDER_NOT_FOUND");
// //   }

// //   const filter = {
// //     company: companyId,
// //     workOrder: workOrderId,
// //     type: { $in: ["ISSUE", "RETURN"] },
// //   };

// //   const [movements, total] = await Promise.all([
// //     InventoryMovement.find(filter)
// //       .sort({ createdAt: -1, _id: -1 })
// //       .skip((query.page - 1) * query.limit)
// //       .limit(query.limit)
// //       .populate("item", "sku name unit")
// //       .populate("performedBy", "fullName email")
// //       .lean(),

// //     InventoryMovement.countDocuments(filter),
// //   ]);

// //   return {
// //     workOrder,
// //     movements,
// //     pagination: {
// //       page: query.page,
// //       limit: query.limit,
// //       total,
// //       totalPages: Math.ceil(total / query.limit),
// //     },
// //   };
// // };
