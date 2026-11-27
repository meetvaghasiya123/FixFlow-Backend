import mongoose from "mongoose";

import WorkOrder from "../models/WorkOrder.js";
import Ticket from "../models/Ticket.js";
import InventoryItem from "../models/InventoryItem.js";

const OPEN_WORK_ORDER_STATUSES = ["OPEN", "ASSIGNED", "IN_PROGRESS", "ON_HOLD"];

const UNRESOLVED_TICKET_STATUSES = ["NEW", "TRIAGED", "IN_PROGRESS", "ON_HOLD"];

const ALLOWED_RANGES = ["7d", "30d", "90d", "all"];

const sendError = (res, statusCode, code, message) =>
  res.status(statusCode).json({
    success: false,
    error: { code, message },
    meta: {
      requestId: res.getHeader("X-Request-Id") ?? null,
    },
  });

function getDateRange(range) {
  if (range === "all") {
    return {
      range,
      startDate: null,
      endDate: null,
    };
  }

  const endDate = new Date();
  const startDate = new Date(endDate);

  const days = Number.parseInt(range, 10);
  startDate.setDate(startDate.getDate() - days);

  return { range, startDate, endDate };
}

function calculateChangePercent(current, previous) {
  // Percentage change is undefined when the previous period is zero
  // and the current period contains records.
  if (previous === 0) {
    return current === 0 ? 0 : null;
  }

  return Number((((current - previous) / previous) * 100).toFixed(2));
}

