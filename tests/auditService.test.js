import { beforeEach, describe, expect, it, vi } from "vitest";

const { saveMock, capturedAuditEntries } = vi.hoisted(() => ({
  saveMock: vi.fn(),
  capturedAuditEntries: [],
}));

vi.mock("../src/models/AuditLog.js", () => {
  class MockAuditLog {
    constructor(data) {
      Object.assign(this, data);
      capturedAuditEntries.push(this);
    }

    save(options) {
      return saveMock(this, options);
    }
  }

  return { default: MockAuditLog };
});

import {
  recordAuditEvent,
  recordRequestAuditEvent,
} from "../src/services/auditLogService.js";

const validUserId = "507f1f77bcf86cd799439011";
const validCompanyId = "507f191e810c19729de860ea";

describe("Audit service", () => {
  beforeEach(() => {
    saveMock.mockReset();
    saveMock.mockResolvedValue(undefined);
    capturedAuditEntries.length = 0;
  });

  describe("recordAuditEvent", () => {
    it("records a successful user event", async () => {
      await recordAuditEvent({
        companyId: validCompanyId,
        actorId: validUserId,
        action: "ticket_created",
        entityType: "ticket",
        entityId: "ticket-123",
        metadata: { source: "api" },
      });

      expect(saveMock).toHaveBeenCalledTimes(1);

      const entry = capturedAuditEntries[0];

      expect(entry.company.toString()).toBe(validCompanyId);
      expect(entry.actor.toString()).toBe(validUserId);
      expect(entry.actorType).toBe("USER");
      expect(entry.action).toBe("TICKET_CREATED");
      expect(entry.entityType).toBe("TICKET");
      expect(entry.entityId).toBe("ticket-123");
      expect(entry.outcome).toBe("SUCCESS");
      expect(entry.metadata).toEqual({ source: "api" });
    });

    it("allows anonymous authentication failure events", async () => {
      await recordAuditEvent({
        actorType: "ANONYMOUS",
        action: "AUTH_LOGIN_FAILURE",
        outcome: "FAILURE",
      });

      const entry = capturedAuditEntries[0];

      expect(entry.actorType).toBe("ANONYMOUS");
      expect(entry.actor).toBeUndefined();
      expect(entry.outcome).toBe("FAILURE");
    });

    it("redacts sensitive metadata keys", async () => {
      await recordAuditEvent({
        actorType: "SYSTEM",
        action: "SECURITY_EVENT",
        metadata: {
          email: "user@example.com",
          password: "do-not-store",
          accessToken: "do-not-store",
          nested: {
            apiKey: "do-not-store",
            safeValue: "visible",
          },
        },
      });

      expect(capturedAuditEntries[0].metadata).toEqual({
        email: "user@example.com",
        password: "[REDACTED]",
        accessToken: "[REDACTED]",
        nested: {
          apiKey: "[REDACTED]",
          safeValue: "visible",
        },
      });
    });

    it("rejects invalid actor types", async () => {
      await expect(
        recordAuditEvent({
          actorType: "ADMIN",
          action: "SECURITY_EVENT",
        }),
      ).rejects.toThrow("Invalid audit actor type.");

      expect(saveMock).not.toHaveBeenCalled();
    });

    it("rejects a user event without an actor ID", async () => {
      await expect(
        recordAuditEvent({
          actorType: "USER",
          action: "AUTH_LOGIN_SUCCESS",
        }),
      ).rejects.toThrow("A USER audit event requires an actorId.");

      expect(saveMock).not.toHaveBeenCalled();
    });

    it("rejects an actor ID for a non-user event", async () => {
      await expect(
        recordAuditEvent({
          actorType: "ANONYMOUS",
          actorId: validUserId,
          action: "AUTH_LOGIN_FAILURE",
        }),
      ).rejects.toThrow("Only USER audit events may include an actorId.");

      expect(saveMock).not.toHaveBeenCalled();
    });

    it("rejects invalid company IDs", async () => {
      await expect(
        recordAuditEvent({
          companyId: "not-an-object-id",
          actorType: "SYSTEM",
          action: "SECURITY_EVENT",
        }),
      ).rejects.toThrow("Invalid companyId supplied to audit service.");

      expect(saveMock).not.toHaveBeenCalled();
    });

    it("rejects unsupported audit outcomes", async () => {
      await expect(
        recordAuditEvent({
          actorType: "SYSTEM",
          action: "SECURITY_EVENT",
          outcome: "UNKNOWN",
        }),
      ).rejects.toThrow("Invalid audit outcome.");

      expect(saveMock).not.toHaveBeenCalled();
    });

    it("propagates audit persistence failures", async () => {
      saveMock.mockRejectedValueOnce(new Error("Database unavailable"));

      await expect(
        recordAuditEvent({
          actorType: "SYSTEM",
          action: "SECURITY_EVENT",
        }),
      ).rejects.toThrow("Database unavailable");
    });

    it("passes a supplied session to save", async () => {
      const session = {
        withTransaction: vi.fn(),
      };

      await recordAuditEvent({
        actorType: "SYSTEM",
        action: "SECURITY_EVENT",
        session,
      });

      expect(saveMock).toHaveBeenCalledWith(capturedAuditEntries[0], {
        session,
      });
    });
  });

  describe("recordRequestAuditEvent", () => {
    it("extracts safe request context", async () => {
      const req = {
        companyId: validCompanyId,
        user: { userId: validUserId },
        requestId: "request-123",
        ip: "127.0.0.1",
        get: vi.fn((header) => {
          if (header === "User-Agent") {
            return "Vitest";
          }

          return undefined;
        }),
      };

      await recordRequestAuditEvent(req, {
        action: "TICKET_UPDATED",
        entityType: "TICKET",
        entityId: "ticket-123",
        metadata: { changedField: "status" },
      });

      const entry = capturedAuditEntries[0];

      expect(entry.company.toString()).toBe(validCompanyId);
      expect(entry.actor.toString()).toBe(validUserId);
      expect(entry.requestId).toBe("request-123");
      expect(entry.ipAddress).toBe("127.0.0.1");
      expect(entry.userAgent).toBe("Vitest");
      expect(entry.metadata).toEqual({ changedField: "status" });
    });

    it("rejects an invalid request object", async () => {
      await expect(
        recordRequestAuditEvent(null, {
          action: "SECURITY_EVENT",
        }),
      ).rejects.toThrow("A valid Express request is required.");
    });
  });
});
