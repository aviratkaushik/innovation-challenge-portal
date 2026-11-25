// Lab Assignment 8 - Software Testing and Test Case Design (T087, Sections 64 to 70).
// Every test is named after its test case ID (TC-01 to TC-25) so the run output maps directly onto the
// test case and execution tables. TC-14's notification step and TC-25 became executable with increment I7.
//
// Techniques: EP = Equivalence Partitioning, BVA = Boundary Value Analysis, INT = Integration, SYS = System.
// Integration and system tests need TEST_DATABASE_URL (see server/.env.example); the domain-level parts of
// the EP/BVA cases run without a database.
//
// Run:  cd server && npx vitest run src/routes/assignment8.int.test.ts --reporter=verbose
import request from "supertest";
import { beforeAll, describe, expect, it } from "vitest";
import { hasTestDatabase } from "../test/setup.js";
import { createUser, resetDatabase } from "../test/db.js";
import { createApp } from "../app.js";
import { prisma } from "../lib/prisma.js";
import { isSubmissionOpen } from "../domain/challenge.js";
import { invalidLinks, validateRequiredFields } from "../domain/submission.js";
import { isScoreInRange, rankEntries } from "../domain/scoring.js";
import { teamSizeStatus } from "../domain/team.js";

const app = createApp();
const minute = 60 * 1000;
const day = 24 * 60 * minute;
const inDays = (n: number) => new Date(Date.now() + n * day);

type Who = { user: { id: number }; cookie: string };

const completeProposal = {
  projectTitle: "Smart Hostel Energy Monitor",
  problemStatement: "Hostel rooms have no visibility of their electricity use.",
  proposedSolution: "Sensor nodes report room-wise consumption to a dashboard.",
  proposalLink: "https://drive.example/proposal",
  presentationLink: "https://drive.example/slides",
  sourceCodeLink: "https://github.com/team-alpha/shem",
};

const emptyFields = { projectTitle: null, problemStatement: null, proposedSolution: null, proposalLink: null, presentationLink: null, sourceCodeLink: null };

// ------------------------------------------------------------------------------------------------
// Domain-level checks for the EP and BVA cases (no database needed)
// ------------------------------------------------------------------------------------------------
describe("A8 domain rules used by the EP and BVA test cases", () => {
  it("TC-02 [EP] required-field classes: all filled / one empty / whitespace only (FR-036, MSG-01)", () => {
    expect(validateRequiredFields({ ...emptyFields, ...completeProposal })).toEqual([]);
    expect(validateRequiredFields({ ...emptyFields, ...completeProposal, problemStatement: null })).toEqual(["Problem statement"]);
    expect(validateRequiredFields({ ...emptyFields, ...completeProposal, projectTitle: "   " })).toEqual(["Project title"]);
  });

  it("TC-03 [EP] link classes: https / http / no scheme / empty optional (FR-032, MSG-02)", () => {
    const base = { ...emptyFields, ...completeProposal };
    expect(invalidLinks(base)).toEqual([]);
    expect(invalidLinks({ ...base, proposalLink: "http://drive.example/p" })).toEqual(["proposalLink"]);
    expect(invalidLinks({ ...base, presentationLink: "drive.example/slides" })).toEqual(["presentationLink"]);
    expect(invalidLinks({ ...base, sourceCodeLink: null })).toEqual([]);
  });

  it("TC-04 [BVA] team size 1 / 2 / 4 / 5 against the rule 2 to 4 (BR-005)", () => {
    const rule = { minTeamSize: 2, maxTeamSize: 4 };
    expect([1, 2, 4, 5].map((n) => teamSizeStatus(n, rule).complete)).toEqual([false, true, true, false]);
    expect(teamSizeStatus(4, rule).full).toBe(true);
    expect(teamSizeStatus(3, rule).full).toBe(false);
  });

  it("TC-05 [BVA] submission deadline: 1 ms before / exactly at / 1 ms after (BR-007, FR-037)", () => {
    const deadline = new Date("2026-11-15T23:59:00+05:30");
    const ch = { status: "PUBLISHED" as const, registrationDeadline: inDays(-30), submissionDeadline: deadline };
    expect(isSubmissionOpen(ch, new Date(deadline.getTime() - 1))).toBe(true);
    expect(isSubmissionOpen(ch, deadline)).toBe(true);
    expect(isSubmissionOpen(ch, new Date(deadline.getTime() + 1))).toBe(false);
  });

  it("TC-11 [BVA] score range 0 to 10: -1 / 0 / 10 / 11 (AC-05, MSG-08)", () => {
    expect([-1, 0, 10, 11].map((s) => isScoreInRange(s, 10))).toEqual([false, true, true, false]);
  });

  it("TC-12 [EP] score classes: whole number in range / decimal (FR-040, AC-05)", () => {
    expect(isScoreInRange(7, 10)).toBe(true);
    expect(isScoreInRange(7.5, 10)).toBe(false);
  });

  it("TC-21 [BVA] tie rule: equal score earlier time / scores 0.25 apart / equal score and time (BR-009)", () => {
    const t = (h: number) => new Date(Date.UTC(2026, 10, 14, h));
    const ranked = rankEntries([
      { submissionId: 1, aggregateScore: 78.25, submittedAt: t(12) },
      { submissionId: 2, aggregateScore: 78.25, submittedAt: t(10) },
      { submissionId: 3, aggregateScore: 78.5, submittedAt: t(15) },
      { submissionId: 4, aggregateScore: 70, submittedAt: t(9) },
      { submissionId: 5, aggregateScore: 70, submittedAt: t(9) },
    ]);
    expect(ranked.map((e) => [e.submissionId, e.rank])).toEqual([
      [3, 1],
      [2, 2],
      [1, 3],
      [4, 4],
      [5, 4],
    ]);
  });
});

