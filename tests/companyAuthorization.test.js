import { afterEach, describe, expect, it, vi } from "vitest";
import express from "express";
import request from "supertest";

vi.mock("../src/models/Membership.js", () => ({
  default: {
    findOne: vi.fn(),
  },
}));

import Membership from "../src/models/Membership.js";
import { requireCompanyMembership } from "../src/middleware/requireCompanyMembership.js";
import { requireCompanyRole } from "../src/middleware/requireCompanyRole.js";
import { requireCompanyPermission } from "../src/middleware/requireCompanyPermission.js";

const USER_ID = "507f1f77bcf86cd799439011";
const COMPANY_ID = "507f191e810c19729de860ea";

// function mockMembership(result) {
//   Membership.findOne.mockReturnValue({
//     populate: vi.fn().mockReturnValue({
//       lean: vi.fn().mockResolvedValue(result),
//     }),
//   });
// }

function mockMembership(result) {
  Membership.findOne.mockReturnValue({
    populate: vi.fn().mockImplementation(() => Promise.resolve(result)),
  });
}

function createApp({
  userId = USER_ID,
  companyId = COMPANY_ID,
  role = null,
  permission = null,
} = {}) {
  const app = express();

  // Simulate a session for isolated middleware tests.
  app.use((req, res, next) => {
    req.session = {};

    if (userId) {
      req.session.userId = userId;
    }

    if (companyId) {
      req.session.activeCompanyId = companyId;
    }

    next();
  });

  app.get(
    "/protected",
    requireCompanyMembership,
    ...(role ? [requireCompanyRole(role)] : []),
    ...(permission ? [requireCompanyPermission(permission)] : []),
    (req, res) => {
      res.status(200).json({
        companyId: req.companyId,
        role: req.membership.role,
      });
    },
  );

  // Test-only error handler. Production uses your existing errorHandler.
  app.use((error, req, res, next) => {
    res.status(error.statusCode || 500).json({
      success: false,
      error: {
        code: error.code || "INTERNAL_SERVER_ERROR",
        message: error.message,
      },
    });
  });

  return app;
}

// function activeMembership(role = "OWNER") {
//   return {
//     _id: "507f191e810c19729de860eb",
//     user: { toString: () => USER_ID },
//     company: {
//       _id: { toString: () => COMPANY_ID },
//       name: "Example Company",
//       slug: "example-company",
//       status: "ACTIVE",
//     },
//     role,
//     status: "ACTIVE",
//   };
// }

function activeMembership(role = "OWNER") {
  return {
    _id: "507f191e810c19729de860eb",
    user: { toString: () => USER_ID },
    company: {
      _id: { toString: () => COMPANY_ID },
      name: "Example Company",
      slug: "example-company",
      status: "ACTIVE",
      platformStatus: "ACTIVE",
    },
    role,
    status: "ACTIVE",
  };
}

afterEach(() => {
  vi.clearAllMocks();
});

describe("Company membership authorization", () => {
  it("allows an active member to access their workspace", async () => {
    mockMembership(activeMembership("OWNER"));

    const response = await request(createApp()).get("/protected");

    expect(response.status).toBe(200);
    expect(response.body.companyId).toBe(COMPANY_ID);
    expect(response.body.role).toBe("OWNER");

    expect(Membership.findOne).toHaveBeenCalledWith({
      user: USER_ID,
      company: COMPANY_ID,
      status: "ACTIVE",
    });
  });

  it("rejects an unauthenticated request", async () => {
    const response = await request(createApp({ userId: null })).get(
      "/protected",
    );

    expect(response.status).toBe(401);
    expect(response.body.error.code).toBe("UNAUTHENTICATED");
    expect(Membership.findOne).not.toHaveBeenCalled();
  });

  it("rejects a request without a selected workspace", async () => {
    const response = await request(createApp({ companyId: null })).get(
      "/protected",
    );

    expect(response.status).toBe(400);
    expect(response.body.error.code).toBe("WORKSPACE_NOT_SELECTED");
  });

  it("rejects a user without an active membership", async () => {
    mockMembership(null);

    const response = await request(createApp()).get("/protected");

    expect(response.status).toBe(403);
    expect(response.body.error.code).toBe("WORKSPACE_ACCESS_DENIED");
  });

  it("rejects access to a suspended company", async () => {
    mockMembership({
      ...activeMembership("OWNER"),
      company: null,
    });

    const response = await request(createApp()).get("/protected");

    expect(response.status).toBe(403);
    expect(response.body.error.code).toBe("WORKSPACE_ACCESS_DENIED");
  });

  it("rejects a technician from an owner-only action", async () => {
    mockMembership(activeMembership("TECHNICIAN"));

    const response = await request(createApp({ role: "OWNER" })).get(
      "/protected",
    );

    expect(response.status).toBe(403);
    expect(response.body.error.code).toBe("INSUFFICIENT_COMPANY_PERMISSIONS");
  });

  it("allows a manager to use a permitted role-protected route", async () => {
    mockMembership(activeMembership("MANAGER"));

    const response = await request(createApp({ role: "MANAGER" })).get(
      "/protected",
    );

    expect(response.status).toBe(200);
    expect(response.body.role).toBe("MANAGER");
  });

  it("rejects a technician without the billing permission", async () => {
    mockMembership(activeMembership("TECHNICIAN"));

    const response = await request(
      createApp({ permission: "billing:manage" }),
    ).get("/protected");

    expect(response.status).toBe(403);
    expect(response.body.error.code).toBe("INSUFFICIENT_COMPANY_PERMISSIONS");
  });

  it("allows an owner with the billing permission", async () => {
    mockMembership(activeMembership("OWNER"));

    const response = await request(
      createApp({ permission: "billing:manage" }),
    ).get("/protected");

    expect(response.status).toBe(200);
  });
});
