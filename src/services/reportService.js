import mongoose from "mongoose";

import Ticket from "../models/Ticket.js";
import WorkOrder from "../models/WorkOrder.js";
import Asset from "../models/Asset.js";
import MaintenancePlan from "../models/MaintenancePlan.js";
import InventoryItem from "../models/InventoryItem.js";
import PurchaseOrder from "../models/PurchaseOrder.js";
import SupplierInvoice from "../models/SupplierInvoice.js";

import AppError from "../utils/AppError.js";

const ACTIVE_WORK_ORDER_STATUSES = [
  "OPEN",
  "ASSIGNED",
  "IN_PROGRESS",
  "ON_HOLD",
];

const CLOSED_TICKET_STATUSES = ["RESOLVED", "CLOSED", "CANCELLED"];

const OUTSTANDING_INVOICE_STATUSES = ["POSTED", "PARTIALLY_PAID"];

const requireCompanyId = (companyId) => {
  if (!mongoose.isObjectIdOrHexString(companyId)) {
    throw new AppError("An active company is required.", {
      statusCode: 400,
      code: "INVALID_COMPANY",
    });
  }

  return new mongoose.Types.ObjectId(companyId);
};

const buildDateFilter = ({ from, to } = {}) => {
  const createdAt = {};

  if (from) {
    createdAt.$gte = new Date(from);
  }

  if (to) {
    createdAt.$lte = new Date(to);
  }

  return Object.keys(createdAt).length > 0 ? { createdAt } : {};
};

const buildCreatedAtMatch = (companyId, query = {}) => ({
  company: companyId,
  ...buildDateFilter(query),
});

const buildFieldDateFilter = (field, { from, to } = {}) => {
  const dateFilter = {};

  if (from) {
    dateFilter.$gte = new Date(from);
  }

  if (to) {
    dateFilter.$lte = new Date(to);
  }

  return Object.keys(dateFilter).length > 0 ? { [field]: dateFilter } : {};
};

const countByField = async (Model, match, field) =>
  Model.aggregate([
    { $match: match },
    {
      $group: {
        _id: `$${field}`,
        count: { $sum: 1 },
      },
    },
    { $sort: { count: -1, _id: 1 } },
  ]);

const normalizeBreakdown = (items, field, fallback) =>
  items.map((item) => ({
    [field]: item._id ?? fallback,
    count: item.count,
  }));

const getWorkOrderOverdueCount = async (companyId, now) =>
  WorkOrder.countDocuments({
    company: companyId,
    status: { $in: ACTIVE_WORK_ORDER_STATUSES },
    scheduledEndAt: { $lt: now },
  });

const buildTrendFormat = (interval = "day") => {
  if (interval === "month") {
    return "%Y-%m";
  }

  if (interval === "week") {
    return "%G-W%V";
  }

  return "%Y-%m-%d";
};

// -----------------------------------------------------------------------------
// Overview report
// -----------------------------------------------------------------------------

export const getOverviewReport = async ({ companyId }) => {
  const company = requireCompanyId(companyId);
  const now = new Date();

  const [
    openTickets,
    totalTickets,
    activeWorkOrders,
    completedWorkOrders,
    activeAssets,
    assetsUnderMaintenance,
    overdueWorkOrders,
    activeMaintenancePlans,
    overdueMaintenancePlans,
  ] = await Promise.all([
    Ticket.countDocuments({
      company,
      status: { $nin: CLOSED_TICKET_STATUSES },
    }),

    Ticket.countDocuments({ company }),

    WorkOrder.countDocuments({
      company,
      status: { $in: ACTIVE_WORK_ORDER_STATUSES },
    }),

    WorkOrder.countDocuments({
      company,
      status: "COMPLETED",
    }),

    Asset.countDocuments({
      company,
      status: "ACTIVE",
    }),

    Asset.countDocuments({
      company,
      status: "UNDER_MAINTENANCE",
    }),

    getWorkOrderOverdueCount(company, now),

    MaintenancePlan.countDocuments({
      company,
      status: "ACTIVE",
    }),

    // Use nextDueAt, which exists in the MaintenancePlan schema.
    MaintenancePlan.countDocuments({
      company,
      status: "ACTIVE",
      nextDueAt: { $lt: now },
    }),
  ]);

  return {
    generatedAt: now.toISOString(),

    tickets: {
      total: totalTickets,
      open: openTickets,
    },

    workOrders: {
      active: activeWorkOrders,
      completed: completedWorkOrders,
      overdue: overdueWorkOrders,
    },

    assets: {
      active: activeAssets,
      underMaintenance: assetsUnderMaintenance,
    },

    preventiveMaintenance: {
      activePlans: activeMaintenancePlans,
      overduePlans: overdueMaintenancePlans,
    },
  };
};

