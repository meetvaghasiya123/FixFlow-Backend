import mongoose from "mongoose";

import AuditLog from "../models/AuditLog.js";

const SENSITIVE_KEY_PATTERN =
  /password|passwd|secret|token|authorization|cookie|credential|api.?key|access.?key|private.?key|session/i;

const DANGEROUS_KEYS = new Set(["__proto__", "prototype", "constructor"]);

const ALLOWED_ACTOR_TYPES = ["USER", "SYSTEM", "ANONYMOUS"];
const ALLOWED_OUTCOMES = ["SUCCESS", "FAILURE", "DENIED"];

const MAX_DEPTH = 5;
const MAX_ARRAY_ITEMS = 30;
const MAX_OBJECT_KEYS = 50;
const MAX_STRING_LENGTH = 1000;

const sanitizeValue = (value, depth = 0, seen = new WeakSet()) => {
  if (value === null || value === undefined) {
    return value;
  }

  if (typeof value === "string") {
    return value.slice(0, MAX_STRING_LENGTH);
  }

  if (typeof value === "number" || typeof value === "boolean") {
    return value;
  }

  if (typeof value === "bigint") {
    return value.toString();
  }

  if (typeof value !== "object") {
    return String(value).slice(0, MAX_STRING_LENGTH);
  }

  if (depth >= MAX_DEPTH) {
    return "[TRUNCATED]";
  }

  if (seen.has(value)) {
    return "[CIRCULAR]";
  }

  if (value instanceof Date) {
    return Number.isNaN(value.getTime())
      ? "[INVALID_DATE]"
      : value.toISOString();
  }

  seen.add(value);

  if (Array.isArray(value)) {
    return value
      .slice(0, MAX_ARRAY_ITEMS)
      .map((item) => sanitizeValue(item, depth + 1, seen));
  }

  const prototype = Object.getPrototypeOf(value);

  if (prototype !== Object.prototype && prototype !== null) {
    return "[UNSUPPORTED_OBJECT]";
  }

  const result = {};
  const entries = Object.entries(value).slice(0, MAX_OBJECT_KEYS);

  for (const [key, nestedValue] of entries) {
    if (DANGEROUS_KEYS.has(key)) {
      continue;
    }

    if (SENSITIVE_KEY_PATTERN.test(key)) {
      result[key] = "[REDACTED]";
      continue;
    }

    result[key] = sanitizeValue(nestedValue, depth + 1, seen);
  }

  return result;
};

const optionalObjectId = (value, fieldName) => {
  if (value === undefined || value === null || value === "") {
    return undefined;
  }

  if (!mongoose.isValidObjectId(value)) {
    throw new TypeError(`Invalid ${fieldName} supplied to audit service.`);
  }

  return new mongoose.Types.ObjectId(value);
};

const optionalString = (value, fieldName, maxLength) => {
  if (value === undefined || value === null || value === "") {
    return undefined;
  }

  if (typeof value !== "string" && typeof value !== "number") {
    throw new TypeError(`${fieldName} must be a string or number.`);
  }

  const normalized = String(value).trim();

  if (!normalized) {
    return undefined;
  }

  return normalized.slice(0, maxLength);
};

const sanitizeMetadata = (metadata) => {
  if (metadata === undefined || metadata === null) {
    return undefined;
  }

  if (
    typeof metadata !== "object" ||
    Array.isArray(metadata) ||
    (Object.getPrototypeOf(metadata) !== Object.prototype &&
      Object.getPrototypeOf(metadata) !== null)
  ) {
    throw new TypeError("Audit metadata must be a plain object.");
  }

  return sanitizeValue(metadata);
};

export const recordAuditEvent = async ({
  companyId,
  actorId,
  actorType,
  action,
  entityType,
  entityId,
  outcome = "SUCCESS",
  requestId,
  ipAddress,
  userAgent,
  metadata,
  session,
} = {}) => {
  const safeCompanyId = optionalObjectId(companyId, "companyId");
  const safeActorId = optionalObjectId(actorId, "actorId");

  if (typeof action !== "string") {
    throw new TypeError("Audit action is required.");
  }

  const normalizedAction = action.trim().toUpperCase();

  if (!normalizedAction) {
    throw new TypeError("Audit action cannot be empty.");
  }

  if (!ALLOWED_OUTCOMES.includes(outcome)) {
    throw new TypeError("Invalid audit outcome.");
  }

  const resolvedActorType = actorType ?? (safeActorId ? "USER" : "SYSTEM");

  if (!ALLOWED_ACTOR_TYPES.includes(resolvedActorType)) {
    throw new TypeError("Invalid audit actor type.");
  }

  if (resolvedActorType === "USER" && !safeActorId) {
    throw new TypeError("A USER audit event requires an actorId.");
  }

  if (resolvedActorType !== "USER" && safeActorId) {
    throw new TypeError("Only USER audit events may include an actorId.");
  }

  if (
    session !== undefined &&
    (!session || typeof session.withTransaction !== "function")
  ) {
    throw new TypeError("Invalid MongoDB session supplied to audit service.");
  }

  const safeMetadata = sanitizeMetadata(metadata);

  const auditLog = new AuditLog({
    company: safeCompanyId,
    actor: safeActorId,
    actorType: resolvedActorType,
    action: normalizedAction.slice(0, 120),
    entityType: optionalString(entityType, "entityType", 100)?.toUpperCase(),
    entityId: optionalString(entityId, "entityId", 100),
    outcome,
    requestId: optionalString(requestId, "requestId", 150),
    ipAddress: optionalString(ipAddress, "ipAddress", 100),
    userAgent: optionalString(userAgent, "userAgent", 500),
    metadata: safeMetadata,
  });

  await auditLog.save(session ? { session } : undefined);

  return auditLog;
};

export const recordRequestAuditEvent = async (req, event = {}) => {
  if (!req || typeof req !== "object") {
    throw new TypeError("A valid Express request is required.");
  }

  if (!event || typeof event !== "object") {
    throw new TypeError("An audit event object is required.");
  }

  const companyId =
    event.companyId ??
    req.companyId ??
    req.company?._id ??
    req.company?.id ??
    req.session?.activeCompanyId;

  const actorId =
    req.user?.userId ??
    req.user?._id ??
    req.user?.id ??
    req.session?.userId ??
    req.session?.user?._id;

  return recordAuditEvent({
    companyId,
    actorId,

    actorType: event.actorType,
    action: event.action,
    entityType: event.entityType,
    entityId: event.entityId,
    outcome: event.outcome ?? "SUCCESS",

    requestId:
      req.requestId ??
      req.get?.("X-Request-Id") ??
      req.res?.getHeader?.("X-Request-Id"),

    ipAddress: req.ip,
    userAgent: req.get?.("User-Agent"),

    metadata: event.metadata,
    session: event.session,
  });
};