// ------------------------------------------------------------------------------------------------
// UC-007 Submit Proposal
// ------------------------------------------------------------------------------------------------
describe.skipIf(!hasTestDatabase)("A8 UC-007 Submit Proposal", () => {
  let admin: Who, judge: Who, outsider: Who;
  let p: Who[]; // p[0..6] registered participants, outsider is not registered
  let challengeId: number;
  let alpha: number; // Team Alpha submission (2 members: lower boundary)
  let beta: number; // Team Beta submission (1 member: below minimum)
  let gamma: number; // Team Gamma submission (4 members: upper boundary)
  let gammaTeam: { id: number; inviteCode: string };

  const create = (who: Who) => request(app).post(`/api/challenges/${challengeId}/submission`).set("Cookie", who.cookie);
  const save = (who: Who, id: number, body: object) => request(app).put(`/api/submissions/${id}`).set("Cookie", who.cookie).send(body);
  const submit = (who: Who, id: number) => request(app).post(`/api/submissions/${id}/submit`).set("Cookie", who.cookie);
  const setDeadline = (d: Date) => prisma.challenge.update({ where: { id: challengeId }, data: { submissionDeadline: d } });

  async function team(name: string, members: Who[]) {
    return prisma.team.create({
      data: {
        challengeId,
        name,
        leaderId: members[0].user.id,
        memberships: { create: members.map((m, i) => ({ userId: m.user.id, membershipRole: i === 0 ? "LEADER" : "MEMBER" })) },
      },
    });
  }

  beforeAll(async () => {
    await resetDatabase();
    admin = await createUser("ADMINISTRATOR", "admin");
    judge = await createUser("EVALUATOR", "judge");
    outsider = await createUser("PARTICIPANT", "unregistered_student");
    p = await Promise.all([0, 1, 2, 3, 4, 5, 6, 7].map((i) => createUser("PARTICIPANT", `student_${i}`)));
    const ch = await prisma.challenge.create({
      data: {
        title: "Campus Ideas",
        description: "Solve a campus problem.",
        category: "Sustainability",
        startDate: inDays(-10),
        registrationDeadline: inDays(-2),
        submissionDeadline: inDays(14),
        endDate: inDays(30),
        minTeamSize: 2,
        maxTeamSize: 4,
        status: "PUBLISHED",
        createdById: admin.user.id,
        registrations: { create: p.map((x) => ({ participantId: x.user.id })) },
        assignments: { create: { evaluatorId: judge.user.id } },
        rubric: { create: { title: "Initial review", status: "ACTIVE", criteria: { create: { label: "Overall", weight: 1, maxScore: 10 } } } },
      },
    });
    challengeId = ch.id;
    await team("Alpha", [p[0], p[1]]);
    await team("Beta", [p[2]]);
    gammaTeam = await team("Gamma", [p[3], p[4], p[5], p[6]]);
    // p[7] is registered but not in any team.
    alpha = (await create(p[0])).body.submission.id;
    beta = (await create(p[2])).body.submission.id;
    gamma = (await create(p[3])).body.submission.id;
  });

  it("TC-09 [SYS] unauthenticated and wrong-role requests are refused (AC-01, FR-005, NFR-004, NFR-005, MSG-13)", async () => {
    const anon = await request(app).post(`/api/submissions/${alpha}/submit`);
    expect(anon.status).toBe(401);
    expect(anon.body.code).toBe("UNAUTHENTICATED");
    const wrongRole = await request(app).post(`/api/challenges/${challengeId}/submission`).set("Cookie", judge.cookie);
    expect(wrongRole.status).toBe(403);
    expect(wrongRole.body.message).toBe("You do not have permission to perform this action.");
  });

  it("TC-07 [INT] SubmissionService uses IChallengeQuery eligibility: unregistered / registered without team (AC-02, AC-03, BR-006)", async () => {
    const unregistered = await submit(outsider, alpha);
    expect(unregistered.status).toBe(403);
    expect(unregistered.body.code).toBe("NOT_REGISTERED");
    const noTeam = await create(p[7]);
    expect(noTeam.status).toBe(403);
    expect(noTeam.body.code).toBe("NOT_ELIGIBLE");
    expect((await prisma.submission.findUniqueOrThrow({ where: { id: alpha } })).status).toBe("DRAFT");
  });

  it("TC-02 [EP] submitting with required fields empty lists them and keeps the draft (UC-007 alt. 1, FR-036, AC-05, MSG-01)", async () => {
    await save(p[0], alpha, { projectTitle: completeProposal.projectTitle, proposedSolution: completeProposal.proposedSolution });
    const res = await submit(p[0], alpha);
    expect(res.status).toBe(422);
    expect(res.body.code).toBe("MISSING_FIELDS");
    expect(res.body.message).toBe("Please complete the required fields: Problem statement, Proposal link.");
    expect((await prisma.submission.findUniqueOrThrow({ where: { id: alpha } })).status).toBe("DRAFT");
  });

  it("TC-03 [EP] link format classes on save (FR-032, MSG-02)", async () => {
    const http = await save(p[0], alpha, { proposalLink: "http://drive.example/proposal" });
    const noScheme = await save(p[0], alpha, { presentationLink: "drive.example/slides" });
    const ok = await save(p[0], alpha, { ...completeProposal, sourceCodeLink: "" }); // optional link left empty
    // Classes I1 and I2 are refused, V1 and V2 are accepted.
    expect([http.status, http.body.code, noScheme.status, noScheme.body.code]).toEqual([422, "INVALID_LINKS", 422, "INVALID_LINKS"]);
    expect(ok.status).toBe(200);
    expect(ok.body.missingFields).toEqual([]);
    // Message text must be MSG-02 exactly as specified in A7 Section 58.3.
    expect(http.body.message).toBe("Enter a valid link starting with https://.");
  });

  it("TC-04 [BVA] team size 1 rejected, 2 and 4 accepted, a 5th member cannot join (UC-007 alt. 3, BR-005, MSG-04)", async () => {
    await save(p[2], beta, completeProposal);
    const one = await submit(p[2], beta);
    expect(one.status).toBe(403);
    expect(one.body).toMatchObject({ code: "NOT_ELIGIBLE", message: "Your team does not meet the team rules (2 to 4 members)." });

    const fifth = await request(app)
      .post(`/api/challenges/${challengeId}/teams/join`)
      .set("Cookie", p[7].cookie)
      .send({ inviteCode: gammaTeam.inviteCode });
    expect(fifth.status).toBe(409);
    expect(fifth.body.code).toBe("TEAM_FULL");

    await save(p[3], gamma, { ...completeProposal, projectTitle: "Library Seat Finder" });
    expect((await submit(p[3], gamma)).status).toBe(200); // 4 members: upper boundary
    // 2 members (lower boundary) is submitted in TC-01.
  });

  it("TC-05 [BVA] deadline 1 minute ago is refused, 1 minute ahead is accepted (UC-007 alt. 2, BR-007, MSG-03)", async () => {
    expect((await save(p[0], alpha, completeProposal)).status).toBe(200); // precondition: complete draft
    await setDeadline(new Date(Date.now() - minute));
    const late = await submit(p[0], alpha);
    expect(late.status).toBe(409);
    expect(late.body.code).toBe("DEADLINE_PASSED");
    expect(late.body.message).toMatch(/^The submission deadline \(.+\) has passed\. Submission is closed\.$/);
    expect((await prisma.submission.findUniqueOrThrow({ where: { id: alpha } })).status).toBe("DRAFT");
  });

  it("TC-06 [INT] an administrator's deadline extension through the Challenge module re-opens submission (FR-037)", async () => {
    const ext = await request(app)
      .patch(`/api/challenges/${challengeId}`)
      .set("Cookie", admin.cookie)
      .send({ submissionDeadline: new Date(Date.now() + 7 * day).toISOString() });
    expect(ext.status).toBe(200);
    const ws = await request(app).get(`/api/challenges/${challengeId}/submission`).set("Cookie", p[0].cookie);
    expect(ws.body.canEdit).toBe(true);
  });

  it("TC-01 [SYS] an eligible 2-member team submits a complete proposal before the deadline (FR-035, FR-038, AC-07, AC-08, MSG-05)", async () => {
    await save(p[0], alpha, completeProposal); // precondition: complete draft (independent of earlier cases)
    await setDeadline(new Date(Date.now() + minute)); // 1 minute ahead: BVA upper side of TC-05
    const before = Date.now();
    const res = await submit(p[1], alpha);
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ submissionId: alpha, status: "SUBMITTED" });
    const stored = await prisma.submission.findUniqueOrThrow({ where: { id: alpha } });
    expect(stored.status).toBe("SUBMITTED");
    expect(stored.submittedAt!.getTime()).toBeGreaterThanOrEqual(before - 1000);
    const ws = await request(app).get(`/api/challenges/${challengeId}/submission`).set("Cookie", p[0].cookie);
    expect(ws.body).toMatchObject({ canEdit: false, submission: { status: "SUBMITTED" } });
    await setDeadline(inDays(14));
  });

  it("TC-08 [SYS] a submitted proposal cannot be edited or submitted again (FR-034, AC-04)", async () => {
    expect((await prisma.submission.findUniqueOrThrow({ where: { id: alpha } })).status).toBe("SUBMITTED"); // precondition
    const edit = await save(p[0], alpha, { projectTitle: "Changed after submission" });
    expect(edit.status).toBe(409);
    expect(edit.body.code).toBe("NOT_EDITABLE");
    const again = await submit(p[0], alpha);
    expect(again.status).toBe(409);
    expect(again.body.code).toBe("NOT_EDITABLE");
    expect(await prisma.auditLog.count({ where: { action: "SUBMISSION_SUBMITTED", entityId: alpha } })).toBe(1);
  });
});