// -----------------------------------------------------------------------------
// Ticket report
// -----------------------------------------------------------------------------

export const getTicketReport = async ({ companyId, query = {} }) => {
  const company = requireCompanyId(companyId);
  const match = buildCreatedAtMatch(company, query);

  const [total, statusBreakdown, trend] = await Promise.all([
    Ticket.countDocuments(match),

    countByField(Ticket, match, "status"),

    Ticket.aggregate([
      { $match: match },
      {
        $group: {
          _id: {
            $dateToString: {
              format: buildTrendFormat(query.interval),
              date: "$createdAt",
              timezone: "UTC",
            },
          },
          count: { $sum: 1 },
        },
      },
      { $sort: { _id: 1 } },
    ]),
  ]);

  return {
    total,

    statusBreakdown: normalizeBreakdown(
      statusBreakdown,
      "status",
      "UNSPECIFIED",
    ),

    trend: trend.map((item) => ({
      period: item._id,
      count: item.count,
    })),
  };
};

// -----------------------------------------------------------------------------
// Work-order report
// -----------------------------------------------------------------------------

export const getWorkOrderReport = async ({ companyId, query = {} }) => {
  const company = requireCompanyId(companyId);
  const match = buildCreatedAtMatch(company, query);
  const now = new Date();

  const completedDateFilter = buildFieldDateFilter("completedAt", query);

  const [
    total,
    statusBreakdown,
    priorityBreakdown,
    overdue,
    completedWithinPeriod,
  ] = await Promise.all([
    WorkOrder.countDocuments(match),

    countByField(WorkOrder, match, "status"),

    countByField(WorkOrder, match, "priority"),

    WorkOrder.countDocuments({
      ...match,
      status: { $in: ACTIVE_WORK_ORDER_STATUSES },
      scheduledEndAt: { $lt: now },
    }),

    WorkOrder.countDocuments({
      company,
      status: "COMPLETED",
      ...completedDateFilter,
    }),
  ]);

  return {
    generatedAt: now.toISOString(),
    total,
    overdue,
    completedWithinPeriod,

    statusBreakdown: normalizeBreakdown(
      statusBreakdown,
      "status",
      "UNSPECIFIED",
    ),

    priorityBreakdown: normalizeBreakdown(
      priorityBreakdown,
      "priority",
      "UNSPECIFIED",
    ),
  };
};

// -----------------------------------------------------------------------------
// Asset report
// -----------------------------------------------------------------------------

export const getAssetReport = async ({ companyId, query = {} }) => {
  const company = requireCompanyId(companyId);
  const match = buildCreatedAtMatch(company, query);

  const [total, statusBreakdown, categoryBreakdown] = await Promise.all([
    Asset.countDocuments(match),

    countByField(Asset, match, "status"),

    countByField(Asset, match, "category"),
  ]);

  return {
    total,

    statusBreakdown: normalizeBreakdown(
      statusBreakdown,
      "status",
      "UNSPECIFIED",
    ),

    categoryBreakdown: normalizeBreakdown(
      categoryBreakdown,
      "category",
      "UNCATEGORIZED",
    ),
  };
};

// -----------------------------------------------------------------------------
// Preventive-maintenance report
// -----------------------------------------------------------------------------

export const getMaintenanceReport = async ({ companyId }) => {
  const company = requireCompanyId(companyId);
  const now = new Date();

  // Use UTC calendar boundaries so "due today" and "overdue"
  // are mutually exclusive and consistent across server locations.
  const startOfToday = new Date(now);
  startOfToday.setUTCHours(0, 0, 0, 0);

  const startOfTomorrow = new Date(startOfToday);
  startOfTomorrow.setUTCDate(startOfTomorrow.getUTCDate() + 1);

  const [activePlans, pausedPlans, duePlans, overduePlans] = await Promise.all([
    MaintenancePlan.countDocuments({
      company,
      status: "ACTIVE",
    }),

    MaintenancePlan.countDocuments({
      company,
      status: "PAUSED",
    }),

    // Active plans scheduled for any time today (UTC).
    MaintenancePlan.countDocuments({
      company,
      status: "ACTIVE",
      nextDueAt: {
        $gte: startOfToday,
        $lt: startOfTomorrow,
      },
    }),

    // Active plans whose due date is before today (UTC).
    MaintenancePlan.countDocuments({
      company,
      status: "ACTIVE",
      nextDueAt: { $lt: startOfToday },
    }),
  ]);

  return {
    generatedAt: now.toISOString(),
    activePlans,
    pausedPlans,
    duePlans,
    overduePlans,
  };
};

