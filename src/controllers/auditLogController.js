import {
  listAuditHistory,
  getAuditEntry,
} from "../services/auditHistoryService.js";

import { sendSuccess } from "../utils/apiResponse.js";
import AppError from "../utils/AppError.js";

const getCompanyId = (req) =>
  req.companyId ?? req.company?._id ?? req.company?.id;

const requireCompanyId = (req) => {
  const companyId = getCompanyId(req);

  if (!companyId) {
    throw new AppError("Company context is required.", {
      statusCode: 403,
      code: "COMPANY_CONTEXT_REQUIRED",
    });
  }

  return companyId;
};

//  GET /api/v1/audit-logs
export const getAuditLogs = async (req, res, next) => {
  try {
    const result = await listAuditHistory({
      companyId: requireCompanyId(req),
      query: req.validated?.query ?? req.query,
    });

    return sendSuccess(res, {
      message: "Audit history retrieved successfully.",
      data: result,
    });
  } catch (error) {
    return next(error);
  }
};

//  GET /api/v1/audit-logs/:auditLogId
export const getAuditLogById = async (req, res, next) => {
  try {
    const entry = await getAuditEntry({
      companyId: requireCompanyId(req),
      auditLogId: req.validated?.params?.auditLogId ?? req.params.auditLogId,
    });

    return sendSuccess(res, {
      message: "Audit entry retrieved successfully.",
      data: entry,
    });
  } catch (error) {
    return next(error);
  }
};
