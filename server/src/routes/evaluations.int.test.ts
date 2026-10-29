// Integration tests for increment I4 - UC-008 Evaluate Submission (FR-039 to FR-044, CS-02, AC-01 to AC-08).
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

describe.skipIf(!hasTestDatabase)("evaluate submission (I4, UC-008)", () => {
  let admin: Who, student: Who, j1: Who, j2: Who, outsider: Who;
  let challengeId: number;
  let innovation: number, feasibility: number;
  let s1: number, s2Draft: number, s3: number;

  const score = (who: Who, id: number, scores: Record<number, number>, comments?: string) =>
    request(app).post(`/api/submissions/${id}/evaluations`).set("Cookie", who.cookie).send({ scores, comments });
  const valid = (i: number, f: number) => ({ [innovation]: i, [feasibility]: f });
  const setChallengeStatus = (status: "PUBLISHED" | "UNDER_EVALUATION" | "RESULTS_PUBLISHED") =>
    prisma.challenge.update({ where: { id: challengeId }, data: { status } });

  async function teamWithSubmission(name: string, status: "DRAFT" | "SUBMITTED", memberId: number) {
    const team = await prisma.team.create({
      data: { challengeId, name, leaderId: memberId, memberships: { create: { userId: memberId, membershipRole: "LEADER" } } },
    });
    const s = await prisma.submission.create({
      data: {
        teamId: team.id,
        challengeId,
        projectTitle: `${name} project`,
        problemStatement: "Problem",
        proposedSolution: "Solution",
        proposalLink: "https://example.org/p",
        status,
        submittedAt: status === "SUBMITTED" ? new Date() : null,
      },
    });
    return s.id;
  }

  beforeAll(async () => {
    await resetDatabase();
    admin = await createUser("ADMINISTRATOR");
    student = await createUser("PARTICIPANT", "student");
    const others = await Promise.all(["b", "c"].map((k) => createUser("PARTICIPANT", `student_${k}`)));
    j1 = await createUser("EVALUATOR", "judge_one");
    j2 = await createUser("EVALUATOR", "judge_two");
    outsider = await createUser("EVALUATOR", "judge_outsider");

    const challenge = await prisma.challenge.create({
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
        rubric: {
          create: {
            title: "Initial review",
            status: "ACTIVE",
            criteria: { create: [{ label: "Innovation", weight: 60, maxScore: 10 }, { label: "Feasibility", weight: 40, maxScore: 5 }] },
          },
        },
        assignments: { create: [{ evaluatorId: j1.user.id }, { evaluatorId: j2.user.id }] },
      },
      include: { rubric: { include: { criteria: { orderBy: { id: "asc" } } } } },
    });
    challengeId = challenge.id;
    [innovation, feasibility] = challenge.rubric!.criteria.map((c) => c.id);
    s1 = await teamWithSubmission("Alpha", "SUBMITTED", student.user.id);
    s2Draft = await teamWithSubmission("Beta", "DRAFT", others[0].user.id);
    s3 = await teamWithSubmission("Gamma", "SUBMITTED", others[1].user.id);
  });

  it("only lets evaluators score (AC-01, FR-005)", async () => {
    expect((await score(student, s1, valid(8, 4))).status).toBe(403);
  });

  it("does not open scoring until the administrator starts evaluation", async () => {
    const res = await score(j1, s1, valid(8, 4));
    expect(res.status).toBe(409);
    expect(res.body.message).toBe("Scoring opens when the administrator starts evaluation for this challenge.");
    await setChallengeStatus("UNDER_EVALUATION");
  });

  it("lists submitted proposals of assigned challenges only (FR-039, UI-05)", async () => {
    const res = await request(app).get("/api/evaluator/submissions").set("Cookie", j1.cookie);
    expect(res.body).toHaveLength(1);
    expect(res.body[0].challenge).toMatchObject({ id: challengeId, evaluationOpen: true });
    expect(res.body[0].submissions.map((s: { id: number }) => s.id)).toEqual([s1, s3]); // no draft
    expect(res.body[0].submissions[0].myEvaluation).toBeNull();

    expect((await request(app).get("/api/evaluator/submissions").set("Cookie", outsider.cookie)).body).toEqual([]);
  });

  it("rejects unassigned evaluators (UC-008 alt. 1, BR-008, MSG-06)", async () => {
    const res = await score(outsider, s1, valid(8, 4));
    expect(res.status).toBe(403);
    expect(res.body).toMatchObject({ code: "NOT_ASSIGNED", message: "You are not assigned to evaluate this challenge." });
    expect((await request(app).get(`/api/submissions/${s1}/evaluation`).set("Cookie", outsider.cookie)).status).toBe(404);
  });

  it("refuses drafts (AC-03)", async () => {
    expect((await score(j1, s2Draft, valid(8, 4))).body.code).toBe("NOT_AVAILABLE");
  });

  it("requires every criterion (UC-008 alt. 3, AC-06)", async () => {
    const res = await score(j1, s1, { [innovation]: 8 });
    expect(res.status).toBe(422);
    expect(res.body).toMatchObject({ code: "SCORE_MISSING", message: "Enter a score for Feasibility." });
  });

  it("checks each score against its criterion's range (AC-05, MSG-08)", async () => {
    const res = await score(j1, s1, valid(7.5, 7));
    expect(res.status).toBe(422);
    expect(res.body.code).toBe("SCORE_OUT_OF_RANGE");
    expect(res.body.details).toEqual(["Enter a score for Innovation between 0 and 10.", "Enter a score for Feasibility between 0 and 5."]);
    expect((await score(j1, s1, { ...valid(8, 4), 999999: 3 })).status).toBe(400);
  });

  it("records a valid evaluation and moves the submission to Under Evaluation (FR-040 to FR-042, AC-07, AC-08)", async () => {
    const res = await score(j1, s1, valid(8, 4), "Strong idea; clarify costs.");
    expect(res.status).toBe(200);
    // 100 x (60 x 8/10 + 40 x 4/5) / 100 = 80
    expect(res.body).toMatchObject({ submissionStatus: "UNDER_EVALUATION", total: 80, message: "Evaluation saved for Alpha project." });

    const stored = await prisma.evaluation.findFirstOrThrow({ where: { submissionId: s1 }, include: { scores: true } });
    expect(stored).toMatchObject({ evaluatorId: j1.user.id, status: "SAVED", comments: "Strong idea; clarify costs." });
    expect(stored.scores).toHaveLength(2);
  });

  it("updates instead of duplicating when the evaluator saves again (FR-043)", async () => {
    const res = await score(j1, s1, valid(10, 5), "Revised after second read.");
    expect(res.body.total).toBe(100);
    expect(await prisma.evaluation.count({ where: { submissionId: s1 } })).toBe(1);

    const form = await request(app).get(`/api/submissions/${s1}/evaluation`).set("Cookie", j1.cookie);
    expect(form.body.myEvaluation).toMatchObject({ scores: { [innovation]: 10, [feasibility]: 5 }, total: 100 });
    expect(form.body.canEvaluate).toBe(true);
  });

  it("marks the submission Evaluated once every assigned evaluator has saved (FR-044)", async () => {
    expect((await score(j2, s1, valid(6, 3))).body.submissionStatus).toBe("EVALUATED");
  });

  it("reaches Evaluated even when both evaluators save at the same moment", async () => {
    await Promise.all([score(j1, s3, valid(5, 5)), score(j2, s3, valid(9, 1))]);
    expect((await prisma.submission.findUniqueOrThrow({ where: { id: s3 } })).status).toBe("EVALUATED");
  });

  it("shows administrators every evaluation and the progress per submission (FR-041, FR-044)", async () => {
    const res = await request(app).get(`/api/submissions/${s1}/evaluations`).set("Cookie", admin.cookie);
    expect(res.body.assigned).toBe(2);
    expect(res.body.evaluations.map((e: { evaluator: { name: string }; total: number }) => [e.evaluator.name, e.total])).toEqual([
      ["judge_one", 100],
      ["judge_two", 60],
    ]);
    expect((await request(app).get(`/api/submissions/${s1}/evaluations`).set("Cookie", j1.cookie)).status).toBe(403);

    const list = await request(app).get(`/api/challenges/${challengeId}/submissions`).set("Cookie", admin.cookie);
    const alpha = list.body.find((r: { teamName: string }) => r.teamName === "Alpha");
    expect(alpha.submission).toMatchObject({ evaluationsSaved: 2, evaluatorsAssigned: 2, status: "EVALUATED" });
  });

  it("shows anonymous feedback to the team only after results are published (FR-042)", async () => {
    const before = await request(app).get(`/api/challenges/${challengeId}/submission`).set("Cookie", student.cookie);
    expect(before.body.feedback).toBeNull();

    await setChallengeStatus("RESULTS_PUBLISHED");
    const after = await request(app).get(`/api/challenges/${challengeId}/submission`).set("Cookie", student.cookie);
    expect(after.body.feedback).toEqual([
      expect.objectContaining({ evaluator: "Evaluator 1", comments: "Revised after second read.", total: 100 }),
      expect.objectContaining({ evaluator: "Evaluator 2", total: 60 }),
    ]);
    expect(JSON.stringify(after.body.feedback)).not.toContain("judge_one");
  });

  it("locks evaluations once results are published (FR-043)", async () => {
    const res = await score(j1, s1, valid(1, 1));
    expect(res.status).toBe(409);
    expect(res.body.message).toBe("Results are published, so evaluations can no longer be changed.");
    expect(await prisma.auditLog.count({ where: { action: "EVALUATION_SAVED" } })).toBe(5);
  });
});
