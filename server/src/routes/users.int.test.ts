// Integration tests for UC-002 Manage Users and Roles (FR-004).
// Needs TEST_DATABASE_URL (see server/.env.example); skipped otherwise.
import request from "supertest";
import { beforeAll, describe, expect, it } from "vitest";
import { hasTestDatabase } from "../test/setup.js";
import { createUser, resetDatabase } from "../test/db.js";
import { createApp } from "../app.js";
import { prisma } from "../lib/prisma.js";

const app = createApp();
type Who = { user: { id: number }; cookie: string };

describe.skipIf(!hasTestDatabase)("user and role management (FR-004)", () => {
  let admin: Who, judge: Who, student: Who, spare: Who;

  const patch = (who: Who, id: number, body: object) => request(app).patch(`/api/users/${id}`).set("Cookie", who.cookie).send(body);

  beforeAll(async () => {
    await resetDatabase();
    admin = await createUser("ADMINISTRATOR");
    judge = await createUser("EVALUATOR", "judge_one");
    student = await createUser("PARTICIPANT", "student_one");
    spare = await createUser("EVALUATOR", "judge_spare");
    const ch = await prisma.challenge.create({
      data: { title: "Running", status: "UNDER_EVALUATION", createdById: admin.user.id },
    });
    await prisma.evaluationAssignment.create({ data: { evaluatorId: judge.user.id, challengeId: ch.id } });
    await prisma.registration.create({ data: { participantId: student.user.id, challengeId: ch.id } });
  });

  it("only administrators can manage users (FR-005, MSG-13)", async () => {
    for (const who of [judge, student]) {
      const res = await request(app).get("/api/users/manage").set("Cookie", who.cookie);
      expect(res.status).toBe(403);
      expect(res.body.message).toBe("You do not have permission to perform this action.");
    }
    expect((await patch(student, spare.user.id, { role: "ADMINISTRATOR" })).status).toBe(403);
  });

  it("lists every account with what it is taking part in", async () => {
    const res = await request(app).get("/api/users/manage").set("Cookie", admin.cookie);
    expect(res.status).toBe(200);
    const byName = Object.fromEntries(res.body.map((u: { name: string }) => [u.name, u]));
    expect(byName.judge_one).toMatchObject({ role: "EVALUATOR", isActive: true, activeAssignments: 1 });
    expect(byName.student_one).toMatchObject({ activeRegistrations: 1 });
    expect(byName.judge_spare).toMatchObject({ activeAssignments: 0, activeRegistrations: 0 });
  });

  it("creates an account that can log in, and refuses a duplicate email", async () => {
    const body = { name: "New Judge", email: "New.Judge@lnmiit.ac.in", role: "EVALUATOR", password: "initial-pass", staffId: "F042", studentId: "ignored" };
    const res = await request(app).post("/api/users").set("Cookie", admin.cookie).send(body);
    expect(res.status).toBe(201);
    expect(res.body).toMatchObject({ email: "new.judge@lnmiit.ac.in", role: "EVALUATOR", staffId: "F042", studentId: null });
    expect(res.body.passwordHash).toBeUndefined();

    const login = await request(app).post("/api/auth/login").send({ email: "new.judge@lnmiit.ac.in", password: "initial-pass" });
    expect(login.status).toBe(200);

    const dup = await request(app).post("/api/users").set("Cookie", admin.cookie).send(body);
    expect(dup.status).toBe(409);
    expect(dup.body.code).toBe("EMAIL_TAKEN");

    const short = await request(app).post("/api/users").set("Cookie", admin.cookie).send({ ...body, email: "x@y.in", password: "short" });
    expect(short.status).toBe(400);
  });

  it("assigns a role, which applies to the user's very next request (FR-004)", async () => {
    expect((await request(app).get("/api/reports/activity").set("Cookie", spare.cookie)).status).toBe(403);

    const res = await patch(admin, spare.user.id, { role: "MANAGEMENT" });
    expect(res.status).toBe(200);
    expect(res.body.role).toBe("MANAGEMENT");

    // Same session cookie, issued while the user was an evaluator.
    expect((await request(app).get("/api/reports/activity").set("Cookie", spare.cookie)).status).toBe(200);
    expect((await request(app).get("/api/auth/me").set("Cookie", spare.cookie)).body.role).toBe("MANAGEMENT");

    const log = await prisma.auditLog.findFirst({ where: { action: "USER_ROLE_CHANGED", entityId: spare.user.id } });
    expect(log).toMatchObject({ actorId: admin.user.id, details: { from: "EVALUATOR", to: "MANAGEMENT" } });
  });

  it("deactivating ends the user's session and login; reactivating restores it", async () => {
    expect((await patch(admin, spare.user.id, { isActive: false })).body.isActive).toBe(false);
    const me = await request(app).get("/api/auth/me").set("Cookie", spare.cookie);
    expect(me.status).toBe(401);

    await patch(admin, spare.user.id, { isActive: true });
    expect((await request(app).get("/api/auth/me").set("Cookie", spare.cookie)).status).toBe(200);
    expect(await prisma.auditLog.count({ where: { entityId: spare.user.id, action: { in: ["USER_DEACTIVATED", "USER_REACTIVATED"] } } })).toBe(2);
  });

  it("refuses to change someone taking part in a running challenge", async () => {
    const res = await patch(admin, judge.user.id, { role: "PARTICIPANT" });
    expect(res.status).toBe(409);
    expect(res.body).toMatchObject({ code: "USER_IN_USE", message: "Cannot change this user's role: they are assigned to evaluate 1 running challenge." });

    const off = await patch(admin, student.user.id, { isActive: false });
    expect(off.status).toBe(409);
    expect((await prisma.user.findUnique({ where: { id: judge.user.id } }))!.role).toBe("EVALUATOR");
  });

  it("refuses an administrator demoting or deactivating themselves", async () => {
    const res = await patch(admin, admin.user.id, { role: "MANAGEMENT" });
    expect(res.status).toBe(409);
    expect(res.body.code).toBe("SELF_CHANGE");
    expect((await patch(admin, admin.user.id, { isActive: false })).status).toBe(409);
  });

  it("returns 404 for an unknown user and 400 for an unknown role", async () => {
    expect((await patch(admin, 99999, { isActive: false })).status).toBe(404);
    expect((await patch(admin, spare.user.id, { role: "SUPERUSER" })).status).toBe(400);
    expect((await patch(admin, spare.user.id, {})).status).toBe(400);
  });
});