// -----------------------------------------------------------------------------
// Inventory report
// -----------------------------------------------------------------------------

export const getInventoryReport = async ({ companyId }) => {
  const company = requireCompanyId(companyId);

  // Operational inventory metrics include active items only.
  const activeMatch = {
    company,
    status: "ACTIVE",
  };

  const [totalItems, lowStockItems, stockByCategory] = await Promise.all([
    InventoryItem.countDocuments(activeMatch),

    InventoryItem.countDocuments({
      ...activeMatch,
      $expr: {
        $lte: ["$quantityOnHand", "$reorderLevel"],
      },
    }),

    countByField(InventoryItem, activeMatch, "category"),
  ]);

  return {
    generatedAt: new Date().toISOString(),
    totalItems,
    lowStockItems,

    categoryBreakdown: normalizeBreakdown(
      stockByCategory,
      "category",
      "UNCATEGORIZED",
    ),
  };
};

// -----------------------------------------------------------------------------
// Purchasing and supplier-invoice report
// -----------------------------------------------------------------------------

export const getPurchasingReport = async ({ companyId }) => {
  const company = requireCompanyId(companyId);
  const now = new Date();

  const [
    purchaseOrderCount,
    purchaseOrderStatusBreakdown,
    invoiceStatusBreakdown,
    outstandingInvoices,
    overdueInvoiceCount,
  ] = await Promise.all([
    PurchaseOrder.countDocuments({ company }),

    countByField(PurchaseOrder, { company }, "status"),

    countByField(SupplierInvoice, { company }, "status"),

    // Count outstanding invoices and calculate their total balance.
    SupplierInvoice.aggregate([
      {
        $match: {
          company,
          status: {
            $in: OUTSTANDING_INVOICE_STATUSES,
          },
          balanceDue: { $gt: 0 },
        },
      },
      {
        $group: {
          _id: null,
          count: { $sum: 1 },
          totalBalanceDue: { $sum: "$balanceDue" },
        },
      },
    ]),

    // Outstanding invoices past their due date.
    SupplierInvoice.countDocuments({
      company,
      status: {
        $in: OUTSTANDING_INVOICE_STATUSES,
      },
      balanceDue: { $gt: 0 },
      dueDate: { $lt: now },
    }),
  ]);

  const outstanding = outstandingInvoices[0] ?? {
    count: 0,
    totalBalanceDue: 0,
  };

  return {
    generatedAt: now.toISOString(),

    purchaseOrders: {
      total: purchaseOrderCount,

      statusBreakdown: normalizeBreakdown(
        purchaseOrderStatusBreakdown,
        "status",
        "UNSPECIFIED",
      ),
    },

    supplierInvoices: {
      statusBreakdown: normalizeBreakdown(
        invoiceStatusBreakdown,
        "status",
        "UNSPECIFIED",
      ),

      outstandingCount: outstanding.count,
      outstandingBalance: outstanding.totalBalanceDue,
      overdueCount: overdueInvoiceCount,
    },
  };
};

// import mongoose from "mongoose";

// import Ticket from "../models/Ticket.js";
// import WorkOrder from "../models/WorkOrder.js";
// import Asset from "../models/Asset.js";
// import MaintenancePlan from "../models/MaintenancePlan.js";
// import InventoryItem from "../models/InventoryItem.js";
// import PurchaseOrder from "../models/PurchaseOrder.js";
// import SupplierInvoice from "../models/SupplierInvoice.js";

// import AppError from "../utils/AppError.js";

// const ACTIVE_WORK_ORDER_STATUSES = [
//   "OPEN",
//   "ASSIGNED",
//   "IN_PROGRESS",
//   "ON_HOLD",
// ];

// const CLOSED_TICKET_STATUSES = ["RESOLVED", "CLOSED", "CANCELLED"];

// const requireCompanyId = (companyId) => {
//   if (!mongoose.isObjectIdOrHexString(companyId)) {
//     throw new AppError("An active company is required.", {
//       statusCode: 400,
//       code: "INVALID_COMPANY",
//     });
//   }

//   return new mongoose.Types.ObjectId(companyId);
// };

// const buildDateFilter = ({ from, to } = {}) => {
//   const createdAt = {};

//   if (from) {
//     createdAt.$gte = new Date(from);
//   }

//   if (to) {
//     createdAt.$lte = new Date(to);
//   }

//   return Object.keys(createdAt).length > 0 ? { createdAt } : {};
// };

