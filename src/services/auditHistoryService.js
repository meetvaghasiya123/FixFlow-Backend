import mongoose from "mongoose";

import AuditLog from "../models/AuditLog.js";
import AppError from "../utils/AppError.js";

const DEFAULT_PAGE = 1;
const DEFAULT_LIMIT = 20;
const MAX_PAGE = 100_000;
const MAX_LIMIT = 100;

const ALLOWED_OUTCOMES = ["SUCCESS", "FAILURE", "DENIED"];

const throwValidationError = (message, code) => {
  throw new AppError(message, {
    statusCode: 400,
    code,
  });
};

const requireObjectId = (value, fieldName, code) => {
  // Accept a genuine ObjectId or a strict 24-character hexadecimal ID.
  // This supports company IDs supplied by Express middleware as ObjectIds.
  if (!mongoose.isObjectIdOrHexString(value)) {
    throwValidationError(`Invalid ${fieldName}.`, code);
  }

  return new mongoose.Types.ObjectId(value);
};

const optionalString = (value, fieldName, maxLength = 150) => {
  if (value === undefined || value === null || value === "") {
    return undefined;
  }

  if (typeof value !== "string" && typeof value !== "number") {
    throwValidationError(`Invalid ${fieldName}.`, "INVALID_AUDIT_FILTER");
  }

  const normalized = String(value).trim();

  if (!normalized || normalized.length > maxLength) {
    throwValidationError(`Invalid ${fieldName}.`, "INVALID_AUDIT_FILTER");
  }

  return normalized;
};

const parsePositiveInteger = (value, fieldName, defaultValue, maxValue) => {
  if (value === undefined || value === null || value === "") {
    return defaultValue;
  }

  const parsed = Number(value);

  if (
    !Number.isSafeInteger(parsed) ||
    parsed < 1 ||
    (maxValue !== undefined && parsed > maxValue)
  ) {
    throwValidationError(
      `${fieldName} must be a positive integer${
        maxValue !== undefined ? ` no greater than ${maxValue}` : ""
      }.`,
      "INVALID_AUDIT_PAGINATION",
    );
  }

  return parsed;
};

const parseDate = (value, fieldName) => {
  if (value === undefined || value === null || value === "") {
    return undefined;
  }

  if (typeof value !== "string") {
    throwValidationError(`Invalid ${fieldName} date.`, "INVALID_AUDIT_DATE");
  }

  const parsed = new Date(value);

  if (Number.isNaN(parsed.getTime())) {
    throwValidationError(`Invalid ${fieldName} date.`, "INVALID_AUDIT_DATE");
  }

  return parsed;
};

const normalizeFilters = (query = {}) => {
  if (!query || typeof query !== "object" || Array.isArray(query)) {
    throwValidationError(
      "Invalid audit query parameters.",
      "INVALID_AUDIT_FILTER",
    );
  }

  const action = optionalString(query.action, "action", 120);
  const entityType = optionalString(query.entityType, "entityType", 100);
  const entityId = optionalString(query.entityId, "entityId", 100);
  const outcome = optionalString(query.outcome, "outcome", 20);

  const actorId =
    query.actorId !== undefined &&
    query.actorId !== null &&
    query.actorId !== ""
      ? requireObjectId(query.actorId, "actor ID", "INVALID_AUDIT_ACTOR_ID")
      : undefined;

  const from = parseDate(query.from, "from");
  const to = parseDate(query.to, "to");

  if (from && to && from > to) {
    throwValidationError(
      "The from date must be earlier than or equal to the to date.",
      "INVALID_AUDIT_DATE_RANGE",
    );
  }

  const normalizedOutcome = outcome?.toUpperCase();

  if (normalizedOutcome && !ALLOWED_OUTCOMES.includes(normalizedOutcome)) {
    throwValidationError("Invalid audit outcome.", "INVALID_AUDIT_OUTCOME");
  }

  return {
    action: action?.toUpperCase(),
    entityType: entityType?.toUpperCase(),
    entityId,
    outcome: normalizedOutcome,
    actorId,
    from,
    to,
    page: parsePositiveInteger(query.page, "page", DEFAULT_PAGE, MAX_PAGE),
    limit: parsePositiveInteger(query.limit, "limit", DEFAULT_LIMIT, MAX_LIMIT),
  };
};

