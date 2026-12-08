import request from "supertest";
import { describe, expect, it } from "vitest";
import { app } from "../../app.js";

describe("application routes", () => {
  it("GET / reports that the server is working", async () => {
    const response = await request(app).get("/");

    expect(response.status).toBe(200);
    expect(response.text).toBe("Server is working");
  });

  it("GET /failure reports a failed login", async () => {
    const response = await request(app).get("/failure");

    expect(response.status).toBe(200);
    expect(response.text).toBe("Failed to Login");
  });

  it("GET /api-docs/ serves the Swagger UI HTML", async () => {
    const response = await request(app).get("/api-docs/");

    expect(response.status).toBe(200);
    expect(response.type).toMatch(/html/);
    expect(response.text).toContain("Swagger UI");
  });

  it("GET /api-docs redirects to the trailing-slash documentation path", async () => {
    const response = await request(app).get("/api-docs");

    expect(response.status).toBe(301);
    expect(response.headers.location).toBe("/api-docs/");
  });
});

describe("request error handling", () => {
  it("returns the Express HTML 404 page for an unknown path", async () => {
    const response = await request(app).get("/not-a-real-route");

    expect(response.status).toBe(404);
    expect(response.type).toMatch(/html/);
    expect(response.text).toContain("Cannot GET /not-a-real-route");
  });

  it("rejects malformed JSON with HTTP 400", async () => {
    const response = await request(app)
      .post("/api/v1/auth/signup")
      .set("Content-Type", "application/json")
      .send('{"name":');

    expect(response.status).toBe(400);
    expect(response.body.success).toBe(false);
    expect(typeof response.body.error).toBe("string");
  });
});

describe("external email boundary", () => {
  it("resolves Brevo sendTransacEmail through the test mock", async () => {
    const brevo = await import("@getbrevo/brevo");
    const api = new brevo.TransactionalEmailsApi();

    api.setApiKey(brevo.TransactionalEmailsApiApiKeys.apiKey, "test-brevo-key");
    const result = await api.sendTransacEmail({});

    expect(result).toEqual({ messageId: "test-message" });
  });
});
