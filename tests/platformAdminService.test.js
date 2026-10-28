import { beforeEach, describe, expect, it, vi } from "vitest";

const {
  companyFindByIdMock,
  membershipMock,
  companySubscriptionMock,
  subscriptionPlanFindByIdMock,
  recordAuditEventMock,
} = vi.hoisted(() => ({
  companyFindByIdMock: vi.fn(),
  membershipMock: { countDocuments: vi.fn() },
  companySubscriptionMock: { findOne: vi.fn() },
  subscriptionPlanFindByIdMock: vi.fn(),
  recordAuditEventMock: vi.fn(),
}));

vi.mock("../src/models/Company.js", () => ({
  default: {
    findById: companyFindByIdMock,
  },
}));

vi.mock("../src/models/Membership.js", () => ({
  default: membershipMock,
}));

vi.mock("../src/models/CompanySubscription.js", () => ({
  default: companySubscriptionMock,
}));

vi.mock("../src/models/SubscriptionPlan.js", () => ({
  default: {
    findById: subscriptionPlanFindByIdMock,
  },
}));

vi.mock("../src/services/auditLogService.js", () => ({
  recordAuditEvent: recordAuditEventMock,
}));

import {
  setCompanyStatus,
  updatePlan,
} from "../src/services/platformAdminService.js";

const companyId = "507f1f77bcf86cd799439011";
const adminId = "507f1f77bcf86cd799439012";
const planId = "507f1f77bcf86cd799439013";

const req = {
  platformAdmin: { userId: adminId },
  id: "test-request-id",
  get: vi.fn(() => "test-request-id"),
};

function makeCompany() {
  return {
    _id: companyId,
    status: "ACTIVE",
    platformStatus: "ACTIVE",
    platformSuspensionReason: null,
    platformSuspendedAt: null,
    platformSuspendedBy: null,
    save: vi.fn().mockResolvedValue(undefined),
  };
}

function makePlan() {
  const plan = {
    _id: planId,
    code: "PRO",
    name: "Professional",
    description: "",
    pricePaise: 99900,
    billingInterval: "MONTHLY",
    trialDays: 7,
    sortOrder: 1,
    features: {
      preventiveMaintenance: true,
      inventoryManagement: true,
      advancedReports: true,
    },
    save: vi.fn().mockResolvedValue(undefined),
    set(path, value) {
      const [parent, child] = path.split(".");
      this[parent][child] = value;
    },
    toObject() {
      return {
        _id: this._id,
        code: this.code,
        name: this.name,
        description: this.description,
        pricePaise: this.pricePaise,
        billingInterval: this.billingInterval,
        trialDays: this.trialDays,
        sortOrder: this.sortOrder,
        features: { ...this.features },
      };
    },
  };

  return plan;
}