export async function getDashboardOverview(req, res, next) {
  try {
    const activeCompanyId = req.session?.activeCompanyId;

    if (
      !activeCompanyId ||
      !mongoose.Types.ObjectId.isValid(String(activeCompanyId))
    ) {
      return sendError(
        res,
        400,
        "ACTIVE_COMPANY_REQUIRED",
        "Select an active company to view its dashboard.",
      );
    }

    const requestedRange = req.query.range ?? "30d";

    if (
      typeof requestedRange !== "string" ||
      !ALLOWED_RANGES.includes(requestedRange)
    ) {
      return sendError(
        res,
        400,
        "INVALID_DATE_RANGE",
        "The range must be one of: 7d, 30d, 90d, all.",
      );
    }

    const companyId = new mongoose.Types.ObjectId(String(activeCompanyId));

    const companyFilter = { company: companyId };
    const { range, startDate, endDate } = getDateRange(requestedRange);

    const periodFilter =
      range === "all"
        ? {}
        : {
            createdAt: {
              $gte: startDate,
              $lte: endDate,
            },
          };

    const workOrderFilter = {
      ...companyFilter,
      ...periodFilter,
    };

    const ticketFilter = {
      ...companyFilter,
      ...periodFilter,
    };

    // Build a previous period of exactly the same duration.
    // The previous period ends at startDate, which is excluded.
    const previousStartDate =
      range === "all"
        ? null
        : new Date(
            startDate.getTime() - (endDate.getTime() - startDate.getTime()),
          );

    const previousWorkOrderFilter =
      range === "all"
        ? null
        : {
            ...companyFilter,
            createdAt: {
              $gte: previousStartDate,
              $lt: startDate,
            },
          };

    const previousTicketFilter =
      range === "all"
        ? null
        : {
            ...companyFilter,
            createdAt: {
              $gte: previousStartDate,
              $lt: startDate,
            },
          };

    const [
      totalWorkOrders,
      openWorkOrders,
      workOrdersInProgress,
      completedWorkOrders,
      workOrderStatusCounts,
      recentWorkOrders,
      totalTickets,
      unresolvedTickets,
      ticketStatusCounts,
      activeInventoryItems,
      lowStockItems,
      recentLowStockItems,
      previousWorkOrders,
      previousTickets,
    ] = await Promise.all([
      WorkOrder.countDocuments(workOrderFilter),

      WorkOrder.countDocuments({
        ...workOrderFilter,
        status: { $in: OPEN_WORK_ORDER_STATUSES },
      }),

      WorkOrder.countDocuments({
        ...workOrderFilter,
        status: "IN_PROGRESS",
      }),

      WorkOrder.countDocuments({
        ...workOrderFilter,
        status: "COMPLETED",
      }),

      WorkOrder.aggregate([
        { $match: workOrderFilter },
        {
          $group: {
            _id: "$status",
            count: { $sum: 1 },
          },
        },
        { $sort: { _id: 1 } },
      ]),

      WorkOrder.find(workOrderFilter)
        .sort({ createdAt: -1, _id: -1 })
        .limit(5)
        .select(
          "workOrderNumber title status priority assignedTo createdAt scheduledStartAt",
        )
        .populate({
          path: "assignedTo",
          select: "fullName name email",
        })
        .lean(),

      Ticket.countDocuments(ticketFilter),

      Ticket.countDocuments({
        ...ticketFilter,
        status: { $in: UNRESOLVED_TICKET_STATUSES },
      }),

      Ticket.aggregate([
        { $match: ticketFilter },
        {
          $group: {
            _id: "$status",
            count: { $sum: 1 },
          },
        },
        { $sort: { _id: 1 } },
      ]),

      // Inventory is current state, not a historical period metric.
      InventoryItem.countDocuments({
        ...companyFilter,
        status: "ACTIVE",
      }),

      InventoryItem.countDocuments({
        ...companyFilter,
        status: "ACTIVE",
        $expr: {
          $lte: ["$quantityOnHand", "$reorderLevel"],
        },
      }),

      InventoryItem.find({
        ...companyFilter,
        status: "ACTIVE",
        $expr: {
          $lte: ["$quantityOnHand", "$reorderLevel"],
        },
      })
        .sort({ quantityOnHand: 1, name: 1 })
        .limit(5)
        .select("sku name unit quantityOnHand reorderLevel storageLocation")
        .lean(),

      // All-time mode has no previous period to compare.
      range === "all"
        ? Promise.resolve(null)
        : WorkOrder.countDocuments(previousWorkOrderFilter),

      range === "all"
        ? Promise.resolve(null)
        : Ticket.countDocuments(previousTicketFilter),
    ]);

    const toStatusMap = (items) =>
      Object.fromEntries(items.map(({ _id, count }) => [_id, count]));

    const formattedWorkOrders = recentWorkOrders.map((order) => ({
      id: String(order._id),
      workOrderNumber: order.workOrderNumber,
      title: order.title,
      status: order.status,
      priority: order.priority,
      createdAt: order.createdAt,
      scheduledStartAt: order.scheduledStartAt ?? null,
      assignee: order.assignedTo
        ? {
            id: String(order.assignedTo._id),
            name:
              order.assignedTo.fullName ??
              order.assignedTo.name ??
              order.assignedTo.email,
            email: order.assignedTo.email ?? null,
          }
        : null,
    }));

    const formattedLowStockItems = recentLowStockItems.map((item) => ({
      id: String(item._id),
      sku: item.sku,
      name: item.name,
      unit: item.unit,
      quantityOnHand: item.quantityOnHand,
      reorderLevel: item.reorderLevel,
      storageLocation: item.storageLocation ?? "",
    }));

    const periodComparison =
      range === "all"
        ? {
            available: false,
            previousPeriod: null,
            workOrders: null,
            tickets: null,
          }
        : {
            available: true,
            previousPeriod: {
              startDate: previousStartDate.toISOString(),
              endDate: startDate.toISOString(),
            },
            workOrders: {
              current: totalWorkOrders,
              previous: previousWorkOrders,
              changePercent: calculateChangePercent(
                totalWorkOrders,
                previousWorkOrders,
              ),
            },
            tickets: {
              current: totalTickets,
              previous: previousTickets,
              changePercent: calculateChangePercent(
                totalTickets,
                previousTickets,
              ),
            },
          };

    return res.status(200).json({
      success: true,
      message: "Dashboard overview retrieved successfully.",
      data: {
        range,
        dateRange: {
          startDate: startDate?.toISOString() ?? null,
          endDate: endDate?.toISOString() ?? null,
        },
        periodComparison,
        summary: {
          workOrders: {
            total: totalWorkOrders,
            open: openWorkOrders,
            inProgress: workOrdersInProgress,
            completed: completedWorkOrders,
          },
          tickets: {
            total: totalTickets,
            unresolved: unresolvedTickets,
          },
          inventory: {
            activeItems: activeInventoryItems,
            lowStockItems,
          },
        },
        workOrderStatuses: toStatusMap(workOrderStatusCounts),
        ticketStatuses: toStatusMap(ticketStatusCounts),
        recentWorkOrders: formattedWorkOrders,
        lowStockItems: formattedLowStockItems,
        generatedAt: new Date().toISOString(),
      },
      meta: {
        requestId: res.getHeader("X-Request-Id") ?? null,
      },
    });
  } catch (error) {
    next(error);
  }
}