// const buildCreatedAtMatch = (companyId, query = {}) => ({
//   company: companyId,
//   ...buildDateFilter(query),
// });

// const countByField = async (Model, match, field) =>
//   Model.aggregate([
//     { $match: match },
//     {
//       $group: {
//         _id: `$${field}`,
//         count: { $sum: 1 },
//       },
//     },
//     { $sort: { count: -1, _id: 1 } },
//   ]);

// const getWorkOrderOverdueCount = async (companyId, now) =>
//   WorkOrder.countDocuments({
//     company: companyId,
//     status: { $in: ACTIVE_WORK_ORDER_STATUSES },
//     scheduledEndAt: { $lt: now },
//   });

// const buildTrendFormat = (interval = "day") => {
//   if (interval === "month") return "%Y-%m";
//   if (interval === "week") return "%G-W%V";
//   return "%Y-%m-%d";
// };

// const normalizeBreakdown = (items, field, fallback) =>
//   items.map((item) => ({
//     [field]: item._id ?? fallback,
//     count: item.count,
//   }));

// export const getOverviewReport = async ({ companyId }) => {
//   const company = requireCompanyId(companyId);
//   const now = new Date();

//   const [
//     openTickets,
//     totalTickets,
//     activeWorkOrders,
//     completedWorkOrders,
//     activeAssets,
//     assetsUnderMaintenance,
//     overdueWorkOrders,
//     activeMaintenancePlans,
//     overdueMaintenancePlans,
//   ] = await Promise.all([
//     Ticket.countDocuments({
//       company,
//       status: { $nin: CLOSED_TICKET_STATUSES },
//     }),

//     Ticket.countDocuments({ company }),

//     WorkOrder.countDocuments({
//       company,
//       status: { $in: ACTIVE_WORK_ORDER_STATUSES },
//     }),

//     WorkOrder.countDocuments({
//       company,
//       status: "COMPLETED",
//     }),

//     Asset.countDocuments({
//       company,
//       status: "ACTIVE",
//     }),

//     Asset.countDocuments({
//       company,
//       status: "UNDER_MAINTENANCE",
//     }),

//     getWorkOrderOverdueCount(company, now),

//     MaintenancePlan.countDocuments({
//       company,
//       status: "ACTIVE",
//     }),

//     MaintenancePlan.countDocuments({
//       company,
//       status: "ACTIVE",
//       nextRunAt: { $lt: now },
//     }),
//   ]);

//   return {
//     generatedAt: now.toISOString(),
//     tickets: {
//       total: totalTickets,
//       open: openTickets,
//     },
//     workOrders: {
//       active: activeWorkOrders,
//       completed: completedWorkOrders,
//       overdue: overdueWorkOrders,
//     },
//     assets: {
//       active: activeAssets,
//       underMaintenance: assetsUnderMaintenance,
//     },
//     preventiveMaintenance: {
//       activePlans: activeMaintenancePlans,
//       overduePlans: overdueMaintenancePlans,
//     },
//   };
// };

// export const getTicketReport = async ({ companyId, query = {} }) => {
//   const company = requireCompanyId(companyId);
//   const match = buildCreatedAtMatch(company, query);

//   const [total, statusBreakdown, trend] = await Promise.all([
//     Ticket.countDocuments(match),

//     countByField(Ticket, match, "status"),

//     Ticket.aggregate([
//       { $match: match },
//       {
//         $group: {
//           _id: {
//             $dateToString: {
//               format: buildTrendFormat(query.interval),
//               date: "$createdAt",
//               timezone: "UTC",
//             },
//           },
//           count: { $sum: 1 },
//         },
//       },
//       { $sort: { _id: 1 } },
//     ]),
//   ]);

//   return {
//     total,
//     statusBreakdown: normalizeBreakdown(
//       statusBreakdown,
//       "status",
//       "UNSPECIFIED",
//     ),
//     trend: trend.map((item) => ({
//       period: item._id,
//       count: item.count,
//     })),
//   };
// };

// export const getWorkOrderReport = async ({ companyId, query = {} }) => {
//   const company = requireCompanyId(companyId);
//   const match = buildCreatedAtMatch(company, query);
//   const now = new Date();

//   const [
//     total,
//     statusBreakdown,
//     priorityBreakdown,
//     overdue,
//     completedWithinPeriod,
//   ] = await Promise.all([
//     WorkOrder.countDocuments(match),

//     countByField(WorkOrder, match, "status"),

//     countByField(WorkOrder, match, "priority"),

