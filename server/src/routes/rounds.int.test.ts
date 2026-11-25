// Integration tests for increment I6 - CR-001 shortlisting and multi-round evaluation
// (FR-060 to FR-065, BR-011, BR-012). Needs TEST_DATABASE_URL (see server/.env.example); skipped otherwise.
import request from "supertest";
import { beforeAll, describe, expect, it } from "vitest";
import { hasTestDatabase } from "../test/setup.js";
import { createUser, resetDatabase } from "../test/db.js";
import { createApp } from "../app.js";
import { prisma } from "../lib/prisma.js";

const app = createApp();
const day = 24 * 60 * 60 * 1000;
const inDays = (n: number) => new Date(Date.now() + n * day);

type Who = { user: { id: number }; cookie: string };
const TEAMS = ["alpha", "beta", "gamma", "delta", "epsilon"] as const;
type TeamName = (typeof TEAMS)[number];

describe.skipIf(!hasTestDatabase)("shortlisting and rounds (I6, CR-001)", () => {
  let admin: Who, j1: Who, j2: Who;
  const student = {} as Record<TeamName, Who>;
  const sub = {} as Record<TeamName, number>;
  let challengeId: number;
  let criterion: number;

  const post = (who: Who, path: string, body?: object) => request(app).post(`/api/challenges/${challengeId}${path}`).set("Cookie", who.cookie).send(body);
  const score = (who: Who, team: TeamName, value: number) =>
    request(app).post(`/api/submissions/${sub[team]}/evaluations`).set("Cookie", who.cookie).send({ scores: { [criterion]: value } });
  const scoreAll = async (values: Partial<Record<TeamName, [number, number]>>) => {
    for (const [team, [a, b]] of Object.entries(values) as [TeamName, [number, number]][]) {
      expect((await score(j1, team, a)).status).toBe(200);
      expect((await score(j2, team, b)).status).toBe(200);
    }
  };
  const board = (round?: number) =>
    request(app).get(`/api/challenges/${challengeId}/leaderboard${round ? `?round=${round}` : ""}`).set("Cookie", admin.cookie);
  const workspace = (team: TeamName) => request(app).get(`/api/challenges/${challengeId}/submission`).set("Cookie", student[team].cookie);
  const names = (body: { entries: { teamName: string }[] }) => body.entries.map((e) => e.teamName);

  beforeAll(async () => {
    await resetDatabase();
    admin = await createUser("ADMINISTRATOR");
    j1 = await createUser("EVALUATOR", "judge_one");
    j2 = await createUser("EVALUATOR", "judge_two");
    for (const t of TEAMS) student[t] = await createUser("PARTICIPANT", `student_${t}`);

    const ch = await prisma.challenge.create({
      data: {
        title: "Campus Ideas",
        description: "Solve a campus problem.",
        category: "Sustainability",
        startDate: inDays(-10),
        registrationDeadline: inDays(-5),
        submissionDeadline: inDays(-1),
        endDate: inDays(30),
        minTeamSize: 1,
        maxTeamSize: 3,
        status: "UNDER_EVALUATION",
        createdById: admin.user.id,
        rubric: { create: { title: "Review", status: "ACTIVE", criteria: { create: { label: "Overall", weight: 1, maxScore: 10 } } } },
        assignments: { create: [{ evaluatorId: j1.user.id }, { evaluatorId: j2.user.id }] },
      },
      include: { rubric: { include: { criteria: true } } },
    });
    challengeId = ch.id;
    criterion = ch.rubric!.criteria[0].id;

    const base = Date.now();
    for (const [i, t] of TEAMS.entries()) {
      const team = await prisma.team.create({
        data: { challengeId, name: t, leaderId: student[t].user.id, memberships: { create: { userId: student[t].user.id, membershipRole: "LEADER" } } },
      });
      const s = await prisma.submission.create({
        data: {
          teamId: team.id,
          challengeId,
          projectTitle: `${t} project`,
          problemStatement: "P",
          proposedSolution: "S",
          proposalLink: "https://example.org",
          status: "SUBMITTED",
          // alpha earliest; gamma and delta submitted at the same moment, so equal scores make them a true tie
          submittedAt: new Date(base - (5 - (t === "delta" ? 2 : i) * 0.1) * day),
        },
      });
      sub[t] = s.id;
    }
  });

  it("starts in round 1 with every submitted proposal (FR-060)", async () => {
    const list = await request(app).get("/api/evaluator/submissions").set("Cookie", j1.cookie);
    expect(list.body[0].challenge.currentRound).toBe(1);
    expect(list.body[0].submissions).toHaveLength(5);
  });

  it("refuses to shortlist from an incomplete or missing ranking (BR-012)", async () => {
    expect((await post(admin, "/shortlist", { count: 2 })).body.code).toBe("NOT_RANKED");
    await score(j1, "alpha", 9);
    await post(admin, "/leaderboard");
    expect((await post(admin, "/shortlist", { count: 2 })).body.code).toBe("PROVISIONAL");
  });

  it("only administrators can shortlist", async () => {
    expect((await post(j1, "/shortlist", { count: 2 })).status).toBe(403);
  });

  it("shortlists the top N into round 2, including ties at the cut-off (FR-061, FR-062)", async () => {
    // Round 1 aggregates: alpha 85, beta 75, gamma 70, delta 70, epsilon 40. gamma and delta tie for 3rd.
    await scoreAll({ alpha: [9, 8], beta: [8, 7], gamma: [7, 7], delta: [8, 6], epsilon: [4, 4] });
    const r1 = await post(admin, "/leaderboard");
    expect(r1.body).toMatchObject({ round: 1, canShortlist: true, provisional: false });

    expect((await post(admin, "/shortlist", { count: 5 })).status).toBe(400); // must leave someone out

    const res = await post(admin, "/shortlist", { count: 3 });
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ shortlistedCount: 4, fromRound: 1 });
    expect(res.body.leaderboard).toMatchObject({ round: 2, currentRound: 2, status: "NOT_GENERATED" });

    const round1 = await board(1);
    expect(round1.body.status).toBe("SHORTLISTED");
    expect(round1.body.entries.filter((e: { advanced: boolean }) => e.advanced).map((e: { teamName: string }) => e.teamName)).toEqual([
      "alpha",
      "beta",
      "gamma",
      "delta",
    ]);
    expect(await prisma.submission.findUniqueOrThrow({ where: { id: sub.gamma } })).toMatchObject({ round: 2, status: "SUBMITTED" });
    expect(await prisma.submission.findUniqueOrThrow({ where: { id: sub.epsilon } })).toMatchObject({ round: 1, status: "EVALUATED" });
  });

  it("tells each team whether it was shortlisted (FR-064)", async () => {
    expect((await workspace("beta")).body.shortlist).toEqual({ currentRound: 2, reachedRound: 2, shortlisted: true });
    expect((await workspace("epsilon")).body.shortlist).toEqual({ currentRound: 2, reachedRound: 1, shortlisted: false });
    // ...and as a notification (I7), while judges are told that round 2 scoring is open.
    const titleFor = async (team: TeamName) =>
      (await prisma.notification.findFirstOrThrow({ where: { userId: student[team].user.id, type: "SHORTLIST_RESULT" } })).title;
    expect(await titleFor("beta")).toBe("beta is shortlisted for round 2");
    expect(await titleFor("epsilon")).toBe("epsilon was not shortlisted");
    expect(await prisma.notification.count({ where: { userId: j1.user.id, type: "EVALUATION_OPEN" } })).toBe(1);
  });

  it("lets judges score only shortlisted proposals in round 2 (FR-063, BR-011)", async () => {
    const list = await request(app).get("/api/evaluator/submissions").set("Cookie", j1.cookie);
    expect(list.body[0].challenge.currentRound).toBe(2);
    expect(list.body[0].submissions.map((s: { teamName: string }) => s.teamName)).toEqual(["alpha", "beta", "gamma", "delta"]);
    expect(list.body[0].submissions.every((s: { myEvaluation: unknown }) => s.myEvaluation === null)).toBe(true); // round 1 scores do not carry over

    const out = await score(j1, "epsilon", 10);
    expect(out.status).toBe(409);
    expect(out.body.message).toBe("This proposal was not shortlisted for round 2.");

    const form = await request(app).get(`/api/submissions/${sub.alpha}/evaluation`).set("Cookie", j1.cookie);
    expect(form.body).toMatchObject({ round: 2, canEvaluate: true, myEvaluation: null });
  });

  it("keeps round 1 evaluations untouched and ranks round 2 on its own scores", async () => {
    // Round 2 reverses the order: delta 95, gamma 90, beta 60, alpha 50.
    await scoreAll({ delta: [10, 9], gamma: [9, 9], beta: [6, 6], alpha: [5, 5] });
    expect(await prisma.evaluation.count({ where: { submissionId: sub.alpha } })).toBe(4); // 2 per round
    const r2 = await post(admin, "/leaderboard");
    expect(names(r2.body)).toEqual(["delta", "gamma", "beta", "alpha"]);
    expect((await board(1)).body.entries[0].teamName).toBe("alpha"); // round 1 ranking preserved
  });

  it("publishes the final round as the results (FR-065)", async () => {
    const pub = await post(admin, "/results");
    expect(pub.status).toBe(200);
    expect(pub.body).toMatchObject({ round: 2, status: "PUBLISHED" });

    const seen = await request(app).get(`/api/challenges/${challengeId}/leaderboard`).set("Cookie", student.delta.cookie);
    expect(seen.body.round).toBe(2);
    expect(names(seen.body)).toEqual(["delta", "gamma", "beta", "alpha"]);
    expect(seen.body.entries.find((e: { isMine: boolean }) => e.isMine).rank).toBe(1);
  });

  it("shows teams their feedback grouped by round (FR-042 changed)", async () => {
    const fb = (await workspace("alpha")).body.feedback;
    expect(fb.map((f: { round: number; evaluator: string }) => [f.round, f.evaluator])).toEqual([
      [1, "Evaluator 1"],
      [1, "Evaluator 2"],
      [2, "Evaluator 1"],
      [2, "Evaluator 2"],
    ]);
    expect((await workspace("epsilon")).body.feedback.every((f: { round: number }) => f.round === 1)).toBe(true);
  });

  it("records the shortlist in the audit log (NFR-007)", async () => {
    const log = await prisma.auditLog.findFirstOrThrow({ where: { action: "SHORTLISTED" } });
    expect(log.details).toMatchObject({ fromRound: 1, requested: 3 });
  });
});
