import mongoose from "mongoose";

import Company from "../models/Company.js";
import Vendor from "../models/Vendor.js";
import PurchaseOrder from "../models/PurchaseOrder.js";
import PurchaseOrderCounter from "../models/PurchaseOrderCounter.js";
import PurchaseOrderReceipt from "../models/PurchaseOrderReceipt.js";
import InventoryItem from "../models/InventoryItem.js";
import InventoryMovement from "../models/InventoryMovement.js";

import AppError from "../utils/AppError.js";

const fail = (message, statusCode, code) => {
  throw new AppError(message, { statusCode, code });
};

const escapeRegex = (value) => value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

const roundMoney = (value) => Math.round((value + Number.EPSILON) * 100) / 100;

const isValidId = (value) => mongoose.isValidObjectId(value);

const assertId = (value, fieldName) => {
  if (!isValidId(value)) {
    fail(`Invalid ${fieldName}.`, 400, "INVALID_ID");
  }
};

const assertUserId = (userId) => {
  if (!isValidId(userId)) {
    fail(
      "An authenticated company member is required.",
      401,
      "AUTHENTICATION_REQUIRED",
    );
  }
};

const assertCompanyId = (companyId) => {
  if (!isValidId(companyId)) {
    fail(
      "A valid company context is required.",
      403,
      "COMPANY_CONTEXT_REQUIRED",
    );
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

const assertActiveCompany = async (companyId, session) => {
  assertCompanyId(companyId);

  const companyQuery = Company.findOne({
    _id: companyId,
    status: "ACTIVE",
    platformStatus: { $ne: "SUSPENDED" },
  }).select("_id");

  if (session) companyQuery.session(session);

  const company = await companyQuery.lean();

  if (!company) {
    fail(
      "This company is inactive or suspended and cannot perform purchasing operations.",
      403,
      "COMPANY_INACTIVE",
    );
  }

  return company;
};

const assertPositiveQuantity = (quantity, fieldName = "quantity") => {
  if (
    typeof quantity !== "number" ||
    !Number.isFinite(quantity) ||
    quantity <= 0
  ) {
    fail(`${fieldName} must be a positive number.`, 400, "INVALID_QUANTITY");
  }
};

const assertMoney = (value, fieldName, { optional = false } = {}) => {
  if (optional && value === undefined) return;

  if (
    typeof value !== "number" ||
    !Number.isFinite(value) ||
    value < 0 ||
    Math.abs(value * 100 - Math.round(value * 100)) > 1e-7
  ) {
    fail(
      `${fieldName} must be a non-negative amount with at most two decimal places.`,
      400,
      "INVALID_MONEY_AMOUNT",
    );
  }
};

const nextOrderNumber = async (companyId, session) => {
  const counter = await PurchaseOrderCounter.findOneAndUpdate(
    { company: companyId },
    { $inc: { sequence: 1 } },
    {
      new: true,
      upsert: true,
      setDefaultsOnInsert: true,
      session,
    },
  );

  if (
    !counter ||
    !Number.isSafeInteger(counter.sequence) ||
    counter.sequence < 1
  ) {
    fail(
      "Could not allocate a purchase-order number.",
      500,
      "PURCHASE_ORDER_NUMBER_ALLOCATION_FAILED",
    );
  }

  return `PO-${String(counter.sequence).padStart(6, "0")}`;
};

const requireVendor = async (companyId, vendorId, session, active = true) => {
  assertId(vendorId, "vendor ID");

  const filter = { _id: vendorId, company: companyId };

  if (active) filter.status = "ACTIVE";

  const query = Vendor.findOne(filter);

  if (session) query.session(session);

  const vendor = await query;

  if (!vendor) {
    fail(
      active ? "Active vendor was not found." : "Vendor was not found.",
      404,
      "VENDOR_NOT_FOUND",
    );
  }

  return vendor;
};

const requirePurchaseOrder = async (companyId, purchaseOrderId, session) => {
  assertId(purchaseOrderId, "purchase-order ID");

  const query = PurchaseOrder.findOne({
    _id: purchaseOrderId,
    company: companyId,
  });

  if (session) query.session(session);

  const order = await query;

  if (!order) {
    fail("Purchase order was not found.", 404, "PURCHASE_ORDER_NOT_FOUND");
  }

  return order;
};

const toPagination = (page, limit, total) => ({
  page,
  limit,
  total,
  totalPages: Math.ceil(total / limit),
});

// ---------------- Vendor management ----------------

export const createVendor = async ({ companyId, userId, data }) => {
  assertUserId(userId);
  await assertActiveCompany(companyId);

  try {
    const [vendor] = await Vendor.create([
      {
        ...data,
        company: companyId,
        createdBy: userId,
        updatedBy: userId,
      },
    ]);

    return vendor;
  } catch (error) {
    if (error?.code === 11000) {
      fail(
        "A vendor with this code already exists in your company.",
        409,
        "VENDOR_CODE_ALREADY_EXISTS",
      );
    }

    throw error;
  }
};

export const listVendors = async ({ companyId, query }) => {
  await assertActiveCompany(companyId);

  const { page, limit, search, status } = query;
  const filter = { company: companyId };

  if (status) filter.status = status;

  if (search) {
    const pattern = new RegExp(escapeRegex(search), "i");

    filter.$or = [
      { name: pattern },
      { code: pattern },
      { email: pattern },
      { contactPerson: pattern },
    ];
  }

  const [vendors, total] = await Promise.all([
    Vendor.find(filter)
      .sort({ name: 1, _id: 1 })
      .skip((page - 1) * limit)
      .limit(limit)
      .lean(),
    Vendor.countDocuments(filter),
  ]);

  return {
    vendors,
    pagination: toPagination(page, limit, total),
  };
};

export const getVendor = async ({ companyId, vendorId }) => {
  await assertActiveCompany(companyId);
  assertId(vendorId, "vendor ID");

  const vendor = await Vendor.findOne({
    _id: vendorId,
    company: companyId,
  }).lean();

  if (!vendor) {
    fail("Vendor was not found.", 404, "VENDOR_NOT_FOUND");
  }

  return vendor;
};

export const updateVendor = async ({ companyId, userId, vendorId, data }) => {
  assertUserId(userId);
  await assertActiveCompany(companyId);
  assertId(vendorId, "vendor ID");

  // Only vendor-editable fields can be updated.
  const allowedFields = [
    "name",
    "code",
    "email",
    "phone",
    "contactPerson",
    "taxNumber",
    "website",
    "address",
    "paymentTerms",
    "notes",
    "status",
  ];

  const updates = {};

  for (const field of allowedFields) {
    if (Object.hasOwn(data, field)) {
      updates[field] = data[field];
    }
  }

  updates.updatedBy = userId;

  try {
    const vendor = await Vendor.findOneAndUpdate(
      { _id: vendorId, company: companyId },
      { $set: updates },
      { new: true, runValidators: true },
    );

    if (!vendor) {
      fail("Vendor was not found.", 404, "VENDOR_NOT_FOUND");
    }

    return vendor;
  } catch (error) {
    if (error?.code === 11000) {
      fail(
        "A vendor with this code already exists in your company.",
        409,
        "VENDOR_CODE_ALREADY_EXISTS",
      );
    }

    throw error;
  }
};

// ---------------- Purchase order creation and queries ----------------

export const createPurchaseOrder = async ({ companyId, userId, data }) => {
  assertUserId(userId);
  assertCompanyId(companyId);

  if (!Array.isArray(data.items) || data.items.length === 0) {
    fail(
      "A purchase order must contain at least one item.",
      400,
      "PURCHASE_ORDER_ITEMS_REQUIRED",
    );
  }

  if (data.taxAmount !== undefined) {
    assertMoney(data.taxAmount, "Tax amount");
  }

  if (data.shippingAmount !== undefined) {
    assertMoney(data.shippingAmount, "Shipping amount");
  }

  if (data.items.length > 500) {
    fail(
      "A purchase order cannot contain more than 500 lines.",
      400,
      "PURCHASE_ORDER_TOO_MANY_LINES",
    );
  }

  try {
    return await runTransaction(async (session) => {
      await assertActiveCompany(companyId, session);
      await requireVendor(companyId, data.vendorId, session);

      const itemIds = data.items.map((line) => {
        assertId(line.itemId, "inventory item ID");
        assertPositiveQuantity(line.quantity, "Ordered quantity");
        assertMoney(line.unitCost, "Unit cost");

        return String(line.itemId);
      });

      if (new Set(itemIds).size !== itemIds.length) {
        fail(
          "Each inventory item can appear only once in a purchase order.",
          400,
          "DUPLICATE_PURCHASE_ORDER_ITEM",
        );
      }

      const inventoryItems = await InventoryItem.find({
        _id: { $in: itemIds },
        company: companyId,
        status: "ACTIVE",
      }).session(session);

      if (inventoryItems.length !== itemIds.length) {
        fail(
          "One or more inventory items were not found or are archived.",
          400,
          "PURCHASE_ORDER_ITEM_INVALID",
        );
      }

      const itemById = new Map(
        inventoryItems.map((item) => [String(item._id), item]),
      );

      const lines = data.items.map((line) => {
        const item = itemById.get(String(line.itemId));
        const unitCost = roundMoney(line.unitCost);
        const lineTotal = roundMoney(line.quantity * unitCost);

        if (!Number.isFinite(lineTotal)) {
          fail(
            "Purchase order amount is invalid.",
            400,
            "INVALID_ORDER_AMOUNT",
          );
        }

        return {
          item: item._id,
          sku: item.sku,
          itemName: item.name,
          unit: item.unit,
          orderedQuantity: line.quantity,
          receivedQuantity: 0,
          unitCost,
          lineTotal,
        };
      });

      const subtotal = roundMoney(
        lines.reduce((sum, line) => sum + line.lineTotal, 0),
      );

      const taxAmount = roundMoney(data.taxAmount ?? 0);
      const shippingAmount = roundMoney(data.shippingAmount ?? 0);
      const totalAmount = roundMoney(subtotal + taxAmount + shippingAmount);

      if (
        ![subtotal, taxAmount, shippingAmount, totalAmount].every(
          Number.isFinite,
        )
      ) {
        fail("Purchase order amount is invalid.", 400, "INVALID_ORDER_AMOUNT");
      }

      const currency = (data.currency || "INR").toUpperCase();

      if (!/^[A-Z]{3}$/.test(currency)) {
        fail("Currency must be a three-letter code.", 400, "INVALID_CURRENCY");
      }

      let expectedDeliveryAt;

      if (data.expectedDeliveryAt) {
        expectedDeliveryAt = new Date(data.expectedDeliveryAt);

        if (Number.isNaN(expectedDeliveryAt.getTime())) {
          fail(
            "Expected delivery date is invalid.",
            400,
            "INVALID_EXPECTED_DELIVERY_DATE",
          );
        }
      }

      const orderNumber = await nextOrderNumber(companyId, session);

      const [order] = await PurchaseOrder.create(
        [
          {
            company: companyId,
            orderNumber,
            vendor: data.vendorId,
            items: lines,
            currency,
            subtotal,
            taxAmount,
            shippingAmount,
            totalAmount,
            expectedDeliveryAt,
            notes: data.notes || "",
            createdBy: userId,
            updatedBy: userId,
            status: "DRAFT",
          },
        ],
        { session },
      );

      return order;
    });
  } catch (error) {
    if (error?.code === 11000) {
      fail(
        "A purchase order number already exists. Please retry.",
        409,
        "PURCHASE_ORDER_NUMBER_CONFLICT",
      );
    }

    throw error;
  }
};

export const listPurchaseOrders = async ({ companyId, query }) => {
  await assertActiveCompany(companyId);

  const { page, limit, status, vendorId, search } = query;
  const filter = { company: companyId };

  if (status) filter.status = status;

  if (vendorId) {
    assertId(vendorId, "vendor ID");
    filter.vendor = vendorId;
  }

  if (search) {
    filter.orderNumber = new RegExp(escapeRegex(search), "i");
  }

  const [orders, total] = await Promise.all([
    PurchaseOrder.find(filter)
      .sort({ createdAt: -1, _id: -1 })
      .skip((page - 1) * limit)
      .limit(limit)
      .populate("vendor", "name code email")
      .populate("createdBy", "fullName email")
      .lean(),
    PurchaseOrder.countDocuments(filter),
  ]);

  return {
    orders,
    pagination: toPagination(page, limit, total),
  };
};

export const getPurchaseOrder = async ({ companyId, purchaseOrderId }) => {
  await assertActiveCompany(companyId);
  assertId(purchaseOrderId, "purchase-order ID");

  const order = await PurchaseOrder.findOne({
    _id: purchaseOrderId,
    company: companyId,
  })
    .populate("vendor", "name code email phone contactPerson address")
    .populate("createdBy", "fullName email")
    .populate("submittedBy", "fullName email")
    .populate("approvedBy", "fullName email")
    .populate("updatedBy", "fullName email")
    .lean();

  if (!order) {
    fail("Purchase order was not found.", 404, "PURCHASE_ORDER_NOT_FOUND");
  }

  return order;
};

// ---------------- Purchase order workflow ----------------

// Conditional updates ensure the order is still in the expected state
// at the moment the transition is committed.
const transitionPurchaseOrder = async ({
  companyId,
  userId,
  purchaseOrderId,
  expectedStatus,
  updates,
}) => {
  assertUserId(userId);
  await assertActiveCompany(companyId);
  assertId(purchaseOrderId, "purchase-order ID");

  const order = await PurchaseOrder.findOneAndUpdate(
    {
      _id: purchaseOrderId,
      company: companyId,
      status: expectedStatus,
    },
    {
      $set: {
        ...updates,
        updatedBy: userId,
      },
    },
    {
      new: true,
      runValidators: true,
    },
  );

  if (order) return order;

  const existing = await PurchaseOrder.findOne({
    _id: purchaseOrderId,
    company: companyId,
  }).select("status");

  if (!existing) {
    fail("Purchase order was not found.", 404, "PURCHASE_ORDER_NOT_FOUND");
  }

  fail(
    "The purchase order status changed or the requested transition is not allowed.",
    409,
    "PURCHASE_ORDER_INVALID_TRANSITION",
  );
};

export const submitPurchaseOrder = async ({
  companyId,
  userId,
  purchaseOrderId,
}) =>
  transitionPurchaseOrder({
    companyId,
    userId,
    purchaseOrderId,
    expectedStatus: "DRAFT",
    updates: {
      status: "SUBMITTED",
      submittedBy: userId,
      submittedAt: new Date(),
    },
  });

export const approvePurchaseOrder = async ({
  companyId,
  userId,
  purchaseOrderId,
}) =>
  transitionPurchaseOrder({
    companyId,
    userId,
    purchaseOrderId,
    expectedStatus: "SUBMITTED",
    updates: {
      status: "APPROVED",
      approvedBy: userId,
      approvedAt: new Date(),
    },
  });

export const markPurchaseOrderOrdered = async ({
  companyId,
  userId,
  purchaseOrderId,
}) =>
  transitionPurchaseOrder({
    companyId,
    userId,
    purchaseOrderId,
    expectedStatus: "APPROVED",
    updates: {
      status: "ORDERED",
      orderedAt: new Date(),
    },
  });

export const cancelPurchaseOrder = async ({
  companyId,
  userId,
  purchaseOrderId,
  reason,
}) => {
  assertUserId(userId);
  await assertActiveCompany(companyId);
  assertId(purchaseOrderId, "purchase-order ID");

  const order = await PurchaseOrder.findOne({
    _id: purchaseOrderId,
    company: companyId,
  }).select("status items.receivedQuantity");

  if (!order) {
    fail("Purchase order was not found.", 404, "PURCHASE_ORDER_NOT_FOUND");
  }

  if (!["DRAFT", "SUBMITTED", "APPROVED", "ORDERED"].includes(order.status)) {
    fail(
      "This purchase order cannot be cancelled in its current state.",
      409,
      "PURCHASE_ORDER_INVALID_TRANSITION",
    );
  }

  if (order.items.some((line) => line.receivedQuantity > 0)) {
    fail(
      "A purchase order with received goods cannot be cancelled.",
      409,
      "PURCHASE_ORDER_HAS_RECEIPTS",
    );
  }

  const updated = await PurchaseOrder.findOneAndUpdate(
    {
      _id: purchaseOrderId,
      company: companyId,
      status: order.status,
      "items.receivedQuantity": { $not: { $gt: 0 } },
    },
    {
      $set: {
        status: "CANCELLED",
        cancelledBy: userId,
        cancelledAt: new Date(),
        cancellationReason: reason || "",
        updatedBy: userId,
      },
    },
    {
      new: true,
      runValidators: true,
    },
  );

  if (!updated) {
    fail(
      "The purchase order changed before cancellation. Refresh and try again.",
      409,
      "PURCHASE_ORDER_CONCURRENT_MODIFICATION",
    );
  }

  return updated;
};

// ---------------- Receiving goods ----------------

export const receivePurchaseOrder = async ({
  companyId,
  userId,
  purchaseOrderId,
  data,
}) => {
  assertUserId(userId);
  assertId(purchaseOrderId, "purchase-order ID");

  if (!Array.isArray(data.items) || data.items.length === 0) {
    fail(
      "At least one receipt line is required.",
      400,
      "RECEIPT_ITEMS_REQUIRED",
    );
  }

  const seenLineIds = new Set();

  for (const receivedLine of data.items) {
    assertId(receivedLine.purchaseOrderLineId, "purchase-order line ID");
    assertPositiveQuantity(receivedLine.quantityReceived, "Received quantity");

    const lineId = String(receivedLine.purchaseOrderLineId);

    if (seenLineIds.has(lineId)) {
      fail(
        "Each purchase-order line can appear only once per receipt.",
        400,
        "DUPLICATE_PURCHASE_ORDER_RECEIPT_LINE",
      );
    }

    seenLineIds.add(lineId);
  }

  try {
    return await runTransaction(async (session) => {
      await assertActiveCompany(companyId, session);

      const order = await requirePurchaseOrder(
        companyId,
        purchaseOrderId,
        session,
      );

      if (!["ORDERED", "PARTIALLY_RECEIVED"].includes(order.status)) {
        fail(
          "Goods can only be received for an ordered purchase order.",
          409,
          "PURCHASE_ORDER_NOT_RECEIVABLE",
        );
      }

      const lineById = new Map(
        order.items.map((line) => [String(line._id), line]),
      );

      const receiptLines = [];

      for (const receivedLine of data.items) {
        const line = lineById.get(String(receivedLine.purchaseOrderLineId));

        if (!line) {
          fail(
            "A receipt line does not belong to this purchase order.",
            400,
            "PURCHASE_ORDER_LINE_INVALID",
          );
        }

        const remaining = line.orderedQuantity - line.receivedQuantity;

        if (
          remaining <= 0 ||
          receivedLine.quantityReceived > remaining + 1e-9
        ) {
          fail(
            `Received quantity exceeds the remaining quantity for ${line.sku}.`,
            409,
            "RECEIVED_QUANTITY_EXCEEDS_ORDER",
          );
        }

        receiptLines.push({
          line,
          quantity: receivedLine.quantityReceived,
        });
      }

      const [receipt] = await PurchaseOrderReceipt.create(
        [
          {
            company: companyId,
            purchaseOrder: order._id,
            receiptNumber: data.receiptNumber,
            deliveryReference: data.deliveryReference || "",
            notes: data.notes || "",
            receivedBy: userId,
            lines: receiptLines.map(({ line, quantity }) => ({
              purchaseOrderLineId: line._id,
              item: line.item,
              quantityReceived: quantity,
            })),
          },
        ],
        { session },
      );

      for (const { line, quantity } of receiptLines) {
        // $inc and the transaction protect the stock update from being
        // silently overwritten by a concurrent stock modification.
        const item = await InventoryItem.findOneAndUpdate(
          {
            _id: line.item,
            company: companyId,
            status: "ACTIVE",
          },
          {
            $inc: { quantityOnHand: quantity },
            $set: { updatedBy: userId },
          },
          {
            new: true,
            session,
            runValidators: true,
          },
        );

        if (!item) {
          fail(
            `Inventory item ${line.sku} is missing or archived.`,
            409,
            "RECEIPT_INVENTORY_ITEM_UNAVAILABLE",
          );
        }

        const quantityAfter = item.quantityOnHand;
        const quantityBefore = quantityAfter - quantity;

        await InventoryMovement.create(
          [
            {
              company: companyId,
              item: line.item,
              type: "RECEIPT",
              quantity,
              quantityBefore,
              quantityAfter,
              reference: receipt.receiptNumber,
              notes: `Received against purchase order ${order.orderNumber}.`,
              performedBy: userId,
            },
          ],
          { session },
        );

        line.receivedQuantity += quantity;
      }

      const fullyReceived = order.items.every(
        (line) => line.receivedQuantity >= line.orderedQuantity - 1e-9,
      );

      order.status = fullyReceived ? "RECEIVED" : "PARTIALLY_RECEIVED";

      if (fullyReceived) {
        order.receivedAt = new Date();
      }

      order.updatedBy = userId;

      await order.save({ session });

      return {
        purchaseOrder: order,
        receipt,
      };
    });
  } catch (error) {
    if (error?.code === 11000) {
      fail(
        "This receipt number already exists for your company.",
        409,
        "PURCHASE_RECEIPT_ALREADY_EXISTS",
      );
    }

    throw error;
  }
};

export const listPurchaseOrderReceipts = async ({
  companyId,
  purchaseOrderId,
  query,
}) => {
  await assertActiveCompany(companyId);
  assertId(purchaseOrderId, "purchase-order ID");

  const order = await PurchaseOrder.findOne({
    _id: purchaseOrderId,
    company: companyId,
  })
    .select("_id orderNumber")
    .lean();

  if (!order) {
    fail("Purchase order was not found.", 404, "PURCHASE_ORDER_NOT_FOUND");
  }

  const filter = {
    company: companyId,
    purchaseOrder: order._id,
  };

  const [receipts, total] = await Promise.all([
    PurchaseOrderReceipt.find(filter)
      .sort({ createdAt: -1, _id: -1 })
      .skip((query.page - 1) * query.limit)
      .limit(query.limit)
      .populate("receivedBy", "fullName email")
      .lean(),
    PurchaseOrderReceipt.countDocuments(filter),
  ]);

  return {
    order,
    receipts,
    pagination: toPagination(query.page, query.limit, total),
  };
};

// import mongoose from "mongoose";

// import Vendor from "../models/Vendor.js";
// import PurchaseOrder from "../models/PurchaseOrder.js";
// import PurchaseOrderCounter from "../models/PurchaseOrderCounter.js";
// import PurchaseOrderReceipt from "../models/PurchaseOrderReceipt.js";
// import InventoryItem from "../models/InventoryItem.js";
// import InventoryMovement from "../models/InventoryMovement.js";

// import AppError from "../utils/AppError.js";

// const fail = (message, statusCode, code) => {
//   throw new AppError(message, { statusCode, code });
// };

// const escapeRegex = (value) => value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

// const roundMoney = (value) => Math.round((value + Number.EPSILON) * 100) / 100;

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

// const nextOrderNumber = async (companyId, session) => {
//   const counter = await PurchaseOrderCounter.findOneAndUpdate(
//     { company: companyId },
//     { $inc: { sequence: 1 } },
//     { new: true, upsert: true, session },
//   );

//   return `PO-${String(counter.sequence).padStart(6, "0")}`;
// };

// const requireVendor = async (companyId, vendorId, session, active = true) => {
//   const filter = { _id: vendorId, company: companyId };

//   if (active) filter.status = "ACTIVE";

//   const vendor = await Vendor.findOne(filter).session(session || null);

//   if (!vendor) {
//     fail(
//       active ? "Active vendor was not found." : "Vendor was not found.",
//       404,
//       "VENDOR_NOT_FOUND",
//     );
//   }

//   return vendor;
// };

// const requirePurchaseOrder = async (companyId, purchaseOrderId, session) => {
//   const order = await PurchaseOrder.findOne({
//     _id: purchaseOrderId,
//     company: companyId,
//   }).session(session || null);

//   if (!order) {
//     fail("Purchase order was not found.", 404, "PURCHASE_ORDER_NOT_FOUND");
//   }

//   return order;
// };

// // ---------------- Vendor management ----------------

// export const createVendor = async ({ companyId, userId, data }) => {
//   try {
//     return await Vendor.create({
//       ...data,
//       company: companyId,
//       createdBy: userId,
//       updatedBy: userId,
//     });
//   } catch (error) {
//     if (error?.code === 11000) {
//       fail(
//         "A vendor with this code already exists in your company.",
//         409,
//         "VENDOR_CODE_ALREADY_EXISTS",
//       );
//     }

//     throw error;
//   }
// };

// export const listVendors = async ({ companyId, query }) => {
//   const { page, limit, search, status } = query;

//   const filter = { company: companyId };

//   if (status) filter.status = status;

//   if (search) {
//     const pattern = new RegExp(escapeRegex(search), "i");
//     filter.$or = [
//       { name: pattern },
//       { code: pattern },
//       { email: pattern },
//       { contactPerson: pattern },
//     ];
//   }

//   const [vendors, total] = await Promise.all([
//     Vendor.find(filter)
//       .sort({ name: 1, _id: 1 })
//       .skip((page - 1) * limit)
//       .limit(limit)
//       .lean(),
//     Vendor.countDocuments(filter),
//   ]);

//   return {
//     vendors,
//     pagination: {
//       page,
//       limit,
//       total,
//       totalPages: Math.ceil(total / limit),
//     },
//   };
// };

// export const getVendor = async ({ companyId, vendorId }) => {
//   const vendor = await Vendor.findOne({
//     _id: vendorId,
//     company: companyId,
//   }).lean();

//   if (!vendor) fail("Vendor was not found.", 404, "VENDOR_NOT_FOUND");

//   return vendor;
// };

// export const updateVendor = async ({ companyId, userId, vendorId, data }) => {
//   const vendor = await Vendor.findOneAndUpdate(
//     { _id: vendorId, company: companyId },
//     { $set: { ...data, updatedBy: userId } },
//     { new: true, runValidators: true },
//   );

//   if (!vendor) fail("Vendor was not found.", 404, "VENDOR_NOT_FOUND");

//   return vendor;
// };

// // ---------------- Purchase order creation and queries ----------------

// export const createPurchaseOrder = async ({ companyId, userId, data }) => {
//   try {
//     return await runTransaction(async (session) => {
//       await requireVendor(companyId, data.vendorId, session);

//       const itemIds = data.items.map((line) => line.itemId);

//       const inventoryItems = await InventoryItem.find({
//         _id: { $in: itemIds },
//         company: companyId,
//         status: "ACTIVE",
//       }).session(session);

//       if (inventoryItems.length !== itemIds.length) {
//         fail(
//           "One or more inventory items were not found or are archived.",
//           400,
//           "PURCHASE_ORDER_ITEM_INVALID",
//         );
//       }

//       const itemById = new Map(
//         inventoryItems.map((item) => [String(item._id), item]),
//       );

//       const lines = data.items.map((line) => {
//         const item = itemById.get(String(line.itemId));
//         const unitCost = roundMoney(line.unitCost);
//         const lineTotal = roundMoney(line.quantity * unitCost);

//         if (!Number.isFinite(lineTotal)) {
//           fail(
//             "Purchase order amount is invalid.",
//             400,
//             "INVALID_ORDER_AMOUNT",
//           );
//         }

//         return {
//           item: item._id,
//           sku: item.sku,
//           itemName: item.name,
//           unit: item.unit,
//           orderedQuantity: line.quantity,
//           receivedQuantity: 0,
//           unitCost,
//           lineTotal,
//         };
//       });

//       const subtotal = roundMoney(
//         lines.reduce((sum, line) => sum + line.lineTotal, 0),
//       );
//       const taxAmount = roundMoney(data.taxAmount ?? 0);
//       const shippingAmount = roundMoney(data.shippingAmount ?? 0);
//       const totalAmount = roundMoney(subtotal + taxAmount + shippingAmount);

//       if (
//         ![subtotal, taxAmount, shippingAmount, totalAmount].every(
//           Number.isFinite,
//         )
//       ) {
//         fail("Purchase order amount is invalid.", 400, "INVALID_ORDER_AMOUNT");
//       }

//       const orderNumber = await nextOrderNumber(companyId, session);

//       const [order] = await PurchaseOrder.create(
//         [
//           {
//             company: companyId,
//             orderNumber,
//             vendor: data.vendorId,
//             items: lines,
//             currency: (data.currency || "INR").toUpperCase(),
//             subtotal,
//             taxAmount,
//             shippingAmount,
//             totalAmount,
//             expectedDeliveryAt: data.expectedDeliveryAt
//               ? new Date(data.expectedDeliveryAt)
//               : undefined,
//             notes: data.notes || "",
//             createdBy: userId,
//             updatedBy: userId,
//             status: "DRAFT",
//           },
//         ],
//         { session },
//       );

//       return order;
//     });
//   } catch (error) {
//     if (error?.code === 11000) {
//       fail(
//         "A purchase order number already exists. Please retry.",
//         409,
//         "PURCHASE_ORDER_NUMBER_CONFLICT",
//       );
//     }

//     throw error;
//   }
// };

// export const listPurchaseOrders = async ({ companyId, query }) => {
//   const { page, limit, status, vendorId, search } = query;

//   const filter = { company: companyId };

//   if (status) filter.status = status;
//   if (vendorId) filter.vendor = vendorId;

//   if (search) {
//     filter.orderNumber = new RegExp(escapeRegex(search), "i");
//   }

//   const [orders, total] = await Promise.all([
//     PurchaseOrder.find(filter)
//       .sort({ createdAt: -1, _id: -1 })
//       .skip((page - 1) * limit)
//       .limit(limit)
//       .populate("vendor", "name code email")
//       .populate("createdBy", "fullName email")
//       .lean(),
//     PurchaseOrder.countDocuments(filter),
//   ]);

//   return {
//     orders,
//     pagination: {
//       page,
//       limit,
//       total,
//       totalPages: Math.ceil(total / limit),
//     },
//   };
// };

// export const getPurchaseOrder = async ({ companyId, purchaseOrderId }) => {
//   const order = await PurchaseOrder.findOne({
//     _id: purchaseOrderId,
//     company: companyId,
//   })
//     .populate("vendor", "name code email phone contactPerson address")
//     .populate("createdBy", "fullName email")
//     .populate("submittedBy", "fullName email")
//     .populate("approvedBy", "fullName email")
//     .populate("updatedBy", "fullName email")
//     .lean();

//   if (!order) {
//     fail("Purchase order was not found.", 404, "PURCHASE_ORDER_NOT_FOUND");
//   }

//   return order;
// };

// // ---------------- Purchase order workflow ----------------

// export const submitPurchaseOrder = async ({
//   companyId,
//   userId,
//   purchaseOrderId,
// }) => {
//   return runTransaction(async (session) => {
//     const order = await requirePurchaseOrder(
//       companyId,
//       purchaseOrderId,
//       session,
//     );

//     if (order.status !== "DRAFT") {
//       fail(
//         "Only draft purchase orders can be submitted.",
//         409,
//         "PURCHASE_ORDER_INVALID_TRANSITION",
//       );
//     }

//     order.status = "SUBMITTED";
//     order.submittedBy = userId;
//     order.submittedAt = new Date();
//     order.updatedBy = userId;

//     await order.save({ session });
//     return order;
//   });
// };

// export const approvePurchaseOrder = async ({
//   companyId,
//   userId,
//   purchaseOrderId,
// }) => {
//   return runTransaction(async (session) => {
//     const order = await requirePurchaseOrder(
//       companyId,
//       purchaseOrderId,
//       session,
//     );

//     if (order.status !== "SUBMITTED") {
//       fail(
//         "Only submitted purchase orders can be approved.",
//         409,
//         "PURCHASE_ORDER_INVALID_TRANSITION",
//       );
//     }

//     order.status = "APPROVED";
//     order.approvedBy = userId;
//     order.approvedAt = new Date();
//     order.updatedBy = userId;

//     await order.save({ session });
//     return order;
//   });
// };

// export const markPurchaseOrderOrdered = async ({
//   companyId,
//   userId,
//   purchaseOrderId,
// }) => {
//   return runTransaction(async (session) => {
//     const order = await requirePurchaseOrder(
//       companyId,
//       purchaseOrderId,
//       session,
//     );

//     if (order.status !== "APPROVED") {
//       fail(
//         "Only approved purchase orders can be marked as ordered.",
//         409,
//         "PURCHASE_ORDER_INVALID_TRANSITION",
//       );
//     }

//     order.status = "ORDERED";
//     order.orderedAt = new Date();
//     order.updatedBy = userId;

//     await order.save({ session });
//     return order;
//   });
// };

// export const cancelPurchaseOrder = async ({
//   companyId,
//   userId,
//   purchaseOrderId,
//   reason,
// }) => {
//   return runTransaction(async (session) => {
//     const order = await requirePurchaseOrder(
//       companyId,
//       purchaseOrderId,
//       session,
//     );

//     if (!["DRAFT", "SUBMITTED", "APPROVED", "ORDERED"].includes(order.status)) {
//       fail(
//         "This purchase order cannot be cancelled in its current state.",
//         409,
//         "PURCHASE_ORDER_INVALID_TRANSITION",
//       );
//     }

//     if (order.items.some((line) => line.receivedQuantity > 0)) {
//       fail(
//         "A purchase order with received goods cannot be cancelled.",
//         409,
//         "PURCHASE_ORDER_HAS_RECEIPTS",
//       );
//     }

//     order.status = "CANCELLED";
//     order.cancelledBy = userId;
//     order.cancelledAt = new Date();
//     order.cancellationReason = reason;
//     order.updatedBy = userId;

//     await order.save({ session });
//     return order;
//   });
// };

// // ---------------- Receiving goods ----------------

// export const receivePurchaseOrder = async ({
//   companyId,
//   userId,
//   purchaseOrderId,
//   data,
// }) => {
//   try {
//     return await runTransaction(async (session) => {
//       const order = await requirePurchaseOrder(
//         companyId,
//         purchaseOrderId,
//         session,
//       );

//       if (!["ORDERED", "PARTIALLY_RECEIVED"].includes(order.status)) {
//         fail(
//           "Goods can only be received for an ordered purchase order.",
//           409,
//           "PURCHASE_ORDER_NOT_RECEIVABLE",
//         );
//       }

//       const lineById = new Map(
//         order.items.map((line) => [String(line._id), line]),
//       );

//       const receiptLines = [];

//       for (const receivedLine of data.items) {
//         const line = lineById.get(String(receivedLine.purchaseOrderLineId));

//         if (!line) {
//           fail(
//             "A receipt line does not belong to this purchase order.",
//             400,
//             "PURCHASE_ORDER_LINE_INVALID",
//           );
//         }

//         const remaining = line.orderedQuantity - line.receivedQuantity;

//         if (receivedLine.quantityReceived > remaining + 1e-9) {
//           fail(
//             `Received quantity exceeds the remaining quantity for ${line.sku}.`,
//             409,
//             "RECEIVED_QUANTITY_EXCEEDS_ORDER",
//           );
//         }

//         receiptLines.push({
//           line,
//           quantity: receivedLine.quantityReceived,
//         });
//       }

//       // Insert the receipt before updating stock. All operations are in one transaction.
//       const [receipt] = await PurchaseOrderReceipt.create(
//         [
//           {
//             company: companyId,
//             purchaseOrder: order._id,
//             receiptNumber: data.receiptNumber,
//             deliveryReference: data.deliveryReference || "",
//             notes: data.notes || "",
//             receivedBy: userId,
//             lines: receiptLines.map(({ line, quantity }) => ({
//               purchaseOrderLineId: line._id,
//               item: line.item,
//               quantityReceived: quantity,
//             })),
//           },
//         ],
//         { session },
//       );

//       for (const { line, quantity } of receiptLines) {
//         const item = await InventoryItem.findOneAndUpdate(
//           {
//             _id: line.item,
//             company: companyId,
//             status: "ACTIVE",
//           },
//           {
//             $inc: { quantityOnHand: quantity },
//             $set: { updatedBy: userId },
//           },
//           {
//             new: true,
//             session,
//             runValidators: true,
//           },
//         );

//         if (!item) {
//           fail(
//             `Inventory item ${line.sku} is missing or archived.`,
//             409,
//             "RECEIPT_INVENTORY_ITEM_UNAVAILABLE",
//           );
//         }

//         const quantityAfter = item.quantityOnHand;
//         const quantityBefore = quantityAfter - quantity;

//         await InventoryMovement.create(
//           [
//             {
//               company: companyId,
//               item: line.item,
//               type: "RECEIPT",
//               quantity,
//               quantityBefore,
//               quantityAfter,
//               reference: receipt.receiptNumber,
//               notes: `Received against purchase order ${order.orderNumber}.`,
//               performedBy: userId,
//             },
//           ],
//           { session },
//         );

//         line.receivedQuantity += quantity;
//       }

//       const fullyReceived = order.items.every(
//         (line) => line.receivedQuantity >= line.orderedQuantity - 1e-9,
//       );

//       order.status = fullyReceived ? "RECEIVED" : "PARTIALLY_RECEIVED";

//       if (fullyReceived) {
//         order.receivedAt = new Date();
//       }

//       order.updatedBy = userId;

//       await order.save({ session });

//       return {
//         purchaseOrder: order,
//         receipt,
//       };
//     });
//   } catch (error) {
//     if (error?.code === 11000) {
//       fail(
//         "This receipt number already exists for your company.",
//         409,
//         "PURCHASE_RECEIPT_ALREADY_EXISTS",
//       );
//     }

//     throw error;
//   }
// };

// export const listPurchaseOrderReceipts = async ({
//   companyId,
//   purchaseOrderId,
//   query,
// }) => {
//   const order = await PurchaseOrder.findOne({
//     _id: purchaseOrderId,
//     company: companyId,
//   })
//     .select("_id orderNumber")
//     .lean();

//   if (!order) {
//     fail("Purchase order was not found.", 404, "PURCHASE_ORDER_NOT_FOUND");
//   }

//   const filter = {
//     company: companyId,
//     purchaseOrder: order._id,
//   };

//   const [receipts, total] = await Promise.all([
//     PurchaseOrderReceipt.find(filter)
//       .sort({ createdAt: -1, _id: -1 })
//       .skip((query.page - 1) * query.limit)
//       .limit(query.limit)
//       .populate("receivedBy", "fullName email")
//       .lean(),
//     PurchaseOrderReceipt.countDocuments(filter),
//   ]);

//   return {
//     order,
//     receipts,
//     pagination: {
//       page: query.page,
//       limit: query.limit,
//       total,
//       totalPages: Math.ceil(total / query.limit),
//     },
//   };
// };