//     WorkOrder.countDocuments({
//       ...match,
//       status: { $in: ACTIVE_WORK_ORDER_STATUSES },
//       scheduledEndAt: { $lt: now },
//     }),

//     WorkOrder.countDocuments({
//       company,
//       status: "COMPLETED",
//       completedAt: {
//         ...(query.from ? { $gte: new Date(query.from) } : {}),
//         ...(query.to ? { $lte: new Date(query.to) } : {}),
//       },
//     }),
//   ]);

//   return {
//     generatedAt: now.toISOString(),
//     total,
//     overdue,
//     completedWithinPeriod,
//     statusBreakdown: normalizeBreakdown(
//       statusBreakdown,
//       "status",
//       "UNSPECIFIED",
//     ),
//     priorityBreakdown: normalizeBreakdown(
//       priorityBreakdown,
//       "priority",
//       "UNSPECIFIED",
//     ),
//   };
// };

// export const getAssetReport = async ({ companyId, query = {} }) => {
//   const company = requireCompanyId(companyId);
//   const match = buildCreatedAtMatch(company, query);

//   const [total, statusBreakdown, categoryBreakdown] = await Promise.all([
//     Asset.countDocuments(match),

//     countByField(Asset, match, "status"),

//     countByField(Asset, match, "category"),
//   ]);

//   return {
//     total,
//     statusBreakdown: normalizeBreakdown(
//       statusBreakdown,
//       "status",
//       "UNSPECIFIED",
//     ),
//     categoryBreakdown: normalizeBreakdown(
//       categoryBreakdown,
//       "category",
//       "UNCATEGORIZED",
//     ),
//   };
// };

// export const getMaintenanceReport = async ({ companyId }) => {
//   const company = requireCompanyId(companyId);
//   const now = new Date();

//   const [activePlans, pausedPlans, duePlans, overduePlans] = await Promise.all([
//     MaintenancePlan.countDocuments({
//       company,
//       status: "ACTIVE",
//     }),

//     MaintenancePlan.countDocuments({
//       company,
//       status: "PAUSED",
//     }),

//     MaintenancePlan.countDocuments({
//       company,
//       status: "ACTIVE",
//       nextDueAt: { $lte: now },
//     }),

//     MaintenancePlan.countDocuments({
//       company,
//       status: "ACTIVE",
//       nextDueAt: { $lt: now },
//     }),
//   ]);

//   return {
//     generatedAt: now.toISOString(),
//     activePlans,
//     pausedPlans,
//     duePlans,
//     overduePlans,
//   };
// };

// // export const getMaintenanceReport = async ({ companyId }) => {
// //   const company = requireCompanyId(companyId);
// //   const now = new Date();
// //   const startOfToday = new Date(now);
// //   startOfToday.setUTCHours(0, 0, 0, 0);

// //   const [activePlans, pausedPlans, duePlans, overduePlans] = await Promise.all([
// //     MaintenancePlan.countDocuments({
// //       company,
// //       status: "ACTIVE",
// //     }),

// //     MaintenancePlan.countDocuments({
// //       company,
// //       status: "PAUSED",
// //     }),

// //     // Plans scheduled earlier today and not yet processed.
// //     MaintenancePlan.countDocuments({
// //       company,
// //       status: "ACTIVE",
// //       nextRunAt: {
// //         $gte: startOfToday,
// //         $lte: now,
// //       },
// //     }),

// //     // Plans whose scheduled date was before today.
// //     MaintenancePlan.countDocuments({
// //       company,
// //       status: "ACTIVE",
// //       nextRunAt: { $lt: startOfToday },
// //     }),
// //   ]);

// //   return {
// //     generatedAt: now.toISOString(),
// //     activePlans,
// //     pausedPlans,
// //     duePlans,
// //     overduePlans,
// //   };
// // };

// // export const getInventoryReport = async ({ companyId }) => {
// //   const company = requireCompanyId(companyId);
// //   const now = new Date();

// //   const [totalItems, lowStockItems, stockByCategory] = await Promise.all([
// //     InventoryItem.countDocuments({ company }),

// //     InventoryItem.countDocuments({
// //       company,
// //       $expr: {
// //         $lte: ["$quantityOnHand", "$reorderLevel"],
// //       },
// //     }),

// //     countByField(InventoryItem, { company }, "category"),
// //   ]);

// //   return {
// //     generatedAt: now.toISOString(),
// //     totalItems,
// //     lowStockItems,
// //     categoryBreakdown: normalizeBreakdown(
// //       stockByCategory,
// //       "category",
// //       "UNCATEGORIZED",
// //     ),
// //   };
// // };