/**
 * List audit history for one company.
 *
 * Company scope is mandatory and cannot be overridden by query parameters.
 */
export const listAuditHistory = async ({ companyId, query = {} } = {}) => {
  const safeCompanyId = requireObjectId(
    companyId,
    "company ID",
    "INVALID_COMPANY",
  );

  const filters = normalizeFilters(query);

  const filter = {
    company: safeCompanyId,
  };

  if (filters.action) filter.action = filters.action;
  if (filters.entityType) filter.entityType = filters.entityType;
  if (filters.entityId) filter.entityId = filters.entityId;
  if (filters.outcome) filter.outcome = filters.outcome;
  if (filters.actorId) filter.actor = filters.actorId;

  if (filters.from || filters.to) {
    filter.createdAt = {};

    if (filters.from) {
      filter.createdAt.$gte = filters.from;
    }

    if (filters.to) {
      filter.createdAt.$lte = filters.to;
    }
  }

  const skip = (filters.page - 1) * filters.limit;

  if (!Number.isSafeInteger(skip)) {
    throwValidationError(
      "The requested page is too large.",
      "INVALID_AUDIT_PAGINATION",
    );
  }

  const [items, total] = await Promise.all([
    AuditLog.find(filter)
      .sort({ createdAt: -1, _id: -1 })
      .skip(skip)
      .limit(filters.limit)
      .populate("actor", "fullName email")
      .lean(),

    AuditLog.countDocuments(filter),
  ]);

  return {
    items,
    pagination: {
      page: filters.page,
      limit: filters.limit,
      total,
      totalPages: Math.ceil(total / filters.limit),
    },
  };
};

/**
 * Retrieve a single audit entry, scoped to the active company.
 */
export const getAuditEntry = async ({ companyId, auditLogId } = {}) => {
  const safeCompanyId = requireObjectId(
    companyId,
    "company ID",
    "INVALID_COMPANY",
  );

  const safeAuditLogId = requireObjectId(
    auditLogId,
    "audit log ID",
    "INVALID_AUDIT_LOG_ID",
  );

  const entry = await AuditLog.findOne({
    _id: safeAuditLogId,
    company: safeCompanyId,
  })
    .populate("actor", "fullName email")
    .lean();

  if (!entry) {
    throw new AppError("Audit entry not found.", {
      statusCode: 404,
      code: "AUDIT_ENTRY_NOT_FOUND",
    });
  }

  return entry;
};

// import mongoose from "mongoose";

// import AuditLog from "../models/AuditLog.js";
// import AppError from "../utils/AppError.js";

// const DEFAULT_PAGE = 1;
// const DEFAULT_LIMIT = 20;
// const MAX_LIMIT = 100;

// const ALLOWED_OUTCOMES = ["SUCCESS", "FAILURE", "DENIED"];

// const throwValidationError = (message, code) => {
//   throw new AppError(message, {
//     statusCode: 400,
//     code,
//   });
// };

// const requireObjectId = (value, fieldName, code) => {
//   if (
//     value === undefined ||
//     value === null ||
//     value === "" ||
//     !mongoose.isValidObjectId(value)
//   ) {
//     throwValidationError(`Invalid ${fieldName}.`, code);
//   }

//   return new mongoose.Types.ObjectId(value);
// };

// const optionalString = (value, fieldName, maxLength = 150) => {
//   if (value === undefined || value === null || value === "") {
//     return undefined;
//   }

//   if (typeof value !== "string" && typeof value !== "number") {
//     throwValidationError(`Invalid ${fieldName}.`, "INVALID_AUDIT_FILTER");
//   }

//   const normalized = String(value).trim();

