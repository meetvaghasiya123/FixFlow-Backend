import express from "express";

import { getDashboardOverview } from "../controllers/dashboardController.js";
import { requireAuth } from "../middleware/requireAuth.js";
import { requireCompanyMembership } from "../middleware/requireCompanyMembership.js";

const dashboardRouter = express.Router();

// All dashboard data requires authentication and active-company membership.
dashboardRouter.get(
  "/overview",
  requireAuth,
  requireCompanyMembership,
  getDashboardOverview,
);

export default dashboardRouter;
