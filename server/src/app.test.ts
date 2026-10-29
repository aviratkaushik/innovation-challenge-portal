// API tests that need no database: health check and the RBAC filter (FR-005, NFR-004, NFR-005).
import request from "supertest";
import { describe, expect, it } from "vitest";
import { createApp } from "./app.js";
import { SESSION_COOKIE, signSession } from "./middleware/auth.js";

const app = createApp();
const cookieFor = (role: "PARTICIPANT" | "EVALUATOR" | "ADMINISTRATOR") =>
  `${SESSION_COOKIE}=${signSession({ id: 1, role })}`;

describe("API", () => {
  it("reports health", async () => {
    const res = await request(app).get("/api/health");
    expect(res.status).toBe(200);
  });

  it("rejects protected routes without a session (401)", async () => {
    const res = await request(app).get("/api/challenges");
    expect(res.status).toBe(401);
    expect(res.body.code).toBe("UNAUTHENTICATED");
  });

  it("rejects a tampered session token (401)", async () => {
    const res = await request(app).get("/api/challenges").set("Cookie", `${SESSION_COOKIE}=not-a-real-token`);
    expect(res.status).toBe(401);
  });

  it("forbids a participant from evaluating (403, MSG-13)", async () => {
    const res = await request(app).post("/api/submissions/1/evaluations").set("Cookie", cookieFor("PARTICIPANT"));
    expect(res.status).toBe(403);
    expect(res.body.message).toBe("You do not have permission to perform this action.");
  });

  it("forbids an evaluator from generating the leaderboard (403)", async () => {
    const res = await request(app).post("/api/challenges/1/leaderboard").set("Cookie", cookieFor("EVALUATOR"));
    expect(res.status).toBe(403);
  });

  it("validates login input before touching the database (400)", async () => {
    const res = await request(app).post("/api/auth/login").send({ email: "not-an-email" });
    expect(res.status).toBe(400);
    expect(res.body.code).toBe("VALIDATION_ERROR");
  });
});