//   if (!normalized || normalized.length > maxLength) {
//     throwValidationError(`Invalid ${fieldName}.`, "INVALID_AUDIT_FILTER");
//   }

//   return normalized;
// };

// const parsePositiveInteger = (value, fieldName, defaultValue, maxValue) => {
//   if (value === undefined || value === null || value === "") {
//     return defaultValue;
//   }

//   const parsed = Number(value);

//   if (
//     !Number.isSafeInteger(parsed) ||
//     parsed < 1 ||
//     (maxValue !== undefined && parsed > maxValue)
//   ) {
//     throwValidationError(
//       `${fieldName} must be a positive integer${
//         maxValue ? ` no greater than ${maxValue}` : ""
//       }.`,
//       "INVALID_AUDIT_PAGINATION",
//     );
//   }

//   return parsed;
// };

// const parseDate = (value, fieldName) => {
//   if (value === undefined || value === null || value === "") {
//     return undefined;
//   }

//   if (typeof value !== "string") {
//     throwValidationError(`Invalid ${fieldName} date.`, "INVALID_AUDIT_DATE");
//   }

//   const parsed = new Date(value);

//   if (Number.isNaN(parsed.getTime())) {
//     throwValidationError(`Invalid ${fieldName} date.`, "INVALID_AUDIT_DATE");
//   }

//   return parsed;
// };

// const normalizeFilters = (query = {}) => {
//   if (!query || typeof query !== "object" || Array.isArray(query)) {
//     throwValidationError(
//       "Invalid audit query parameters.",
//       "INVALID_AUDIT_FILTER",
//     );
//   }

//   const action = optionalString(query.action, "action", 120);
//   const entityType = optionalString(query.entityType, "entityType", 100);
//   const entityId = optionalString(query.entityId, "entityId", 100);
//   const outcome = optionalString(query.outcome, "outcome", 20);
//   const actorId = query.actorId
//     ? requireObjectId(query.actorId, "actor ID", "INVALID_AUDIT_ACTOR_ID")
//     : undefined;

//   const from = parseDate(query.from, "from");
//   const to = parseDate(query.to, "to");

//   if (from && to && from > to) {
//     throwValidationError(
//       "The from date must be earlier than or equal to the to date.",
//       "INVALID_AUDIT_DATE_RANGE",
//     );
//   }

//   const normalizedOutcome = outcome?.toUpperCase();

//   if (normalizedOutcome && !ALLOWED_OUTCOMES.includes(normalizedOutcome)) {
//     throwValidationError("Invalid audit outcome.", "INVALID_AUDIT_OUTCOME");
//   }

//   return {
//     action: action?.toUpperCase(),
//     entityType: entityType?.toUpperCase(),
//     entityId,
//     outcome: normalizedOutcome,
//     actorId,
//     from,
//     to,
//     page: parsePositiveInteger(query.page, "page", DEFAULT_PAGE),
//     limit: parsePositiveInteger(query.limit, "limit", DEFAULT_LIMIT, MAX_LIMIT),
//   };
// };

// /**
//  * List audit history for one company.
//  *
//  * Company scope is mandatory and cannot be overridden by query parameters.
//  */
// export const listAuditHistory = async ({ companyId, query = {} } = {}) => {
//   const safeCompanyId = requireObjectId(
//     companyId,
//     "company ID",
//     "INVALID_COMPANY",
//   );

//   const filters = normalizeFilters(query);

//   const filter = {
//     company: safeCompanyId,
//   };

//   if (filters.action) filter.action = filters.action;
//   if (filters.entityType) filter.entityType = filters.entityType;
//   if (filters.entityId) filter.entityId = filters.entityId;
//   if (filters.outcome) filter.outcome = filters.outcome;
//   if (filters.actorId) filter.actor = filters.actorId;

//   if (filters.from || filters.to) {
//     filter.createdAt = {};

//     if (filters.from) {
//       filter.createdAt.$gte = filters.from;
//     }

//     if (filters.to) {
//       filter.createdAt.$lte = filters.to;
//     }
//   }