// ------------------------------------------------------------------------------------------------
// UC-008 Evaluate Submission
// ------------------------------------------------------------------------------------------------
describe.skipIf(!hasTestDatabase)("A8 UC-008 Evaluate Submission", () => {
  let admin: Who, j1: Who, j2: Who, outsider: Who;
  let challengeId: number, noRubricChallengeId: number;
  let innovation: number, feasibility: number;
  let s1: number, s2: number, draft: number, noRubricSub: number;

  const score = (who: Who, id: number, scores: Record<string, unknown>, comments?: string) =>
    request(app).post(`/api/submissions/${id}/evaluations`).set("Cookie", who.cookie).send({ scores, comments });
  const both = (i: unknown, f: unknown) => ({ [innovation]: i, [feasibility]: f });

  async function teamWithSubmission(chId: number, name: string, status: "DRAFT" | "SUBMITTED") {
    const student = await createUser("PARTICIPANT", `student_${name.toLowerCase()}`);
    const t = await prisma.team.create({
      data: { challengeId: chId, name, leaderId: student.user.id, memberships: { create: { userId: student.user.id, membershipRole: "LEADER" } } },
    });
    const s = await prisma.submission.create({
      data: {
        teamId: t.id,
        challengeId: chId,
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

  const challengeData = (title: string, withRubric: boolean) => ({
    title,
    description: "Solve a campus problem.",
    category: "Sustainability",
    startDate: inDays(-10),
    registrationDeadline: inDays(-5),
    submissionDeadline: inDays(-1),
    endDate: inDays(30),
    minTeamSize: 1,
    maxTeamSize: 4,
    status: "UNDER_EVALUATION" as const,
    createdById: admin.user.id,
    assignments: { create: [{ evaluatorId: j1.user.id }, { evaluatorId: j2.user.id }] },
    ...(withRubric
      ? {
          rubric: {
            create: {
              title: "Initial review",
              status: "ACTIVE" as const,
              criteria: { create: [{ label: "Innovation", weight: 60, maxScore: 10 }, { label: "Feasibility", weight: 40, maxScore: 10 }] },
            },
          },
        }
      : {}),
  });

  beforeAll(async () => {
    await resetDatabase();
    admin = await createUser("ADMINISTRATOR", "admin");
    j1 = await createUser("EVALUATOR", "judge_one");
    j2 = await createUser("EVALUATOR", "judge_two");
    outsider = await createUser("EVALUATOR", "judge_unassigned");
    const ch = await prisma.challenge.create({
      data: challengeData("Campus Ideas", true),
      include: { rubric: { include: { criteria: { orderBy: { id: "asc" } } } } },
    });
    challengeId = ch.id;
    [innovation, feasibility] = ch.rubric!.criteria.map((c) => c.id);
    s1 = await teamWithSubmission(challengeId, "Alpha", "SUBMITTED");
    s2 = await teamWithSubmission(challengeId, "Beta", "SUBMITTED");
    draft = await teamWithSubmission(challengeId, "Gamma", "DRAFT");
    // A second challenge whose rubric is unavailable (UC-008 alt. 2).
    noRubricChallengeId = (await prisma.challenge.create({ data: challengeData("Rubric Missing Challenge", false) })).id;
    noRubricSub = await teamWithSubmission(noRubricChallengeId, "Delta", "SUBMITTED");
  });

  it("TC-17 [SYS] the assigned list shows only submitted proposals of assigned challenges (FR-039, UI-05)", async () => {
    const res = await request(app).get("/api/evaluator/submissions").set("Cookie", j1.cookie);
    const campus = res.body.find((c: { challenge: { id: number } }) => c.challenge.id === challengeId);
    expect(campus.submissions.map((s: { id: number }) => s.id)).toEqual([s1, s2]); // the draft is not listed
    expect((await request(app).get("/api/evaluator/submissions").set("Cookie", outsider.cookie)).body).toEqual([]);
  });

  it("TC-13 [SYS] an evaluator who is not assigned cannot evaluate (UC-008 alt. 1, BR-008, AC-02, MSG-06)", async () => {
    const res = await score(outsider, s1, both(8, 7));
    expect(res.status).toBe(403);
    expect(res.body).toMatchObject({ code: "NOT_ASSIGNED", message: "You are not assigned to evaluate this challenge." });
    expect(await prisma.evaluation.count()).toBe(0);
  });

  it("TC-11 [BVA] scores -1 and 11 are refused, 0 and 10 are accepted (AC-05, MSG-08)", async () => {
    const low = await score(j1, s2, both(-1, 5));
    expect(low.status).toBe(422);
    expect(low.body.details).toEqual(["Enter a score for Innovation between 0 and 10."]);
    const high = await score(j1, s2, both(5, 11));
    expect(high.status).toBe(422);
    expect(high.body.details).toEqual(["Enter a score for Feasibility between 0 and 10."]);
    const edges = await score(j1, s2, both(0, 10));
    expect(edges.status).toBe(200);
    expect(edges.body.total).toBe(40); // 100 x (60 x 0/10 + 40 x 10/10) / 100
  });

  it("TC-12 [EP] score input classes: missing / decimal / non-numeric / unknown criterion (UC-008 alt. 3, AC-06)", async () => {
    const missing = await score(j1, s1, { [innovation]: 8 });
    expect(missing.status).toBe(422);
    expect(missing.body).toMatchObject({ code: "SCORE_MISSING", message: "Enter a score for Feasibility." });
    const decimal = await score(j1, s1, both(7.5, 7));
    expect(decimal.status).toBe(422);
    expect(decimal.body.code).toBe("SCORE_OUT_OF_RANGE");
    const text = await score(j1, s1, both("eight", 7));
    expect(text.status).toBe(400);
    const unknown = await score(j1, s1, { ...both(8, 7), 999999: 5 });
    expect(unknown.status).toBe(400);
    expect(await prisma.evaluation.count({ where: { submissionId: s1 } })).toBe(0);
  });

  it("TC-10 [SYS] a valid evaluation with feedback is recorded (FR-040 to FR-042, AC-07, AC-08, MSG-09)", async () => {
    const res = await score(j1, s1, both(8, 7), "Strong problem framing; clarify the sensor cost estimate.");
    expect(res.status).toBe(200);
    // 100 x (60 x 8/10 + 40 x 7/10) / 100 = 76
    expect(res.body).toMatchObject({ total: 76, submissionStatus: "UNDER_EVALUATION", message: "Evaluation saved for Alpha project." });
    const stored = await prisma.evaluation.findFirstOrThrow({ where: { submissionId: s1, evaluatorId: j1.user.id }, include: { scores: true } });
    expect(stored.comments).toBe("Strong problem framing; clarify the sensor cost estimate.");
    expect(stored.scores).toHaveLength(2);
  });

  it("TC-15 [INT] saving again updates the same evaluation instead of duplicating it (FR-043)", async () => {
    const res = await score(j1, s1, both(9, 8), "Revised after second read.");
    expect(res.body.total).toBe(86);
    expect(await prisma.evaluation.count({ where: { submissionId: s1, evaluatorId: j1.user.id } })).toBe(1);
  });

  it("TC-16 [INT] Evaluation and Submission modules keep status in step; drafts are not available (FR-044, AC-03)", async () => {
    expect((await score(j1, draft, both(5, 5))).body.code).toBe("NOT_AVAILABLE");
    const second = await score(j2, s1, both(7, 7));
    expect(second.body.submissionStatus).toBe("EVALUATED");
    expect((await prisma.submission.findUniqueOrThrow({ where: { id: s1 } })).status).toBe("EVALUATED");
    const admin1 = await request(app).get(`/api/submissions/${s1}/evaluations`).set("Cookie", admin.cookie);
    expect(admin1.body.assigned).toBe(2);
    expect(admin1.body.evaluations).toHaveLength(2);
  });

  it("TC-14 [SYS] an unavailable rubric blocks evaluation and notifies the administrator (UC-008 alt. 2, AC-04, MSG-07)", async () => {
    const res = await score(j1, noRubricSub, { 1: 5 });
    expect(res.status).toBe(409);
    expect(res.body).toMatchObject({
      code: "RUBRIC_UNAVAILABLE",
      message: "The evaluation rubric is not available. The administrator has been notified.",
    });
    expect(await prisma.evaluation.count({ where: { submissionId: noRubricSub } })).toBe(0);
    // Expected result also requires a notification addressed to the administrator (UC-008 alt. 2, INotificationService).
    const alert = await prisma.notification.findFirst({ where: { userId: admin.user.id, type: "RUBRIC_UNAVAILABLE", challengeId: noRubricChallengeId } });
    expect(alert, "no notification is created for the administrator").not.toBeNull();
  });
});

// ------------------------------------------------------------------------------------------------
// UC-010 Generate Leaderboard
// ------------------------------------------------------------------------------------------------
describe.skipIf(!hasTestDatabase)("A8 UC-010 Generate Leaderboard", () => {
  let admin: Who, j1: Who, j2: Who, student: Who;
  let challengeId: number, criterion: number;
  const subs: Record<string, number> = {};

  const generate = (who: Who = admin) => request(app).post(`/api/challenges/${challengeId}/leaderboard`).set("Cookie", who.cookie);
  const view = (who: Who) => request(app).get(`/api/challenges/${challengeId}/leaderboard`).set("Cookie", who.cookie);
  const publish = () => request(app).post(`/api/challenges/${challengeId}/results`).set("Cookie", admin.cookie);
  const score = (who: Who, team: string, value: number) =>
    request(app).post(`/api/submissions/${subs[team]}/evaluations`).set("Cookie", who.cookie).send({ scores: { [criterion]: value } });
  const ranks = (body: { entries: { teamName: string; rank: number; aggregateScore: number }[] }) =>
    body.entries.map((e) => [e.teamName, e.rank, e.aggregateScore]);

  beforeAll(async () => {
    await resetDatabase();
    admin = await createUser("ADMINISTRATOR", "admin");
    j1 = await createUser("EVALUATOR", "judge_one");
    j2 = await createUser("EVALUATOR", "judge_two");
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
        maxTeamSize: 4,
        status: "UNDER_EVALUATION",
        createdById: admin.user.id,
        rubric: { create: { title: "Review", status: "ACTIVE", criteria: { create: { label: "Overall", weight: 1, maxScore: 10 } } } },
        assignments: { create: [{ evaluatorId: j1.user.id }, { evaluatorId: j2.user.id }] },
      },
      include: { rubric: { include: { criteria: true } } },
    });
    challengeId = ch.id;
    criterion = ch.rubric!.criteria[0].id;
    const times: Record<string, Date> = { Alpha: inDays(-4), Beta: inDays(-3), Gamma: inDays(-2) };
    for (const name of ["Alpha", "Beta", "Gamma"]) {
      const u = await createUser("PARTICIPANT", `student_${name.toLowerCase()}`);
      if (name === "Alpha") student = u;
      const t = await prisma.team.create({
        data: { challengeId, name, leaderId: u.user.id, memberships: { create: { userId: u.user.id, membershipRole: "LEADER" } } },
      });
      subs[name] = (
        await prisma.submission.create({
          data: {
            teamId: t.id,
            challengeId,
            projectTitle: `${name} project`,
            problemStatement: "P",
            proposedSolution: "S",
            proposalLink: "https://example.org",
            status: "SUBMITTED",
            submittedAt: times[name],
          },
        })
      ).id;
    }
  });

  it("TC-22 [EP] role classes: administrator may generate; evaluator and participant may not; participants cannot view before publication (FR-047, NFR-005)", async () => {
    expect((await generate(j1)).status).toBe(403);
    expect((await generate(student)).status).toBe(403);
    expect((await view(student)).status).toBe(404);
    expect((await view(admin)).status).toBe(200);
  });

  it("TC-20 [SYS] with no valid evaluations a ranked leaderboard is not generated (UC-010 alt. 2, MSG-11)", async () => {
    const res = await generate();
    expect(res.status).toBe(422);
    expect(res.body).toMatchObject({ code: "NO_VALID_EVALUATIONS", message: "No valid evaluations found. A ranked leaderboard cannot be generated." });
  });

  it("TC-19 [SYS] incomplete evaluations give a provisional leaderboard that cannot be published (UC-010 alt. 1, MSG-10)", async () => {
    await score(j1, "Alpha", 9);
    const res = await generate();
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ provisional: true, requiredEvaluations: 6, pendingEvaluations: 5, canPublish: false });
    const pub = await publish();
    expect(pub.status).toBe(409);
    expect(pub.body).toMatchObject({ code: "PROVISIONAL", message: "Provisional: 5 required evaluations are pending. Publish Results is disabled." });
  });

  it("TC-18 [SYS] complete evaluations are averaged and ranked with the tie rule (FR-045, FR-046, BR-009)", async () => {
    // Alpha 9, 7 -> 80 | Beta 8, 8 -> 80 (submitted later) | Gamma 6, 7 -> 65
    await score(j2, "Alpha", 7);
    await score(j1, "Beta", 8);
    await score(j2, "Beta", 8);
    await score(j1, "Gamma", 6);
    await score(j2, "Gamma", 7);
    const res = await generate();
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ status: "RANKED", provisional: false, pendingEvaluations: 0, canPublish: true });
    expect(ranks(res.body)).toEqual([
      ["Alpha", 1, 80],
      ["Beta", 2, 80],
      ["Gamma", 3, 65],
    ]);
  });

  it("TC-23 [SYS] after publication the leaderboard is visible to participants and cannot be regenerated (FR-048, MSG-12)", async () => {
    const pub = await publish();
    expect(pub.status).toBe(200);
    const mine = await view(student);
    expect(mine.status).toBe(200);
    expect(mine.body.entries.find((e: { isMine: boolean }) => e.isMine).teamName).toBe("Alpha");
    const again = await generate();
    expect(again.status).toBe(409);
    expect(again.body).toMatchObject({ code: "ALREADY_PUBLISHED", message: "Results are published. The leaderboard can no longer be regenerated." });
  });

  it("TC-25 [SYS] every member of every participating team is notified when results are published (FR-053)", async () => {
    // Preconditions: results published in TC-23.
    const members = await prisma.teamMembership.findMany({ where: { status: "ACTIVE", team: { challengeId } }, select: { userId: true } });
    expect(members).toHaveLength(3); // Alpha, Beta and Gamma
    for (const { userId } of members) {
      const n = await prisma.notification.findFirst({ where: { userId, type: "RESULTS_PUBLISHED", challengeId } });
      expect(n, `member ${userId} received no result notification`).not.toBeNull();
    }
    const alpha = await prisma.notification.findFirstOrThrow({ where: { userId: student.user.id, type: "RESULTS_PUBLISHED" } });
    expect(alpha.body).toBe("Alpha ranked #1 of 3 with 80.00 / 100. Evaluator feedback is in your Submission Workspace.");
  });
});