// export const getInventoryReport = async ({ companyId }) => {
//   const company = requireCompanyId(companyId);
//   const activeMatch = { company, status: "ACTIVE" };

//   const [totalItems, lowStockItems, stockByCategory] = await Promise.all([
//     InventoryItem.countDocuments(activeMatch),

//     InventoryItem.countDocuments({
//       ...activeMatch,
//       $expr: {
//         $lte: ["$quantityOnHand", "$reorderLevel"],
//       },
//     }),

//     countByField(InventoryItem, activeMatch, "category"),
//   ]);

//   return {
//     generatedAt: new Date().toISOString(),
//     totalItems,
//     lowStockItems,
//     categoryBreakdown: normalizeBreakdown(
//       stockByCategory,
//       "category",
//       "UNCATEGORIZED",
//     ),
//   };
// };

// export const getPurchasingReport = async ({ companyId }) => {
//   const company = requireCompanyId(companyId);
//   const now = new Date();

//   const [
//     purchaseOrderCount,
//     purchaseOrderStatusBreakdown,
//     invoiceStatusBreakdown,
//     outstandingInvoices,
//   ] = await Promise.all([
//     PurchaseOrder.countDocuments({ company }),

//     countByField(PurchaseOrder, { company }, "status"),

//     countByField(SupplierInvoice, { company }, "status"),

//     SupplierInvoice.aggregate([
//       {
//         $match: {
//           company,
//           status: { $in: ["POSTED", "PARTIALLY_PAID"] },
//           balanceDue: { $gt: 0 },
//         },
//       },
//       {
//         $group: {
//           _id: null,
//           count: { $sum: 1 },
//           totalBalanceDue: { $sum: "$balanceDue" },
//         },
//       },
//     ]),
//     SupplierInvoice.countDocuments({
//       company,
//       status: { $in: ["POSTED", "PARTIALLY_PAID"] },
//       balanceDue: { $gt: 0 },
//       dueDate: { $lt: now },
//     }),
//   ]);

//   const outstanding = outstandingInvoices[0] ?? {
//     count: 0,
//     totalBalanceDue: 0,
//   };

//   return {
//     generatedAt: now.toISOString(),
//     purchaseOrders: {
//       total: purchaseOrderCount,
//       statusBreakdown: normalizeBreakdown(
//         purchaseOrderStatusBreakdown,
//         "status",
//         "UNSPECIFIED",
//       ),
//     },
//     supplierInvoices: {
//       statusBreakdown: normalizeBreakdown(
//         invoiceStatusBreakdown,
//         "status",
//         "UNSPECIFIED",
//       ),
//       outstandingCount: outstanding.count,
//       outstandingBalance: outstanding.totalBalanceDue,
//     },
//   };
// };

// // import mongoose from "mongoose";

// // import Ticket from "../models/Ticket.js";
// // import WorkOrder from "../models/WorkOrder.js";
// // import Asset from "../models/Asset.js";
// // import MaintenancePlan from "../models/MaintenancePlan.js";
// // import InventoryItem from "../models/InventoryItem.js";
// // import PurchaseOrder from "../models/PurchaseOrder.js";
// // import SupplierInvoice from "../models/SupplierInvoice.js";

// // import AppError from "../utils/AppError.js";

// // const requireCompanyId = (companyId) => {
// //   if (!mongoose.isValidObjectId(companyId)) {
// //     throw new AppError("An active company is required.", {
// //       statusCode: 400,
// //       code: "INVALID_COMPANY",
// //     });
// //   }

// //   return new mongoose.Types.ObjectId(companyId);
// // };

// // const buildDateFilter = ({ from, to } = {}) => {
// //   const filter = {};

// //   if (from || to) {
// //     filter.createdAt = {};

// //     if (from) {
// //       filter.createdAt.$gte = new Date(from);
// //     }

// //     if (to) {
// //       filter.createdAt.$lte = new Date(to);
// //     }
// //   }

// //   return filter;
// // };

// // const buildCreatedAtMatch = (companyId, dateQuery) => ({
// //   company: companyId,
// //   ...buildDateFilter(dateQuery),
// // });

// // const countByField = async (Model, match, field) => {
// //   return Model.aggregate([
// //     { $match: match },
// //     {
// //       $group: {
// //         _id: `$${field}`,
// //         count: { $sum: 1 },
// //       },
// //     },
// //     { $sort: { count: -1, _id: 1 } },
// //   ]);
// // };

