import { describe, it, expect } from "vitest";
import request from "supertest";

import app from "../src/app.js";

describe("FixFlow API foundation", () => {
  it("returns a successful liveness response", async () => {
    const response = await request(app).get("/api/v1/health");

    expect(response.status).toBe(200);
    expect(response.body.success).toBe(true);
    expect(response.body.data.status).toBe("ok");
    expect(response.body.meta.requestId).toBeTruthy();
  });

  it("returns a request ID response header", async () => {
    const response = await request(app).get("/api/v1/health");

    expect(response.headers["x-request-id"]).toBeTruthy();
    expect(response.headers["x-request-id"]).toBe(response.body.meta.requestId);
  });

  it("returns a consistent 404 for unknown routes", async () => {
    const response = await request(app).get(
      "/api/v1/route-that-does-not-exist",
    );

    expect(response.status).toBe(404);
    expect(response.body.success).toBe(false);
    expect(response.body.error.code).toBe("ROUTE_NOT_FOUND");
    expect(response.body.meta.requestId).toBeTruthy();
  });

  it("returns 503 when MongoDB is disconnected", async () => {
    const response = await request(app).get("/api/v1/ready");

    expect(response.status).toBe(503);
    expect(response.body.success).toBe(false);
    expect(response.body.error.code).toBe("SERVICE_NOT_READY");
  });
});