// ------------------------------------------------------------------------------------------------
// End-to-end system test across UC-007, UC-008 and UC-010 using only the REST API
// ------------------------------------------------------------------------------------------------
describe.skipIf(!hasTestDatabase)("A8 end-to-end UC-007 -> UC-008 -> UC-010", () => {
  it("TC-24 [SYS] create, register, form team, submit, evaluate, generate and publish through the API", async () => {
    await resetDatabase();
    const admin = await createUser("ADMINISTRATOR", "admin");
    const judge = await createUser("EVALUATOR", "judge");
    const [a, b] = await Promise.all(["a", "b"].map((k) => createUser("PARTICIPANT", `student_${k}`)));
    const as = (w: Who) => ({ post: (u: string) => request(app).post(u).set("Cookie", w.cookie), put: (u: string) => request(app).put(u).set("Cookie", w.cookie) });

    // Administrator: create draft, rubric, judge, publish (UC-003, UC-004)
    const created = await as(admin)
      .post("/api/challenges")
      .send({
        title: "Campus Ideas",
        description: "Solve a campus problem.",
        category: "Sustainability",
        startDate: inDays(0).toISOString(),
        registrationDeadline: inDays(5).toISOString(),
        submissionDeadline: inDays(10).toISOString(),
        endDate: inDays(30).toISOString(),
        minTeamSize: 2,
        maxTeamSize: 4,
      });
    expect(created.status).toBe(201);
    const id = created.body.id;
    expect((await as(admin).put(`/api/challenges/${id}/rubric`).send({ title: "Initial review", criteria: [{ label: "Overall", weight: 1, maxScore: 10 }] })).status).toBe(200);
    const evaluators = await as(admin).put(`/api/challenges/${id}/evaluators`).send({ evaluatorIds: [judge.user.id] });
    expect(evaluators.status).toBe(200);
    expect((await as(admin).post(`/api/challenges/${id}/publish`)).status).toBe(200);

    // Participants: register, create team, join (UC-005, UC-006)
    expect((await as(a).post(`/api/challenges/${id}/registrations`)).status).toBe(201);
    expect((await as(b).post(`/api/challenges/${id}/registrations`)).status).toBe(201);
    const t = await as(a).post(`/api/challenges/${id}/teams`).send({ name: "Alpha" });
    expect(t.status).toBe(201);
    const invite = t.body.team.inviteCode;
    expect((await as(b).post(`/api/challenges/${id}/teams/join`).send({ inviteCode: invite })).status).toBe(200);

    // UC-007
    const draft = await as(a).post(`/api/challenges/${id}/submission`);
    const sid = draft.body.submission.id;
    expect((await as(b).put(`/api/submissions/${sid}`).send(completeProposal)).status).toBe(200);
    const submitted = await as(a).post(`/api/submissions/${sid}/submit`);
    expect(submitted.body.status).toBe("SUBMITTED");

    // UC-008
    expect((await as(admin).post(`/api/challenges/${id}/close-registration`)).status).toBe(200);
    expect((await as(admin).post(`/api/challenges/${id}/start-evaluation`)).status).toBe(200);
    const form = await request(app).get(`/api/submissions/${sid}/evaluation`).set("Cookie", judge.cookie);
    const criterionId = form.body.rubric.criteria[0].id;
    const ev = await as(judge).post(`/api/submissions/${sid}/evaluations`).send({ scores: { [criterionId]: 9 }, comments: "Well argued." });
    expect(ev.body).toMatchObject({ total: 90, submissionStatus: "EVALUATED" });

    // UC-010 and UC-011
    const lb = await as(admin).post(`/api/challenges/${id}/leaderboard`);
    expect(lb.body).toMatchObject({ status: "RANKED", provisional: false, canPublish: true });
    expect(lb.body.entries[0]).toMatchObject({ teamName: "Alpha", rank: 1, aggregateScore: 90 });
    expect((await as(admin).post(`/api/challenges/${id}/results`)).status).toBe(200);
    const seen = await request(app).get(`/api/challenges/${id}/leaderboard`).set("Cookie", b.cookie);
    expect(seen.body.entries[0]).toMatchObject({ teamName: "Alpha", isMine: true });
  });
});