// // const getWorkOrderOverdueCount = async (companyId, now = new Date()) => {
// //   return WorkOrder.countDocuments({
// //     company: companyId,
// //     status: { $in: ["OPEN", "ASSIGNED", "IN_PROGRESS", "ON_HOLD"] },
// //     dueDate: { $lt: now },
// //   });
// // };

// // export const getOverviewReport = async ({ companyId }) => {
// //   const company = requireCompanyId(companyId);

// //   const [
// //     openTickets,
// //     totalTickets,
// //     activeWorkOrders,
// //     completedWorkOrders,
// //     activeAssets,
// //     assetsUnderMaintenance,
// //     overdueWorkOrders,
// //     activeMaintenancePlans,
// //     overdueMaintenancePlans,
// //   ] = await Promise.all([
// //     Ticket.countDocuments({
// //       company,
// //       status: { $nin: ["RESOLVED", "CLOSED", "CANCELLED"] },
// //     }),

// //     Ticket.countDocuments({ company }),

// //     WorkOrder.countDocuments({
// //       company,
// //       status: { $in: ["OPEN", "ASSIGNED", "IN_PROGRESS", "ON_HOLD"] },
// //     }),

// //     WorkOrder.countDocuments({
// //       company,
// //       status: "COMPLETED",
// //     }),

// //     Asset.countDocuments({
// //       company,
// //       status: "ACTIVE",
// //     }),

// //     Asset.countDocuments({
// //       company,
// //       status: "UNDER_MAINTENANCE",
// //     }),

// //     getWorkOrderOverdueCount(company),

// //     MaintenancePlan.countDocuments({
// //       company,
// //       status: "ACTIVE",
// //     }),

// //     MaintenancePlan.countDocuments({
// //       company,
// //       status: "ACTIVE",
// //       nextRunAt: { $lt: new Date() },
// //     }),
// //   ]);

// //   return {
// //     generatedAt: new Date().toISOString(),
// //     tickets: {
// //       total: totalTickets,
// //       open: openTickets,
// //     },
// //     workOrders: {
// //       active: activeWorkOrders,
// //       completed: completedWorkOrders,
// //       overdue: overdueWorkOrders,
// //     },
// //     assets: {
// //       active: activeAssets,
// //       underMaintenance: assetsUnderMaintenance,
// //     },
// //     preventiveMaintenance: {
// //       activePlans: activeMaintenancePlans,
// //       overduePlans: overdueMaintenancePlans,
// //     },
// //   };
// // };

// // export const getTicketReport = async ({ companyId, query }) => {
// //   const company = requireCompanyId(companyId);
// //   const match = buildCreatedAtMatch(company, query);

// //   const [total, statusBreakdown, dailyTrend] = await Promise.all([
// //     Ticket.countDocuments(match),

// //     countByField(Ticket, match, "status"),

// //     Ticket.aggregate([
// //       { $match: match },
// //       {
// //         $group: {
// //           _id: {
// //             $dateToString: {
// //               format:
// //                 query.interval === "month"
// //                   ? "%Y-%m"
// //                   : query.interval === "week"
// //                     ? "%G-W%V"
// //                     : "%Y-%m-%d",
// //               date: "$createdAt",
// //               timezone: "UTC",
// //             },
// //           },
// //           count: { $sum: 1 },
// //         },
// //       },
// //       { $sort: { _id: 1 } },
// //     ]),
// //   ]);

// //   return {
// //     total,
// //     statusBreakdown: statusBreakdown.map((item) => ({
// //       status: item._id ?? "UNSPECIFIED",
// //       count: item.count,
// //     })),
// //     trend: dailyTrend.map((item) => ({
// //       period: item._id,
// //       count: item.count,
// //     })),
// //   };
// // };

// // export const getWorkOrderReport = async ({ companyId, query }) => {
// //   const company = requireCompanyId(companyId);
// //   const match = buildCreatedAtMatch(company, query);

// //   const [total, statusBreakdown, priorityBreakdown, overdue] =
// //     await Promise.all([
// //       WorkOrder.countDocuments(match),

// //       countByField(WorkOrder, match, "status"),

// //       countByField(WorkOrder, match, "priority"),

// //       WorkOrder.countDocuments({
// //         ...match,
// //         status: { $in: ["OPEN", "ASSIGNED", "IN_PROGRESS", "ON_HOLD"] },
// //         dueDate: { $lt: new Date() },
// //       }),
// //     ]);

// //   return {
// //     total,
// //     overdue,
// //     statusBreakdown: statusBreakdown.map((item) => ({
// //       status: item._id ?? "UNSPECIFIED",
// //       count: item.count,
// //     })),
// //     priorityBreakdown: priorityBreakdown.map((item) => ({
// //       priority: item._id ?? "UNSPECIFIED",
// //       count: item.count,
// //     })),
// //   };
// // };