//   const skip = (filters.page - 1) * filters.limit;

//   if (!Number.isSafeInteger(skip)) {
//     throwValidationError(
//       "The requested page is too large.",
//       "INVALID_AUDIT_PAGINATION",
//     );
//   }

//   const [items, total] = await Promise.all([
//     AuditLog.find(filter)
//       .sort({ createdAt: -1, _id: -1 })
//       .skip(skip)
//       .limit(filters.limit)
//       .populate("actor", "fullName email")
//       .lean(),

//     AuditLog.countDocuments(filter),
//   ]);

//   return {
//     items,
//     pagination: {
//       page: filters.page,
//       limit: filters.limit,
//       total,
//       totalPages: Math.ceil(total / filters.limit),
//     },
//   };
// };

// /**
//  * Retrieve a single audit entry, scoped to the active company.
//  */
// export const getAuditEntry = async ({ companyId, auditLogId } = {}) => {
//   const safeCompanyId = requireObjectId(
//     companyId,
//     "company ID",
//     "INVALID_COMPANY",
//   );

//   const safeAuditLogId = requireObjectId(
//     auditLogId,
//     "audit log ID",
//     "INVALID_AUDIT_LOG_ID",
//   );

//   const entry = await AuditLog.findOne({
//     _id: safeAuditLogId,
//     company: safeCompanyId,
//   })
//     .populate("actor", "fullName email")
//     .lean();

//   if (!entry) {
//     throw new AppError("Audit entry not found.", {
//       statusCode: 404,
//       code: "AUDIT_ENTRY_NOT_FOUND",
//     });
//   }

//   return entry;
// };

// // import mongoose from "mongoose";

// // import AuditLog from "../models/AuditLog.js";
// // import AppError from "../utils/AppError.js";

// // export const listAuditHistory = async ({ companyId, query }) => {
// //   if (!mongoose.isValidObjectId(companyId)) {
// //     throw new AppError("An active company is required.", {
// //       statusCode: 400,
// //       code: "INVALID_COMPANY",
// //     });
// //   }

// //   const filter = {
// //     company: companyId,
// //   };

// //   if (query.action) {
// //     filter.action = query.action;
// //   }

// //   if (query.entityType) {
// //     filter.entityType = query.entityType;
// //   }

// //   if (query.entityId) {
// //     filter.entityId = query.entityId;
// //   }

// //   if (query.outcome) {
// //     filter.outcome = query.outcome;
// //   }

// //   if (query.actorId) {
// //     filter.actor = query.actorId;
// //   }

// //   if (query.from || query.to) {
// //     filter.createdAt = {};

// //     if (query.from) {
// //       filter.createdAt.$gte = new Date(query.from);
// //     }

// //     if (query.to) {
// //       filter.createdAt.$lte = new Date(query.to);
// //     }
// //   }

// //   const page = query.page;
// //   const limit = query.limit;
// //   const skip = (page - 1) * limit;

// //   const [items, total] = await Promise.all([
// //     AuditLog.find(filter)
// //       .sort({ createdAt: -1, _id: -1 })
// //       .skip(skip)
// //       .limit(limit)
// //       .populate("actor", "fullName email")
// //       .lean(),

// //     AuditLog.countDocuments(filter),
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

// // export const getAuditEntry = async ({ companyId, auditLogId }) => {
// //   if (!mongoose.isValidObjectId(auditLogId)) {
// //     throw new AppError("Invalid audit log ID.", {
// //       statusCode: 400,
// //       code: "INVALID_AUDIT_LOG_ID",
// //     });
// //   }

// //   const entry = await AuditLog.findOne({
// //     _id: auditLogId,
// //     company: companyId,
// //   })
// //     .populate("actor", "fullName email")
// //     .lean();

// //   if (!entry) {
// //     throw new AppError("Audit entry not found.", {
// //       statusCode: 404,
// //       code: "AUDIT_ENTRY_NOT_FOUND",
// //     });
// //   }

// //   return entry;
// // };
