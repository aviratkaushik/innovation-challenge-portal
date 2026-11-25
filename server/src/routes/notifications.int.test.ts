// Integration tests for increment I7 - notifications (FR-050 to FR-054, UC-008 alt. 2, CR-001 FR-064).
// Needs TEST_DATABASE_URL (see server/.env.example); skipped otherwise.
import request from "supertest";
import type { NotificationType } from "@prisma/client";
import { beforeAll, describe, expect, it } from "vitest";
import { hasTestDatabase } from "../test/setup.js";
import { createUser, resetDatabase } from "../test/db.js";
import { createApp } from "../app.js";
import { prisma } from "../lib/prisma.js";
import { sendDeadlineReminders } from "../services/notificationService.js";

const app = createApp();
const HOUR = 60 * 60 * 1000;
const inHours = (h: number) => new Date(Date.now() + h * HOUR);

type Who = { user: { id: number }; cookie: string };

describe.skipIf(!hasTestDatabase)("notifications (I7)", () => {
  let admin: Who, judge: Who, a: Who, b: Who, c: Who, outsider: Who;
  let challengeId: number;

  const as = (w: Who) => ({
    get: (u: string) => request(app).get(u).set("Cookie", w.cookie),
    post: (u: string, body?: object) => request(app).post(u).set("Cookie", w.cookie).send(body),
    put: (u: string, body: object) => request(app).put(u).set("Cookie", w.cookie).send(body),
    patch: (u: string, body: object) => request(app).patch(u).set("Cookie", w.cookie).send(body),
  });
  const notes = (w: Who, type: NotificationType) => prisma.notification.findMany({ where: { userId: w.user.id, type }, orderBy: { id: "asc" } });

  beforeAll(async () => {
    await resetDatabase();
    admin = await createUser("ADMINISTRATOR", "admin");
    judge = await createUser("EVALUATOR", "judge");
    [a, b, c, outsider] = await Promise.all(["a", "b", "c", "outsider"].map((k) => createUser("PARTICIPANT", `student_${k}`)));

    const created = await as(admin).post("/api/challenges", {
      title: "Campus Ideas",
      description: "Solve a campus problem.",
      category: "Sustainability",
      startDate: inHours(0).toISOString(),
      registrationDeadline: inHours(5 * 24).toISOString(),
      submissionDeadline: inHours(10 * 24).toISOString(),
      endDate: inHours(30 * 24).toISOString(),
      minTeamSize: 2,
      maxTeamSize: 4,
    });
    challengeId = created.body.id;
    await as(admin).put(`/api/challenges/${challengeId}/rubric`, { title: "Review", criteria: [{ label: "Overall", weight: 1, maxScore: 10 }] });
    await as(admin).put(`/api/challenges/${challengeId}/evaluators`, { evaluatorIds: [judge.user.id] });
  });

  it("says nothing while a challenge is still a draft", async () => {
    await as(admin).patch(`/api/challenges/${challengeId}`, { description: "Draft wording changed." });
    expect(await prisma.notification.count()).toBe(0);
  });

  it("announces a published challenge to every participant, not to staff", async () => {
    await as(admin).post(`/api/challenges/${challengeId}/publish`);
    for (const p of [a, b, c, outsider]) expect(await notes(p, "CHALLENGE_ANNOUNCED")).toHaveLength(1);
    expect(await prisma.notification.count({ where: { userId: { in: [admin.user.id, judge.user.id] } } })).toBe(0);
    expect((await notes(a, "CHALLENGE_ANNOUNCED"))[0]).toMatchObject({ title: "New challenge: Campus Ideas", link: `/challenges/${challengeId}` });
  });

  it("confirms registration (FR-050)", async () => {
    await as(a).post(`/api/challenges/${challengeId}/registrations`);
    await as(b).post(`/api/challenges/${challengeId}/registrations`);
    const [n] = await notes(a, "REGISTRATION_CONFIRMED");
    expect(n.title).toBe("Registered for Campus Ideas");
    expect(n.body).toMatch(/team of 2–4/);
  });

  it("tells registrants and evaluators what changed on a live challenge (FR-052)", async () => {
    await as(admin).patch(`/api/challenges/${challengeId}`, { submissionDeadline: inHours(12 * 24).toISOString() });
    const [n] = await notes(a, "CHALLENGE_UPDATED");
    expect(n.body).toMatch(/^Changed: Submission deadline\. The submission deadline is now .+\.$/);
    expect(await notes(judge, "CHALLENGE_UPDATED")).toHaveLength(1);
    expect(await notes(c, "CHALLENGE_UPDATED")).toHaveLength(0); // not registered
  });

  it("tells the whole team when their proposal is submitted", async () => {
    const team = await as(a).post(`/api/challenges/${challengeId}/teams`, { name: "Alpha" });
    await as(b).post(`/api/challenges/${challengeId}/teams/join`, { inviteCode: team.body.team.inviteCode });
    const sid = (await as(a).post(`/api/challenges/${challengeId}/submission`)).body.submission.id;
    await as(a).put(`/api/submissions/${sid}`, {
      projectTitle: "Smart Hostel Energy Monitor",
      problemStatement: "P",
      proposedSolution: "S",
      proposalLink: "https://example.org/p",
    });
    expect((await as(b).post(`/api/submissions/${sid}/submit`)).status).toBe(200);
    for (const p of [a, b]) expect((await notes(p, "SUBMISSION_CONFIRMED"))[0].body).toMatch(/^“Smart Hostel Energy Monitor” was submitted on/);
  });

  it("tells evaluators when scoring opens", async () => {
    await as(admin).post(`/api/challenges/${challengeId}/close-registration`);
    await as(admin).post(`/api/challenges/${challengeId}/start-evaluation`);
    expect((await notes(judge, "EVALUATION_OPEN"))[0].title).toBe("Scoring is open for Campus Ideas");
  });

  it("tells every team member their result when results are published (FR-053)", async () => {
    const sid = (await prisma.submission.findFirstOrThrow({ where: { challengeId } })).id;
    const form = await as(judge).get(`/api/submissions/${sid}/evaluation`);
    await as(judge).post(`/api/submissions/${sid}/evaluations`, { scores: { [form.body.rubric.criteria[0].id]: 9 } });
    await as(admin).post(`/api/challenges/${challengeId}/leaderboard`);
    expect((await as(admin).post(`/api/challenges/${challengeId}/results`)).status).toBe(200);
    for (const p of [a, b]) {
      expect((await notes(p, "RESULTS_PUBLISHED"))[0].body).toBe(
        "Alpha ranked #1 of 1 with 90.00 / 100. Evaluator feedback is in your Submission Workspace.",
      );
    }
    expect(await notes(c, "RESULTS_PUBLISHED")).toHaveLength(0);
  });

  it("tells registrants when a challenge is cancelled, with the reason (FR-054)", async () => {
    const other = await prisma.challenge.create({
      data: {
        title: "Fintech for Students",
        status: "PUBLISHED",
        createdById: admin.user.id,
        registrationDeadline: inHours(200),
        submissionDeadline: inHours(400),
        registrations: { create: { participantId: c.user.id } },
      },
    });
    await as(admin).post(`/api/challenges/${other.id}/cancel`, { reason: "The sponsor withdrew." });
    const [n] = await notes(c, "CHALLENGE_CANCELLED");
    expect(n).toMatchObject({ title: "Fintech for Students has been cancelled", body: "Reason: The sponsor withdrew." });
    expect(await notes(a, "CHALLENGE_CANCELLED")).toHaveLength(0);
  });

  it("sends each deadline reminder once (FR-051)", async () => {
    // Registration closes in 24 h, submission in 40 h: a is in a team with a draft, c is registered without a team.
    const soon = await prisma.challenge.create({
      data: {
        title: "AI for Campus",
        status: "PUBLISHED",
        createdById: admin.user.id,
        minTeamSize: 1,
        maxTeamSize: 3,
        registrationDeadline: inHours(24),
        submissionDeadline: inHours(40),
        registrations: { create: [{ participantId: a.user.id }, { participantId: c.user.id }] },
      },
    });
    await prisma.team.create({
      data: {
        challengeId: soon.id,
        name: "Bytes",
        leaderId: a.user.id,
        memberships: { create: { userId: a.user.id, membershipRole: "LEADER" } },
        submission: { create: { challengeId: soon.id, projectTitle: "Draft idea" } },
      },
    });

    const first = await sendDeadlineReminders();
    const titles = async (w: Who) => (await notes(w, "DEADLINE_REMINDER")).map((n) => n.title);
    expect(await titles(b)).toEqual(["Registration for AI for Campus closes soon"]); // not registered
    expect(await titles(outsider)).toEqual(["Registration for AI for Campus closes soon"]);
    expect(await titles(c)).toEqual(["You are not in a team for AI for Campus yet"]);
    expect(await titles(a)).toEqual(["Submit your proposal for AI for Campus"]);
    expect(first).toBe(4);

    expect(await sendDeadlineReminders()).toBe(0); // deduplicated: a second run sends nothing
  });

  it("alerts the challenge's administrator once when an evaluator finds no rubric (UC-008 alt. 2)", async () => {
    const noRubric = await prisma.challenge.create({
      data: {
        title: "Rubric Missing Challenge",
        status: "UNDER_EVALUATION",
        createdById: admin.user.id,
        assignments: { create: { evaluatorId: judge.user.id } },
      },
    });
    const team = await prisma.team.create({
      data: { challengeId: noRubric.id, name: "Delta", leaderId: c.user.id, memberships: { create: { userId: c.user.id, membershipRole: "LEADER" } } },
    });
    const sub = await prisma.submission.create({
      data: { teamId: team.id, challengeId: noRubric.id, projectTitle: "Delta project", status: "SUBMITTED", submittedAt: new Date() },
    });
    for (let i = 0; i < 2; i++) {
      const res = await as(judge).post(`/api/submissions/${sub.id}/evaluations`, { scores: { 1: 5 } });
      expect(res.body.code).toBe("RUBRIC_UNAVAILABLE");
    }
    const alerts = await notes(admin, "RUBRIC_UNAVAILABLE");
    expect(alerts).toHaveLength(1); // two attempts, one alert
    expect(alerts[0].title).toBe("Evaluation blocked: Rubric Missing Challenge has no rubric");
  });

  describe("reading notifications", () => {
    it("lists only the signed-in user's notifications, newest first, with an unread count", async () => {
      const res = await as(a).get("/api/notifications");
      expect(res.status).toBe(200);
      const mine = await prisma.notification.count({ where: { userId: a.user.id } });
      expect(res.body.items).toHaveLength(mine);
      expect(res.body.unreadCount).toBe(mine);
      expect(res.body.items[0].type).toBe("DEADLINE_REMINDER"); // the most recent
      expect((await request(app).get("/api/notifications")).status).toBe(401);
    });

    it("marks one as read, refuses other users' notifications, and marks all as read", async () => {
      const [first] = (await as(a).get("/api/notifications")).body.items;
      const one = await as(a).post(`/api/notifications/${first.id}/read`);
      expect(one.body.unreadCount).toBe(one.body.items.length - 1);
      expect((await as(b).post(`/api/notifications/${first.id}/read`)).status).toBe(404);
      expect((await as(a).post("/api/notifications/read-all")).body.unreadCount).toBe(0);
    });
  });
});
