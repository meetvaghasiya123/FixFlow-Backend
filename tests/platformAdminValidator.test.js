import { describe, expect, it } from "vitest";

import {
  companyListQuerySchema,
  companyParamsSchema,
  suspendCompanySchema,
  companyMemberQuerySchema,
  planParamsSchema,
  createPlanSchema,
  updatePlanSchema,
  planStatusSchema,
  subscriptionListQuerySchema,
} from "../src/validators/platformAdminValidator.js";

const validId = "507f1f77bcf86cd799439011";

const validPlan = {
  code: "PRO",
  name: "Professional",
  description: "Professional subscription plan",
  currency: "INR",
  pricePaise: 99900,
  billingInterval: "MONTHLY",
  trialDays: 7,
  limits: {
    members: 50,
    assets: 1000,
    workOrdersPerMonth: 500,
  },
  features: {
    preventiveMaintenance: true,
    inventoryManagement: false,
    advancedReports: true,
  },
  sortOrder: 1,
};

describe("Platform Admin validators", () => {
  describe("company list query", () => {
    it("applies default pagination", () => {
      expect(companyListQuerySchema.parse({})).toMatchObject({
        page: 1,
        limit: 20,
      });
    });

    it("coerces pagination query strings into numbers", () => {
      expect(
        companyListQuerySchema.parse({
          page: "2",
          limit: "50",
          platformStatus: "ACTIVE",
        }),
      ).toMatchObject({
        page: 2,
        limit: 50,
        platformStatus: "ACTIVE",
      });
    });

    it("rejects a limit greater than 100", () => {
      expect(companyListQuerySchema.safeParse({ limit: "101" }).success).toBe(
        false,
      );
    });

    it("rejects unsupported company status filters", () => {
      expect(
        companyListQuerySchema.safeParse({
          platformStatus: "DELETED",
        }).success,
      ).toBe(false);
    });
  });

  describe("company and plan IDs", () => {
    it("accepts a valid company ID", () => {
      expect(
        companyParamsSchema.safeParse({ companyId: validId }).success,
      ).toBe(true);
    });

    it("rejects malformed company IDs", () => {
      expect(
        companyParamsSchema.safeParse({ companyId: "not-an-id" }).success,
      ).toBe(false);
    });

    it("rejects malformed plan IDs", () => {
      expect(planParamsSchema.safeParse({ planId: "123" }).success).toBe(false);
    });
  });

  describe("company suspension", () => {
    it("accepts a trimmed reason", () => {
      expect(
        suspendCompanySchema.parse({
          reason: "  Policy violation  ",
        }),
      ).toEqual({ reason: "Policy violation" });
    });

    it("rejects a reason that is too short", () => {
      expect(suspendCompanySchema.safeParse({ reason: "no" }).success).toBe(
        false,
      );
    });

    it("rejects a reason longer than 1000 characters", () => {
      expect(
        suspendCompanySchema.safeParse({
          reason: "x".repeat(1001),
        }).success,
      ).toBe(false);
    });
  });

  describe("company member query", () => {
    it("accepts search and pagination", () => {
      expect(
        companyMemberQuerySchema.safeParse({
          page: "3",
          limit: "10",
          search: "  alex  ",
        }),
      ).toMatchObject({
        success: true,
        data: {
          page: 3,
          limit: 10,
          search: "alex",
        },
      });
    });
  });

  describe("subscription plan creation", () => {
    it("accepts a valid plan with Boolean feature flags", () => {
      expect(createPlanSchema.safeParse(validPlan).success).toBe(true);
    });

    it("applies defaults for optional plan fields", () => {
      const result = createPlanSchema.parse({
        code: "STARTER",
        name: "Starter",
        pricePaise: 0,
        billingInterval: "MONTHLY",
        limits: {
          members: 5,
          assets: 20,
          workOrdersPerMonth: 10,
        },
      });

      expect(result.currency).toBe("INR");
      expect(result.description).toBe("");
      expect(result.trialDays).toBe(0);
      expect(result.sortOrder).toBe(0);
      expect(result.features).toEqual({
        preventiveMaintenance: false,
        inventoryManagement: false,
        advancedReports: false,
      });
    });

    it("rejects feature arrays because the model requires an object", () => {
      expect(
        createPlanSchema.safeParse({
          ...validPlan,
          features: ["advancedReports"],
        }).success,
      ).toBe(false);
    });

    it("rejects negative prices", () => {
      expect(
        createPlanSchema.safeParse({
          ...validPlan,
          pricePaise: -1,
        }).success,
      ).toBe(false);
    });

    it("rejects invalid billing intervals", () => {
      expect(
        createPlanSchema.safeParse({
          ...validPlan,
          billingInterval: "WEEKLY",
        }).success,
      ).toBe(false);
    });

    it("rejects a member limit below one", () => {
      expect(
        createPlanSchema.safeParse({
          ...validPlan,
          limits: {
            ...validPlan.limits,
            members: 0,
          },
        }).success,
      ).toBe(false);
    });
  });

  describe("subscription plan updates", () => {
    it("accepts a partial feature update", () => {
      expect(
        updatePlanSchema.safeParse({
          features: { advancedReports: false },
        }).success,
      ).toBe(true);
    });

    it("rejects an empty PATCH payload", () => {
      expect(updatePlanSchema.safeParse({}).success).toBe(false);
    });

    it("rejects attempts to update the immutable plan code", () => {
      expect(updatePlanSchema.safeParse({ code: "NEW_CODE" }).success).toBe(
        false,
      );
    });

    it("rejects unknown feature flags", () => {
      expect(
        updatePlanSchema.safeParse({
          features: { unknownFeature: true },
        }).success,
      ).toBe(false);
    });
  });

  describe("plan status", () => {
    it("accepts a Boolean active status", () => {
      expect(planStatusSchema.safeParse({ isActive: false }).success).toBe(
        true,
      );
    });

    it("rejects a string instead of a Boolean", () => {
      expect(planStatusSchema.safeParse({ isActive: "false" }).success).toBe(
        false,
      );
    });
  });

  describe("subscription list query", () => {
    it("accepts valid filters and pagination", () => {
      expect(
        subscriptionListQuerySchema.safeParse({
          page: "2",
          limit: "25",
          status: "ACTIVE",
          companyId: validId,
        }).success,
      ).toBe(true);
    });

    it("rejects an unsupported subscription status", () => {
      expect(
        subscriptionListQuerySchema.safeParse({
          status: "PAUSED",
        }).success,
      ).toBe(false);
    });

    it("rejects an invalid company ID filter", () => {
      expect(
        subscriptionListQuerySchema.safeParse({
          companyId: "invalid",
        }).success,
      ).toBe(false);
    });
  });
});
