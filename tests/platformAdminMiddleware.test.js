import { beforeEach, describe, expect, it, vi } from "vitest";

const { findByIdMock } = vi.hoisted(() => ({
  findByIdMock: vi.fn(),
}));

vi.mock("../src/models/User.js", () => ({
  default: {
    findById: findByIdMock,
  },
}));

import { requirePlatformAdmin } from "../src/middleware/requirePlatformAdmin.js";

const userId = "507f1f77bcf86cd799439011";

function createRequest(session = { userId }) {
  return {
    session,
  };
}

function createResponse() {
  return {};
}

function createNext() {
  return vi.fn();
}

function mockDatabaseUser(user) {
  const query = {
    select: vi.fn(),
    lean: vi.fn(),
  };

  query.select.mockReturnValue(query);
  query.lean.mockResolvedValue(user);
  findByIdMock.mockReturnValue(query);

  return query;
}

describe("requirePlatformAdmin", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("returns 401 when the session is missing", async () => {
    const req = { session: undefined };
    const next = createNext();

    await requirePlatformAdmin(req, createResponse(), next);

    expect(next).toHaveBeenCalledOnce();
    expect(next.mock.calls[0][0]).toMatchObject({
      statusCode: 401,
      code: "AUTHENTICATION_REQUIRED",
    });
    expect(findByIdMock).not.toHaveBeenCalled();
  });

  it("returns 401 when the session has no valid user ID", async () => {
    const next = createNext();

    await requirePlatformAdmin(
      createRequest({ userId: "invalid-id" }),
      createResponse(),
      next,
    );

    expect(next.mock.calls[0][0]).toMatchObject({
      statusCode: 401,
      code: "AUTHENTICATION_REQUIRED",
    });
    expect(findByIdMock).not.toHaveBeenCalled();
  });

  it("returns 401 when the user no longer exists", async () => {
    mockDatabaseUser(null);
    const next = createNext();

    await requirePlatformAdmin(createRequest(), createResponse(), next);

    expect(next.mock.calls[0][0]).toMatchObject({
      statusCode: 401,
      code: "AUTHENTICATION_REQUIRED",
    });
  });

  it("returns 403 for a normal user", async () => {
    mockDatabaseUser({
      _id: userId,
      platformRole: "USER",
      status: "ACTIVE",
      isActive: true,
    });

    const next = createNext();

    await requirePlatformAdmin(createRequest(), createResponse(), next);

    expect(next.mock.calls[0][0]).toMatchObject({
      statusCode: 403,
      code: "PLATFORM_ADMIN_REQUIRED",
    });
  });

  it.each([
    {
      description: "a suspended account",
      user: {
        _id: userId,
        platformRole: "PLATFORM_ADMIN",
        status: "SUSPENDED",
        isActive: true,
      },
    },
    {
      description: "a disabled account",
      user: {
        _id: userId,
        platformRole: "PLATFORM_ADMIN",
        status: "DISABLED",
        isActive: true,
      },
    },
    {
      description: "an inactive account",
      user: {
        _id: userId,
        platformRole: "PLATFORM_ADMIN",
        status: "ACTIVE",
        isActive: false,
      },
    },
  ])("returns 403 for $description", async ({ user }) => {
    mockDatabaseUser(user);
    const next = createNext();

    await requirePlatformAdmin(createRequest(), createResponse(), next);

    expect(next.mock.calls[0][0]).toMatchObject({
      statusCode: 403,
      code: "ACCOUNT_DISABLED",
    });
  });

  it("allows an active platform admin and attaches verified identity", async () => {
    mockDatabaseUser({
      _id: userId,
      platformRole: "PLATFORM_ADMIN",
      status: "ACTIVE",
      isActive: true,
    });

    const req = createRequest();
    const next = createNext();

    await requirePlatformAdmin(req, createResponse(), next);

    expect(req.platformAdmin).toEqual({ userId });
    expect(next).toHaveBeenCalledWith();
  });

  it("accepts a user ID stored under session.user.userId", async () => {
    mockDatabaseUser({
      _id: userId,
      platformRole: "PLATFORM_ADMIN",
      status: "ACTIVE",
      isActive: true,
    });

    const req = createRequest({ user: { userId } });
    const next = createNext();

    await requirePlatformAdmin(req, createResponse(), next);

    expect(findByIdMock).toHaveBeenCalledWith(userId);
    expect(req.platformAdmin).toEqual({ userId });
    expect(next).toHaveBeenCalledWith();
  });

  it("passes database errors to Express error middleware", async () => {
    findByIdMock.mockImplementation(() => {
      throw new Error("Database unavailable");
    });

    const next = createNext();

    await requirePlatformAdmin(createRequest(), createResponse(), next);

    expect(next).toHaveBeenCalledWith(
      expect.objectContaining({
        message: "Database unavailable",
      }),
    );
  });
});
