// Integration tests for increment I2 - registration and teams (UC-005, UC-006; FR-021 to FR-030).
// Needs TEST_DATABASE_URL (see server/.env.example); skipped otherwise.
import request from "supertest";
import { beforeAll, describe, expect, it } from "vitest";
import { hasTestDatabase } from "../test/setup.js";
import { createUser, resetDatabase } from "../test/db.js";
import { createApp } from "../app.js";
import { prisma } from "../lib/prisma.js";
import { checkEligibility } from "../services/participationService.js";

const app = createApp();
const day = 24 * 60 * 60 * 1000;
const inDays = (n: number) => new Date(Date.now() + n * day);

async function createChallenge(adminId: number, overrides: Record<string, unknown> = {}) {
  return prisma.challenge.create({
    data: {
      title: "Campus Ideas",
      description: "Solve a campus problem.",
      category: "Sustainability",
      startDate: inDays(-1),
      registrationDeadline: inDays(7),
      submissionDeadline: inDays(14),
      endDate: inDays(30),
      minTeamSize: 2,
      maxTeamSize: 3,
      status: "PUBLISHED",
      createdById: adminId,
      ...overrides,
    },
  });
}

describe.skipIf(!hasTestDatabase)("registration and teams (I2)", () => {
  let admin: { user: { id: number }; cookie: string };
  const p: Record<"a" | "b" | "c" | "d" | "e", { user: { id: number }; cookie: string }> = {} as never;
  let challengeId: number;
  let teamId: number;
  let inviteCode: string;

  const register = (who: keyof typeof p, id = challengeId) =>
    request(app).post(`/api/challenges/${id}/registrations`).set("Cookie", p[who].cookie);
  const me = (who: keyof typeof p) => request(app).get(`/api/challenges/${challengeId}/me`).set("Cookie", p[who].cookie);
  const join = (who: keyof typeof p, code = inviteCode) =>
    request(app).post(`/api/challenges/${challengeId}/teams/join`).set("Cookie", p[who].cookie).send({ inviteCode: code });

  beforeAll(async () => {
    await resetDatabase();
    admin = await createUser("ADMINISTRATOR");
    for (const k of ["a", "b", "c", "d", "e"] as const) p[k] = await createUser("PARTICIPANT", `student_${k}`);
    challengeId = (await createChallenge(admin.user.id)).id;
  });

  describe("registration (FR-021 to FR-025)", () => {
    it("requires registration before forming a team", async () => {
      const res = await request(app).post(`/api/challenges/${challengeId}/teams`).set("Cookie", p.a.cookie).send({ name: "Alpha" });
      expect(res.status).toBe(403);
      expect(res.body.code).toBe("NOT_REGISTERED");
    });

    it("registers and confirms (FR-021, FR-024)", async () => {
      const res = await register("a");
      expect(res.status).toBe(201);
      expect(res.body.registration.status).toBe("ACTIVE");
      expect(res.body.team).toBeNull();
    });

    it("prevents duplicate registration (FR-023, BR-004)", async () => {
      const res = await register("a");
      expect(res.status).toBe(409);
      expect(res.body.code).toBe("ALREADY_REGISTERED");
    });

    it("refuses drafts and closed registration (BR-002, BR-003)", async () => {
      const draft = await createChallenge(admin.user.id, { status: "DRAFT" });
      expect((await register("a", draft.id)).status).toBe(404);
      const closed = await createChallenge(admin.user.id, { registrationDeadline: inDays(-1) });
      const res = await register("a", closed.id);
      expect(res.status).toBe(409);
      expect(res.body.code).toBe("REGISTRATION_CLOSED");
    });

    it("only lets participants register", async () => {
      const res = await request(app).post(`/api/challenges/${challengeId}/registrations`).set("Cookie", admin.cookie);
      expect(res.status).toBe(403);
    });
  });

  describe("teams (FR-026 to FR-030)", () => {
    beforeAll(async () => {
      for (const k of ["b", "c", "d"] as const) await register(k);
    });

    it("creates a team with the creator as leader (FR-026)", async () => {
      const res = await request(app).post(`/api/challenges/${challengeId}/teams`).set("Cookie", p.a.cookie).send({ name: "Alpha" });
      expect(res.status).toBe(201);
      expect(res.body.team).toMatchObject({ name: "Alpha", isLeader: true, size: { memberCount: 1, complete: false, needed: 1 } });
      teamId = res.body.team.id;
      inviteCode = res.body.team.inviteCode;
      expect(inviteCode).toMatch(/^[0-9A-F]{8}$/);
    });

    it("rejects duplicate team names in the same challenge", async () => {
      const res = await request(app).post(`/api/challenges/${challengeId}/teams`).set("Cookie", p.b.cookie).send({ name: "Alpha" });
      expect(res.status).toBe(409);
      expect(res.body.code).toBe("TEAM_NAME_TAKEN");
    });

    it("joins with an invite code, case-insensitively (FR-027)", async () => {
      const res = await join("b", inviteCode.toLowerCase());
      expect(res.status).toBe(200);
      expect(res.body.team.size).toMatchObject({ memberCount: 2, complete: true });
      expect(res.body.team.isLeader).toBe(false);
    });

    it("keeps each participant in one team per challenge", async () => {
      const res = await request(app).post(`/api/challenges/${challengeId}/teams`).set("Cookie", p.a.cookie).send({ name: "Beta" });
      expect(res.body.code).toBe("ALREADY_IN_TEAM");
    });

    it("rejects bad codes and unregistered participants", async () => {
      expect((await join("c", "ZZZZZZZZ")).body.code).toBe("INVALID_INVITE");
      expect((await join("e")).body.code).toBe("NOT_REGISTERED");
    });

    it("enforces the maximum team size even when two people join at once (FR-028, BR-005)", async () => {
      const [r1, r2] = await Promise.all([join("c"), join("d")]);
      const statuses = [r1.status, r2.status].sort();
      expect(statuses).toEqual([200, 409]);
      expect([r1.body.code, r2.body.code]).toContain("TEAM_FULL");
      const members = await prisma.teamMembership.count({ where: { teamId, status: "ACTIVE" } });
      expect(members).toBe(3);
    });

    it("lets only the leader remove members (FR-029)", async () => {
      const third = (await me("c")).body.team ? p.c : p.d;
      const byMember = await request(app).delete(`/api/teams/${teamId}/members/${third.user.id}`).set("Cookie", p.b.cookie);
      expect(byMember.status).toBe(403);
      const byLeader = await request(app).delete(`/api/teams/${teamId}/members/${third.user.id}`).set("Cookie", p.a.cookie);
      expect(byLeader.body.team.size.memberCount).toBe(2);
    });

    it("hands leadership to the earliest member when the leader leaves", async () => {
      const res = await request(app).post(`/api/teams/${teamId}/leave`).set("Cookie", p.a.cookie);
      expect(res.body.team).toBeNull();
      const b = await me("b");
      expect(b.body.team.isLeader).toBe(true);
      expect(b.body.team.size).toMatchObject({ memberCount: 1, needed: 1 });
    });

    it("lets the leader transfer leadership", async () => {
      await join("a");
      const res = await request(app).put(`/api/teams/${teamId}/leader`).set("Cookie", p.b.cookie).send({ userId: p.a.user.id });
      expect(res.body.team.isLeader).toBe(false);
      expect((await me("a")).body.team.isLeader).toBe(true);
    });

    it("reports eligibility for proposal submission (IChallengeQuery.checkEligibility)", async () => {
      expect(await checkEligibility(p.a.user.id, challengeId)).toEqual({
        registered: true,
        teamMember: true,
        teamSizeValid: true,
        teamId,
      });
      expect(await checkEligibility(p.e.user.id, challengeId)).toMatchObject({ registered: false, teamMember: false });
    });

    it("freezes membership once the team has submitted", async () => {
      const submission = await prisma.submission.create({ data: { teamId, challengeId, projectTitle: "X", status: "SUBMITTED" } });
      const res = await request(app).post(`/api/teams/${teamId}/leave`).set("Cookie", p.b.cookie);
      expect(res.status).toBe(409);
      expect(res.body.code).toBe("TEAM_LOCKED");
      await prisma.submission.delete({ where: { id: submission.id } });
    });

    it("cancelling registration also leaves the team; re-registering works (FR-025)", async () => {
      const res = await request(app).delete(`/api/challenges/${challengeId}/registrations/me`).set("Cookie", p.b.cookie);
      expect(res.body).toMatchObject({ registration: null, team: null });
      expect((await me("a")).body.team.size.memberCount).toBe(1);
      expect((await register("b")).status).toBe(201);
    });

    it("shows registrations and teams to the administrator", async () => {
      const res = await request(app).get(`/api/challenges/${challengeId}/participants`).set("Cookie", admin.cookie);
      expect(res.body.registrations).toHaveLength(4);
      expect(res.body.teams).toEqual([expect.objectContaining({ name: "Alpha", members: [expect.objectContaining({ id: p.a.user.id })] })]);
      expect((await request(app).get(`/api/challenges/${challengeId}/participants`).set("Cookie", p.a.cookie)).status).toBe(403);
    });

    it("lists a participant's own challenges", async () => {
      const res = await request(app).get("/api/challenges?mine=true").set("Cookie", p.a.cookie);
      expect(res.body.map((c: { id: number }) => c.id)).toEqual([challengeId]);
    });
  });
});
