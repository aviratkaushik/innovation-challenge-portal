// Integration tests for increment I7b - reports and the administrative dashboard (FR-055 to FR-059).
// Needs TEST_DATABASE_URL (see server/.env.example); skipped otherwise.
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

describe.skipIf(!hasTestDatabase)("reports and dashboard (I7b)", () => {
  let admin: Who, management: Who, j1: Who, j2: Who, student: Who;
  let challengeId: number, draftId: number, finishedId: number;
  let criterion: number;
  const subs: Record<"alpha" | "beta", number> = {} as never;

  const get = (who: Who, url: string) => request(app).get(url).set("Cookie", who.cookie);
  const score = (who: Who, sub: number, value: number) =>
    request(app).post(`/api/submissions/${sub}/evaluations`).set("Cookie", who.cookie).send({ scores: { [criterion]: value } });

  beforeAll(async () => {
    await resetDatabase();
    admin = await createUser("ADMINISTRATOR");
    management = await createUser("MANAGEMENT");
    j1 = await createUser("EVALUATOR", "judge_one");
    j2 = await createUser("EVALUATOR", "judge_two");
    const [a1, a2, b1, c1, loner, quitter] = await Promise.all(
      ["a1", "a2", "b1", "c1", "loner", "quitter"].map((n) => createUser("PARTICIPANT", `student_${n}`)),
    );
    student = a1;

    const ch = await prisma.challenge.create({
      data: {
        title: "Campus Ideas",
        category: "Sustainability",
        startDate: inDays(-10),
        registrationDeadline: inDays(-5),
        submissionDeadline: inDays(-1),
        minTeamSize: 2,
        maxTeamSize: 3,
        status: "UNDER_EVALUATION",
        createdById: admin.user.id,
        rubric: { create: { title: "Review", status: "ACTIVE", criteria: { create: { label: "Overall", weight: 1, maxScore: 10 } } } },
        assignments: { create: [{ evaluatorId: j1.user.id }, { evaluatorId: j2.user.id }] },
        registrations: {
          create: [
            ...[a1, a2, b1, c1, loner].map((s) => ({ participantId: s.user.id })),
            { participantId: quitter.user.id, status: "CANCELLED" as const },
          ],
        },
      },
      include: { rubric: { include: { criteria: true } } },
    });
    challengeId = ch.id;
    criterion = ch.rubric!.criteria[0].id;

    // Alpha (2 members) and Beta (1 member, below the minimum) submitted; Gamma has a draft.
    const team = async (name: string, members: Who[], status?: "SUBMITTED" | "DRAFT", submittedAt?: Date) => {
      const t = await prisma.team.create({
        data: {
          challengeId,
          name,
          leaderId: members[0].user.id,
          memberships: { create: members.map((m, i) => ({ userId: m.user.id, membershipRole: i === 0 ? ("LEADER" as const) : ("MEMBER" as const) })) },
        },
      });
      if (!status) return null;
      const s = await prisma.submission.create({
        data: { teamId: t.id, challengeId, projectTitle: `${name} project`, proposalLink: "https://example.org/p", status, submittedAt },
      });
      return s.id;
    };
    subs.alpha = (await team("Alpha", [a1, a2], "SUBMITTED", inDays(-3)))!;
    subs.beta = (await team("=Beta", [b1], "SUBMITTED", inDays(-2)))!; // name looks like a spreadsheet formula
    await team("Gamma", [c1], "DRAFT");

    draftId = (await prisma.challenge.create({ data: { title: "Secret draft", status: "DRAFT", createdById: admin.user.id } })).id;
    finishedId = (
      await prisma.challenge.create({
        data: { title: "Last year", category: "Safety", status: "COMPLETED", createdById: admin.user.id },
      })
    ).id;
  });

  it("is limited to administrators and management (FR-005, MSG-13)", async () => {
    for (const url of ["/api/reports/dashboard", "/api/reports/activity", `/api/reports/challenges/${challengeId}`]) {
      const res = await get(student, url);
      expect(res.status).toBe(403);
      expect(res.body.message).toBe("You do not have permission to perform this action.");
      expect((await get(j1, url)).status).toBe(403);
    }
    expect((await request(app).get("/api/reports/activity")).status).toBe(401);
    expect((await get(management, "/api/reports/dashboard")).status).toBe(403); // the dashboard is the administrator's
    expect((await get(management, `/api/reports/challenges/${challengeId}`)).status).toBe(200);
    expect((await get(admin, "/api/reports/challenges/999999")).status).toBe(404);
  });

  it("reports participation: registrations, teams and the team-size rule (FR-055)", async () => {
    const { body } = await get(admin, `/api/reports/challenges/${challengeId}`);
    expect(body.participation).toMatchObject({
      registrations: { active: 5, cancelled: 1 },
      participantsInTeams: 4,
      participantsWithoutTeam: 1,
      teams: { total: 3, withinSizeRule: 1 },
      teamSizes: [
        { size: 1, teams: 2 },
        { size: 2, teams: 1 },
      ],
    });
    expect(body.participation.teamRows[0]).toMatchObject({ name: "Alpha", leader: "student_a1", members: ["student_a1", "student_a2"], sizeOk: true });
    expect(body.participation.participants.find((p: { name: string }) => p.name === "student_loner").team).toBeNull();
  });

  it("reports submissions by status (FR-056)", async () => {
    const { body } = await get(admin, `/api/reports/challenges/${challengeId}`);
    expect(body.submissions).toMatchObject({
      teams: 3,
      notStarted: 0,
      byStatus: { DRAFT: 1, SUBMITTED: 2, UNDER_EVALUATION: 0, EVALUATED: 0 },
      submitted: 2,
      submissionRate: 66.7,
      shortlisted: null,
    });
    expect(body.submissions.rows[0]).toMatchObject({ teamName: "Alpha", status: "SUBMITTED", links: { proposal: true, presentation: false } });
  });

  it("reports evaluation progress and scores per judge, proposal and criterion (FR-057)", async () => {
    await score(j1, subs.alpha, 9);
    await score(j2, subs.alpha, 7);
    await score(j1, subs.beta, 6);
    const { body } = await get(management, `/api/reports/challenges/${challengeId}`);
    expect(body.evaluation).toMatchObject({
      round: 1,
      rounds: [1],
      evaluatorsAssigned: 2,
      submissions: 2,
      required: 4,
      saved: 3,
      pending: 1,
      completion: 75,
      scores: { count: 3, average: 73.33, min: 60, max: 90 },
    });
    expect(body.evaluation.byEvaluator).toEqual([
      { name: "judge_one", saved: 2, pending: 0, average: 75, min: 60, max: 90 },
      { name: "judge_two", saved: 1, pending: 1, average: 70, min: 70, max: 70 },
    ]);
    expect(body.evaluation.bySubmission[0]).toMatchObject({ teamName: "Alpha", saved: 2, required: 2, average: 80, min: 70, max: 90 });
    expect(body.evaluation.byCriterion).toEqual([{ label: "Overall", weight: 1, maxScore: 10, average: 7.33, averagePercent: 73.3 }]);
  });

  it("exports each section as CSV, neutralising formula-like text", async () => {
    const res = await get(admin, `/api/reports/challenges/${challengeId}/submissions.csv`);
    expect(res.status).toBe(200);
    expect(res.headers["content-type"]).toMatch(/text\/csv/);
    expect(res.headers["content-disposition"]).toBe(`attachment; filename="challenge-${challengeId}-submissions.csv"`);
    const lines = res.text.replace(/^﻿/, "").trim().split("\r\n");
    expect(lines[0]).toBe("Team,Project title,Status,Round reached,Submitted at,Proposal link,Presentation link,Source code link");
    expect(lines).toHaveLength(4);
    expect(lines[2].startsWith("'=Beta,'=Beta project,UNDER_EVALUATION,1,")).toBe(true);

    const ev = await get(admin, `/api/reports/challenges/${challengeId}/evaluation.csv`);
    expect(ev.text).toContain("1,Alpha,Alpha project,2,2,80,70,90");
    expect((await get(admin, `/api/reports/challenges/${challengeId}/secrets.csv`)).status).toBe(400);
    expect((await get(student, `/api/reports/challenges/${challengeId}/participation.csv`)).status).toBe(403);
  });

  it("gives management the innovation activity across challenges, without drafts (FR-058)", async () => {
    const { body } = await get(management, "/api/reports/activity");
    expect(body.totals).toMatchObject({
      challenges: 2,
      drafts: 1,
      running: 1,
      finished: 1,
      cancelled: 0,
      participants: 5,
      registrations: 5,
      teams: 3,
      submitted: 2,
      submissionRate: 66.7,
      evaluationsSaved: 3,
    });
    expect(body.challenges.map((c: { title: string }) => c.title)).not.toContain("Secret draft");
    expect(body.byCategory.map((c: { category: string }) => c.category)).toEqual(["Sustainability", "Safety"]);
    expect(body.monthly).toHaveLength(6);
    expect(body.monthly.at(-1).submissions).toBeGreaterThanOrEqual(0);
  });

  it("names winners only from published results (FR-049, NFR-006)", async () => {
    const board = await prisma.leaderboard.create({
      data: { challengeId, round: 1, status: "RANKED", provisional: true, entries: { create: [{ submissionId: subs.alpha, rank: 1, aggregateScore: 80 }] } },
    });
    let row = (await get(management, "/api/reports/activity")).body.challenges.find((c: { id: number }) => c.id === challengeId);
    expect(row.winners).toEqual([]);

    await prisma.leaderboard.update({ where: { id: board.id }, data: { status: "PUBLISHED" } });
    row = (await get(management, "/api/reports/activity")).body.challenges.find((c: { id: number }) => c.id === challengeId);
    expect(row.winners).toEqual([{ team: "Alpha", project: "Alpha project", score: 80 }]);
    await prisma.leaderboard.delete({ where: { id: board.id } });

    const csv = await get(management, "/api/reports/activity.csv");
    expect(csv.status).toBe(200);
    expect(csv.text).toContain("Campus Ideas,Sustainability,UNDER_EVALUATION,5,3,2,66.7,1,,,");
  });

  it("shows the administrator what needs attention, upcoming deadlines and recent activity (FR-059)", async () => {
    const open = await prisma.challenge.create({
      data: { title: "Open call", status: "PUBLISHED", registrationDeadline: inDays(3), submissionDeadline: inDays(20), createdById: admin.user.id },
    });
    const { body } = await get(admin, "/api/reports/dashboard");
    expect(body.counts).toMatchObject({ DRAFT: 1, PUBLISHED: 1, UNDER_EVALUATION: 1, COMPLETED: 1 });

    const byTitle = (t: string) => body.attention.find((a: { title: string }) => a.title === t);
    expect(byTitle("Campus Ideas")).toMatchObject({ level: "info", message: "1 evaluation still pending." });
    expect(byTitle("Secret draft").message).toBe("Draft: complete the details and publish.");
    expect(byTitle("Open call").message).toBe("Before evaluation: no active rubric and no evaluators assigned.");
    expect(body.attention[0].level).toBe("action"); // actions come first
    expect(body.attention.find((a: { challengeId: number }) => a.challengeId === finishedId)).toBeUndefined();

    expect(body.deadlines).toEqual([expect.objectContaining({ challengeId: open.id, kind: "registration" })]);
    expect(body.active.find((r: { id: number }) => r.id === challengeId)).toMatchObject({ registrations: 5, teams: 3, submitted: 2, evaluation: { round: 1, saved: 3, required: 4 } });
    expect(body.active.find((r: { id: number }) => r.id === draftId)).toBeUndefined();

    // Evaluations saved through the API above were audited (NFR-020) and appear, newest first, with their challenge.
    expect(body.recentActivity[0]).toMatchObject({ who: "judge_one", what: "saved an evaluation", challenge: { id: challengeId, title: "Campus Ideas" } });
    expect(body.recentActivity).toHaveLength(3);

    await score(j2, subs.beta, 8);
    const done = await get(admin, "/api/reports/dashboard");
    expect(done.body.attention.find((a: { title: string }) => a.title === "Campus Ideas").message).toBe("All evaluations saved: generate the leaderboard.");
  });
});
