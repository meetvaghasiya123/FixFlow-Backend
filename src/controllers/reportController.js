import {
  getOverviewReport,
  getTicketReport,
  getWorkOrderReport,
  getAssetReport,
  getMaintenanceReport,
  getInventoryReport,
  getPurchasingReport,
} from "../services/reportService.js";

import { sendSuccess } from "../utils/apiResponse.js";

const getCompanyId = (req) =>
  req.companyId ?? req.company?._id ?? req.company?.id;

const handleReport = (reportFunction, message) => {
  return async (req, res, next) => {
    try {
      const data = await reportFunction({
        companyId: getCompanyId(req),
        query: req.validated?.query ?? req.query,
      });

      return sendSuccess(res, {
        message,
        data,
      });
    } catch (error) {
      return next(error);
    }
  };
};

export const getOverview = handleReport(
  getOverviewReport,
  "Overview report retrieved successfully.",
);

export const getTickets = handleReport(
  getTicketReport,
  "Ticket report retrieved successfully.",
);

export const getWorkOrders = handleReport(
  getWorkOrderReport,
  "Work order report retrieved successfully.",
);

export const getAssets = handleReport(
  getAssetReport,
  "Asset report retrieved successfully.",
);

export const getMaintenance = handleReport(
  getMaintenanceReport,
  "Preventive maintenance report retrieved successfully.",
);

export const getInventory = handleReport(
  getInventoryReport,
  "Inventory report retrieved successfully.",
);

export const getPurchasing = handleReport(
  getPurchasingReport,
  "Purchasing report retrieved successfully.",
);

// import {
//   getOverviewReport,
//   getTicketReport,
//   getWorkOrderReport,
//   getAssetReport,
//   getMaintenanceReport,
//   getInventoryReport,
//   getPurchasingReport,
// } from "../services/reportService.js";

// import { sendSuccess } from "../utils/apiResponse.js";

// const getCompanyId = (req) =>
//   req.companyId ?? req.company?._id ?? req.company?.id;

// const handleReport = (reportFunction, message) => {
//   return async (req, res, next) => {
//     try {
//       const data = await reportFunction({
//         companyId: getCompanyId(req),
//         query: req.validated?.query ?? req.query,
//       });

//       return sendSuccess(res, {
//         message,
//         data,
//       });
//     } catch (error) {
//       return next(error);
//     }
//   };
// };

// export const getOverview = handleReport(
//   getOverviewReport,
//   "Overview report retrieved successfully.",
// );

// export const getTickets = handleReport(
//   getTicketReport,
//   "Ticket report retrieved successfully.",
// );

// export const getWorkOrders = handleReport(
//   getWorkOrderReport,
//   "Work order report retrieved successfully.",
// );

// export const getAssets = handleReport(
//   getAssetReport,
//   "Asset report retrieved successfully.",
// );

// export const getMaintenance = handleReport(
//   getMaintenanceReport,
//   "Preventive maintenance report retrieved successfully.",
// );

// export const getInventory = handleReport(
//   getInventoryReport,
//   "Inventory report retrieved successfully.",
// );

// export const getPurchasing = handleReport(
//   getPurchasingReport,
//   "Purchasing report retrieved successfully.",
// );
