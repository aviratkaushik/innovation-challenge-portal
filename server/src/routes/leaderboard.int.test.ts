// Integration tests for increment I5 - UC-010 Generate Leaderboard (CS-03) and UC-011 Publish Results
// (FR-045 to FR-049, BR-009). Needs TEST_DATABASE_URL (see server/.env.example); skipped otherwise.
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

describe.skipIf(!hasTestDatabase)("leaderboard and results (I5, UC-010, UC-011)", () => {
  let admin: Who, j1: Who, j2: Who, alphaStudent: Who, outsiderStudent: Who;
  let challengeId: number;
  let criterion: number;
  const subs: Record<"alpha" | "beta" | "gamma" | "delta", number> = {} as never;

  const generate = (who: Who = admin) => request(app).post(`/api/challenges/${challengeId}/leaderboard`).set("Cookie", who.cookie);
  const view = (who: Who) => request(app).get(`/api/challenges/${challengeId}/leaderboard`).set("Cookie", who.cookie);
  const publish = () => request(app).post(`/api/challenges/${challengeId}/results`).set("Cookie", admin.cookie);
  const score = (who: Who, sub: number, value: number) =>
    request(app).post(`/api/submissions/${sub}/evaluations`).set("Cookie", who.cookie).send({ scores: { [criterion]: value } });
  const ranks = (body: { entries: { teamName: string; rank: number; aggregateScore: number }[] }) =>
    body.entries.map((e) => [e.teamName, e.rank, e.aggregateScore]);

  beforeAll(async () => {
    await resetDatabase();
    admin = await createUser("ADMINISTRATOR");
    j1 = await createUser("EVALUATOR", "judge_one");
    j2 = await createUser("EVALUATOR", "judge_two");
    outsiderStudent = await createUser("PARTICIPANT", "outsider");
    const students = await Promise.all(["alpha", "beta", "gamma", "delta"].map((n) => createUser("PARTICIPANT", `student_${n}`)));
    alphaStudent = students[0];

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
        status: "PUBLISHED",
        createdById: admin.user.id,
        // One criterion out of 10 keeps the arithmetic easy: weighted total = score x 10.
        rubric: { create: { title: "Review", status: "ACTIVE", criteria: { create: { label: "Overall", weight: 1, maxScore: 10 } } } },
        assignments: { create: [{ evaluatorId: j1.user.id }, { evaluatorId: j2.user.id }] },
      },
      include: { rubric: { include: { criteria: true } } },
    });
    challengeId = ch.id;
    criterion = ch.rubric!.criteria[0].id;

    // Submission times decide ties: alpha earliest ... delta latest; gamma and delta share a timestamp.
    const times = { alpha: inDays(-4), beta: inDays(-3), gamma: inDays(-2), delta: inDays(-2) };
    for (const [i, name] of (["alpha", "beta", "gamma", "delta"] as const).entries()) {
      const team = await prisma.team.create({
        data: { challengeId, name, leaderId: students[i].user.id, memberships: { create: { userId: students[i].user.id, membershipRole: "LEADER" } } },
      });
      const s = await prisma.submission.create({
        data: {
          teamId: team.id,
          challengeId,
          projectTitle: `${name} project`,
          problemStatement: "P",
          proposedSolution: "S",
          proposalLink: "https://example.org",
          status: "SUBMITTED",
          submittedAt: times[name],
        },
      });
      subs[name] = s.id;
    }
  });

  it("is generated only by administrators while the challenge is under evaluation", async () => {
    expect((await generate(j1)).status).toBe(403);
    const early = await generate();
    expect(early.status).toBe(409);
    expect(early.body.code).toBe("AGGREGATION_NOT_ALLOWED");
    await prisma.challenge.update({ where: { id: challengeId }, data: { status: "UNDER_EVALUATION" } });
  });

  it("needs at least one valid evaluation (UC-010 alt. 2, MSG-11)", async () => {
    const res = await generate();
    expect(res.status).toBe(422);
    expect(res.body.message).toBe("No valid evaluations found. A ranked leaderboard cannot be generated.");
  });

  it("is provisional while evaluations are pending, and cannot be published (UC-010 alt. 1, MSG-10)", async () => {
    await score(j1, subs.alpha, 9);
    const res = await generate();
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ status: "RANKED", provisional: true, requiredEvaluations: 8, pendingEvaluations: 7, canPublish: false });
    expect(ranks(res.body)).toEqual([["alpha", 1, 90]]);

    const pub = await publish();
    expect(pub.status).toBe(409);
    expect(pub.body).toMatchObject({ code: "PROVISIONAL", message: "Provisional: 7 required evaluations are pending. Publish Results is disabled." });
  });

  it("keeps rankings hidden from participants and judges until results are published (FR-047)", async () => {
    expect((await view(alphaStudent)).status).toBe(404);
    expect((await view(j1)).status).toBe(404);
    expect((await view(admin)).status).toBe(200);
  });

  it("averages evaluations and applies the tie rule (FR-045, FR-046, BR-009)", async () => {
    // alpha: 9, 7 -> 80 | beta: 8, 8 -> 80 | gamma: 6, 7 -> 65 | delta: 7, 6 -> 65
    await score(j2, subs.alpha, 7);
    await Promise.all([score(j1, subs.beta, 8), score(j2, subs.beta, 8)]);
    await Promise.all([score(j1, subs.gamma, 6), score(j2, subs.gamma, 7)]);
    await Promise.all([score(j1, subs.delta, 7), score(j2, subs.delta, 6)]);

    const res = await generate();
    expect(res.body).toMatchObject({ provisional: false, pendingEvaluations: 0, canPublish: true });
    // Equal 80s: alpha submitted earlier, so ranks first. Gamma and delta tie on score and time: shared rank 3.
    expect(ranks(res.body)).toEqual([
      ["alpha", 1, 80],
      ["beta", 2, 80],
      ["gamma", 3, 65],
      ["delta", 3, 65],
    ]);
    expect(res.body.entries.every((e: { tied: boolean }) => e.tied)).toBe(true);
    expect(res.body.entries[0].evaluationsSaved).toBe(2);
  });

  it("refuses to publish rankings that no longer match the evaluations", async () => {
    await score(j1, subs.delta, 10); // delta: 10, 6 -> 80
    const view1 = await view(admin);
    expect(view1.body).toMatchObject({ stale: true, canPublish: false });
    expect((await publish()).body.code).toBe("LEADERBOARD_STALE");

    const regenerated = await generate();
    expect(ranks(regenerated.body)).toEqual([
      ["alpha", 1, 80],
      ["beta", 2, 80],
      ["delta", 3, 80],
      ["gamma", 4, 65],
    ]);
  });

  it("publishes results and shows them to everyone, marking the participant's own team (FR-014, FR-048)", async () => {
    const res = await publish();
    expect(res.status).toBe(200);
    expect(res.body.status).toBe("PUBLISHED");
    expect((await prisma.challenge.findUniqueOrThrow({ where: { id: challengeId } })).status).toBe("RESULTS_PUBLISHED");

    const mine = await view(alphaStudent);
    expect(mine.status).toBe(200);
    expect(mine.body.entries.filter((e: { isMine: boolean }) => e.isMine).map((e: { teamName: string }) => e.teamName)).toEqual(["alpha"]);
    expect(mine.body).not.toHaveProperty("pendingEvaluations"); // staff-only details
    expect((await view(outsiderStudent)).body.entries.some((e: { isMine: boolean }) => e.isMine)).toBe(false);
  });

  it("cannot be regenerated or published again (MSG-12)", async () => {
    const res = await generate();
    expect(res.status).toBe(409);
    expect(res.body.message).toBe("Results are published. The leaderboard can no longer be regenerated.");
    expect((await publish()).body.code).toBe("ALREADY_PUBLISHED");
    expect((await score(j1, subs.alpha, 1)).status).toBe(409); // evaluations are locked too
  });

  it("archives the results when the challenge is completed, keeping them visible (FR-049)", async () => {
    const res = await request(app).post(`/api/challenges/${challengeId}/complete`).set("Cookie", admin.cookie);
    expect(res.body.status).toBe("COMPLETED");
    const archived = await view(outsiderStudent);
    expect(archived.body.status).toBe("ARCHIVED");
    expect(archived.body.entries).toHaveLength(4);
    expect(await prisma.auditLog.count({ where: { action: { in: ["LEADERBOARD_GENERATED", "RESULTS_PUBLISHED"] } } })).toBe(4);
  });
});
