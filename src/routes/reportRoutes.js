import express from "express";

import { requireAuth } from "../middleware/requireAuth.js";
import { requireCompanyMembership } from "../middleware/requireCompanyMembership.js";
import { requireCompanyRole } from "../middleware/requireCompanyRole.js";
import { validateRequest } from "../middleware/validateRequest.js";

import {
  reportDateQuerySchema,
  reportTrendQuerySchema,
} from "../validators/reportValidator.js";

import {
  getOverview,
  getTickets,
  getWorkOrders,
  getAssets,
  getMaintenance,
  getInventory,
  getPurchasing,
} from "../controllers/reportController.js";

const reportRouter = express.Router();

reportRouter.use(requireAuth);
reportRouter.use(requireCompanyMembership);
reportRouter.use(requireCompanyRole("OWNER", "ADMIN", "MANAGER"));

reportRouter.get("/overview", getOverview);

reportRouter.get(
  "/tickets",
  validateRequest({ query: reportTrendQuerySchema }),
  getTickets,
);

reportRouter.get(
  "/work-orders",
  validateRequest({ query: reportDateQuerySchema }),
  getWorkOrders,
);

reportRouter.get(
  "/assets",
  validateRequest({ query: reportDateQuerySchema }),
  getAssets,
);

reportRouter.get("/maintenance", getMaintenance);
reportRouter.get("/inventory", getInventory);
reportRouter.get("/purchasing", getPurchasing);

export default reportRouter;
