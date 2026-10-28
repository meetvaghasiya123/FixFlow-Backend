import express from "express";

import { requireAuth } from "../middleware/requireAuth.js";
import { requireCompanyMembership } from "../middleware/requireCompanyMembership.js";
import { requireCompanyRole } from "../middleware/requireCompanyRole.js";
import { validateRequest } from "../middleware/validateRequest.js";

import {
  auditLogListQuerySchema,
  auditLogParamsSchema,
} from "../validators/auditLogValidator.js";

import {
  getAuditLogs,
  getAuditLogById,
} from "../controllers/auditLogController.js";

const auditLogRouter = express.Router();

// All audit-history endpoints require authentication,
// active company membership, and an authorized company role.
auditLogRouter.use(requireAuth);
auditLogRouter.use(requireCompanyMembership);
auditLogRouter.use(requireCompanyRole("OWNER", "ADMIN"));

// GET /api/v1/audit-logs
auditLogRouter.get(
  "/",
  validateRequest({ query: auditLogListQuerySchema }),
  getAuditLogs,
);

// GET /api/v1/audit-logs/:auditLogId
auditLogRouter.get(
  "/:auditLogId",
  validateRequest({ params: auditLogParamsSchema }),
  getAuditLogById,
);

export default auditLogRouter;