// // export const getAssetReport = async ({ companyId, query }) => {
// //   const company = requireCompanyId(companyId);
// //   const match = buildCreatedAtMatch(company, query);

// //   const [total, statusBreakdown, categoryBreakdown] = await Promise.all([
// //     Asset.countDocuments(match),

// //     countByField(Asset, match, "status"),

// //     countByField(Asset, match, "category"),
// //   ]);

// //   return {
// //     total,
// //     statusBreakdown: statusBreakdown.map((item) => ({
// //       status: item._id ?? "UNSPECIFIED",
// //       count: item.count,
// //     })),
// //     categoryBreakdown: categoryBreakdown.map((item) => ({
// //       category: item._id ?? "UNCATEGORIZED",
// //       count: item.count,
// //     })),
// //   };
// // };

// // export const getMaintenanceReport = async ({ companyId }) => {
// //   const company = requireCompanyId(companyId);
// //   const now = new Date();

// //   const [activePlans, pausedPlans, duePlans, overduePlans] = await Promise.all([
// //     MaintenancePlan.countDocuments({
// //       company,
// //       status: "ACTIVE",
// //     }),

// //     MaintenancePlan.countDocuments({
// //       company,
// //       status: "PAUSED",
// //     }),

// //     MaintenancePlan.countDocuments({
// //       company,
// //       status: "ACTIVE",
// //       nextRunAt: { $lte: now },
// //     }),

// //     MaintenancePlan.countDocuments({
// //       company,
// //       status: "ACTIVE",
// //       nextRunAt: { $lt: now },
// //     }),
// //   ]);

// //   return {
// //     generatedAt: now.toISOString(),
// //     activePlans,
// //     pausedPlans,
// //     duePlans,
// //     overduePlans,
// //   };
// // };

// // export const getInventoryReport = async ({ companyId }) => {
// //   const company = requireCompanyId(companyId);

// //   // Assumes InventoryItem uses quantityOnHand and reorderLevel.
// //   const [totalItems, lowStockItems, stockByCategory] = await Promise.all([
// //     InventoryItem.countDocuments({ company }),

// //     InventoryItem.countDocuments({
// //       company,
// //       $expr: {
// //         $lte: ["$quantityOnHand", "$reorderLevel"],
// //       },
// //     }),

// //     countByField(InventoryItem, { company }, "category"),
// //   ]);

// //   return {
// //     generatedAt: new Date().toISOString(),
// //     totalItems,
// //     lowStockItems,
// //     categoryBreakdown: stockByCategory.map((item) => ({
// //       category: item._id ?? "UNCATEGORIZED",
// //       count: item.count,
// //     })),
// //   };
// // };

// // export const getPurchasingReport = async ({ companyId }) => {
// //   const company = requireCompanyId(companyId);

// //   const [
// //     purchaseOrderCount,
// //     purchaseOrderStatusBreakdown,
// //     invoiceStatusBreakdown,
// //     outstandingInvoices,
// //   ] = await Promise.all([
// //     PurchaseOrder.countDocuments({ company }),

// //     countByField(PurchaseOrder, { company }, "status"),

// //     countByField(SupplierInvoice, { company }, "status"),

// //     SupplierInvoice.aggregate([
// //       {
// //         $match: {
// //           company,
// //           status: { $in: ["POSTED", "PARTIALLY_PAID"] },
// //           balanceDue: { $gt: 0 },
// //         },
// //       },
// //       {
// //         $group: {
// //           _id: null,
// //           count: { $sum: 1 },
// //           totalBalanceDue: { $sum: "$balanceDue" },
// //         },
// //       },
// //     ]),
// //   ]);

// //   const outstanding = outstandingInvoices[0] ?? {
// //     count: 0,
// //     totalBalanceDue: 0,
// //   };

// //   return {
// //     generatedAt: new Date().toISOString(),
// //     purchaseOrders: {
// //       total: purchaseOrderCount,
// //       statusBreakdown: purchaseOrderStatusBreakdown.map((item) => ({
// //         status: item._id ?? "UNSPECIFIED",
// //         count: item.count,
// //       })),
// //     },
// //     supplierInvoices: {
// //       statusBreakdown: invoiceStatusBreakdown.map((item) => ({
// //         status: item._id ?? "UNSPECIFIED",
// //         count: item.count,
// //       })),
// //       outstandingCount: outstanding.count,
// //       outstandingBalance: outstanding.totalBalanceDue,
// //     },
// //   };
// // };