describe("Platform Admin service", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    recordAuditEventMock.mockResolvedValue(undefined);
  });

  describe("setCompanyStatus", () => {
    it("suspends a company and records an audit event", async () => {
      const company = makeCompany();
      companyFindByIdMock.mockResolvedValue(company);

      const result = await setCompanyStatus({
        companyId,
        suspended: true,
        reason: "Policy violation",
        req,
      });

      expect(company.platformStatus).toBe("SUSPENDED");
      expect(company.platformSuspensionReason).toBe("Policy violation");
      expect(company.platformSuspendedAt).toBeInstanceOf(Date);
      expect(company.platformSuspendedBy).toBe(adminId);
      expect(company.save).toHaveBeenCalledOnce();

      expect(recordAuditEventMock).toHaveBeenCalledWith(
        expect.objectContaining({
          actorId: adminId,
          action: "PLATFORM_COMPANY_SUSPENDED",
          entityType: "COMPANY",
          entityId: companyId,
          outcome: "SUCCESS",
          metadata: { reason: "Policy violation" },
        }),
      );

      expect(result.platformStatus).toBe("SUSPENDED");
    });

    it("reactivates platform access and clears suspension metadata", async () => {
      const company = makeCompany();
      company.platformStatus = "SUSPENDED";
      company.platformSuspensionReason = "Previous violation";
      company.platformSuspendedAt = new Date();
      company.platformSuspendedBy = adminId;

      companyFindByIdMock.mockResolvedValue(company);

      const result = await setCompanyStatus({
        companyId,
        suspended: false,
        req,
      });

      expect(company.platformStatus).toBe("ACTIVE");
      expect(company.platformSuspensionReason).toBeNull();
      expect(company.platformSuspendedAt).toBeNull();
      expect(company.platformSuspendedBy).toBeNull();

      expect(recordAuditEventMock).toHaveBeenCalledWith(
        expect.objectContaining({
          action: "PLATFORM_COMPANY_REACTIVATED",
          entityType: "COMPANY",
          entityId: companyId,
        }),
      );

      expect(result.platformStatus).toBe("ACTIVE");
    });

    it("returns a 404 error when the company does not exist", async () => {
      companyFindByIdMock.mockResolvedValue(null);

      await expect(
        setCompanyStatus({
          companyId,
          suspended: true,
          reason: "Policy violation",
          req,
        }),
      ).rejects.toMatchObject({
        statusCode: 404,
        code: "COMPANY_NOT_FOUND",
      });

      expect(recordAuditEventMock).not.toHaveBeenCalled();
    });
  });

  describe("updatePlan", () => {
    it("updates only the feature flag supplied in a partial update", async () => {
      const plan = makePlan();
      subscriptionPlanFindByIdMock.mockResolvedValue(plan);

      const result = await updatePlan({
        planId,
        payload: {
          features: {
            advancedReports: false,
          },
        },
        req,
      });

      expect(plan.features).toEqual({
        preventiveMaintenance: true,
        inventoryManagement: true,
        advancedReports: false,
      });

      expect(plan.save).toHaveBeenCalledOnce();
      expect(result.features).toEqual({
        preventiveMaintenance: true,
        inventoryManagement: true,
        advancedReports: false,
      });

      expect(recordAuditEventMock).toHaveBeenCalledWith(
        expect.objectContaining({
          actorId: adminId,
          action: "PLATFORM_SUBSCRIPTION_PLAN_UPDATED",
          entityType: "SUBSCRIPTION_PLAN",
          entityId: planId,
          outcome: "SUCCESS",
          metadata: {
            changedFields: ["features"],
          },
        }),
      );
    });

    it("updates ordinary plan fields", async () => {
      const plan = makePlan();
      subscriptionPlanFindByIdMock.mockResolvedValue(plan);

      const result = await updatePlan({
        planId,
        payload: {
          name: "Enterprise",
          pricePaise: 199900,
        },
        req,
      });

      expect(result.name).toBe("Enterprise");
      expect(result.pricePaise).toBe(199900);
      expect(plan.save).toHaveBeenCalledOnce();
    });

    it("returns a 404 error when the plan does not exist", async () => {
      subscriptionPlanFindByIdMock.mockResolvedValue(null);

      await expect(
        updatePlan({
          planId,
          payload: { name: "Enterprise" },
          req,
        }),
      ).rejects.toMatchObject({
        statusCode: 404,
        code: "SUBSCRIPTION_PLAN_NOT_FOUND",
      });

      expect(recordAuditEventMock).not.toHaveBeenCalled();
    });

    it("does not report success if audit logging fails", async () => {
      const plan = makePlan();
      subscriptionPlanFindByIdMock.mockResolvedValue(plan);
      recordAuditEventMock.mockRejectedValue(
        new Error("Audit storage unavailable"),
      );

      await expect(
        updatePlan({
          planId,
          payload: { name: "Enterprise" },
          req,
        }),
      ).rejects.toThrow("Audit storage unavailable");

      // The database save has already happened before the audit call.
      // This test documents the current behavior; it does not provide
      // transactional rollback of the saved plan.
      expect(plan.save).toHaveBeenCalledOnce();
    });
  });
});
