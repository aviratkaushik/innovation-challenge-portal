// Integration tests for increment I3 - UC-007 Submit Proposal (FR-031 to FR-038, CS-01, AC-01 to AC-08).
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

const complete = {
  projectTitle: "Smart Hostel Energy Monitor",
  problemStatement: "Hostel rooms have no visibility of their electricity use.",
  proposedSolution: "Sensor nodes report room-wise consumption to a dashboard.",
  proposalLink: "https://drive.example/proposal",
  presentationLink: "https://drive.example/slides",
  sourceCodeLink: "",
};

describe.skipIf(!hasTestDatabase)("submit proposal (I3, UC-007)", () => {
  let admin: Who, a: Who, b: Who, c: Who, d: Who, judge: Who, otherJudge: Who;
  let challengeId: number;
  let alphaSubmission: number;
  let betaSubmission: number;

  const workspace = (who: Who) => request(app).get(`/api/challenges/${challengeId}/submission`).set("Cookie", who.cookie);
  const create = (who: Who) => request(app).post(`/api/challenges/${challengeId}/submission`).set("Cookie", who.cookie);
  const save = (who: Who, id: number, body: object) => request(app).put(`/api/submissions/${id}`).set("Cookie", who.cookie).send(body);
  const submit = (who: Who, id: number) => request(app).post(`/api/submissions/${id}/submit`).set("Cookie", who.cookie);
  const view = (who: Who, id: number) => request(app).get(`/api/submissions/${id}`).set("Cookie", who.cookie);

  beforeAll(async () => {
    await resetDatabase();
    admin = await createUser("ADMINISTRATOR");
    [a, b, c, d] = await Promise.all(["a", "b", "c", "d"].map((k) => createUser("PARTICIPANT", `student_${k}`)));
    judge = await createUser("EVALUATOR", "judge");
    otherJudge = await createUser("EVALUATOR", "other_judge");
    const challenge = await prisma.challenge.create({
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
        createdById: admin.user.id,
        registrations: { create: [a, b, c, d].map((p) => ({ participantId: p.user.id })) },
        assignments: { create: { evaluatorId: judge.user.id } },
      },
    });
    challengeId = challenge.id;
    // Team Alpha: a (leader) + b. Team Beta: c alone, below the minimum size.
    await prisma.team.create({
      data: {
        challengeId,
        name: "Alpha",
        leaderId: a.user.id,
        memberships: { create: [{ userId: a.user.id, membershipRole: "LEADER" }, { userId: b.user.id }] },
      },
    });
    await prisma.team.create({
      data: { challengeId, name: "Beta", leaderId: c.user.id, memberships: { create: { userId: c.user.id, membershipRole: "LEADER" } } },
    });
  });

  it("requires login (AC-01)", async () => {
    expect((await request(app).post("/api/submissions/1/submit")).status).toBe(401);
  });

  it("requires a team to start a proposal", async () => {
    const res = await create(d);
    expect(res.status).toBe(403);
    expect(res.body.code).toBe("NOT_ELIGIBLE");
  });

  it("creates one draft per team (FR-031)", async () => {
    const res = await create(a);
    expect(res.status).toBe(201);
    expect(res.body.submission.status).toBe("DRAFT");
    expect(res.body.canEdit).toBe(true);
    expect(res.body.missingFields).toEqual(["Project title", "Problem statement", "Proposed solution and technical approach", "Proposal link"]);
    alphaSubmission = res.body.submission.id;
    expect((await create(b)).body.submission.id).toBe(alphaSubmission); // teammate gets the same draft
  });

  it("saves partial drafts and checks links (FR-033, MSG-02)", async () => {
    const bad = await save(a, alphaSubmission, { proposalLink: "http://insecure.example" });
    expect(bad.status).toBe(422);
    expect(bad.body.code).toBe("INVALID_LINKS");

    const ok = await save(b, alphaSubmission, { projectTitle: complete.projectTitle, proposalLink: complete.proposalLink });
    expect(ok.status).toBe(200);
    expect(ok.body.missingFields).toEqual(["Problem statement", "Proposed solution and technical approach"]);
  });

  it("keeps other teams out (NFR-006)", async () => {
    expect((await save(c, alphaSubmission, { projectTitle: "Hijack" })).status).toBe(403);
    expect((await view(c, alphaSubmission)).status).toBe(404);
    expect((await submit(c, alphaSubmission)).status).toBe(403);
  });

  it("lists missing fields instead of submitting (UC-007 alt. 1, AC-05, MSG-01)", async () => {
    const res = await submit(a, alphaSubmission);
    expect(res.status).toBe(422);
    expect(res.body.code).toBe("MISSING_FIELDS");
    expect(res.body.message).toBe("Please complete the required fields: Problem statement, Proposed solution and technical approach.");
  });

  it("rejects a team below the minimum size (UC-007 alt. 3, BR-005, MSG-04)", async () => {
    betaSubmission = (await create(c)).body.submission.id;
    await save(c, betaSubmission, complete);
    const res = await submit(c, betaSubmission);
    expect(res.status).toBe(403);
    expect(res.body.code).toBe("NOT_ELIGIBLE");
    expect(res.body.message).toBe("Your team does not meet the team rules (2 to 3 members).");
  });

  it("closes submission after the deadline unless extended (UC-007 alt. 2, BR-007, FR-037)", async () => {
    await save(a, alphaSubmission, complete);
    await prisma.challenge.update({ where: { id: challengeId }, data: { submissionDeadline: inDays(-1) } });

    const late = await submit(a, alphaSubmission);
    expect(late.status).toBe(409);
    expect(late.body.code).toBe("DEADLINE_PASSED");
    expect(late.body.message).toMatch(/^The submission deadline \(.+\) has passed\. Submission is closed\.$/);
    expect((await save(a, alphaSubmission, { projectTitle: "Late edit" })).body.code).toBe("DEADLINE_PASSED");
    expect((await workspace(a)).body.canEdit).toBe(false);

    await prisma.challenge.update({ where: { id: challengeId }, data: { submissionDeadline: inDays(14) } }); // extension
  });

  it("submits exactly once when two teammates click at the same time (AC-07, AC-08)", async () => {
    const [r1, r2] = await Promise.all([submit(a, alphaSubmission), submit(b, alphaSubmission)]);
    expect([r1.status, r2.status].sort()).toEqual([200, 409]);
    const ok = r1.status === 200 ? r1 : r2;
    expect(ok.body.status).toBe("SUBMITTED");

    const stored = await prisma.submission.findUniqueOrThrow({ where: { id: alphaSubmission } });
    expect(stored.status).toBe("SUBMITTED");
    expect(stored.submittedAt).not.toBeNull();
    expect(await prisma.auditLog.count({ where: { action: "SUBMISSION_SUBMITTED", entityId: alphaSubmission } })).toBe(1);
  });

  it("locks the proposal and the team after submission (AC-04)", async () => {
    expect((await save(a, alphaSubmission, { projectTitle: "Changed" })).body.code).toBe("NOT_EDITABLE");
    expect((await submit(a, alphaSubmission)).body.code).toBe("NOT_EDITABLE");
    const ws = await workspace(a);
    expect(ws.body).toMatchObject({ canEdit: false, submission: { status: "SUBMITTED" } });
    const team = (await prisma.team.findFirstOrThrow({ where: { name: "Alpha" } })).id;
    expect((await request(app).post(`/api/teams/${team}/leave`).set("Cookie", b.cookie)).body.code).toBe("TEAM_LOCKED");
  });

  it("shows submitted proposals only to assigned evaluators (FR-039, NFR-006)", async () => {
    expect((await view(judge, alphaSubmission)).status).toBe(200);
    expect((await view(otherJudge, alphaSubmission)).status).toBe(404);
    expect((await view(judge, betaSubmission)).status).toBe(404); // still a draft
  });

  it("gives administrators a submission summary (FR-056)", async () => {
    const res = await request(app).get(`/api/challenges/${challengeId}/submissions`).set("Cookie", admin.cookie);
    expect(res.body.map((t: { teamName: string; submission: { status: string } }) => [t.teamName, t.submission.status])).toEqual([
      ["Alpha", "SUBMITTED"],
      ["Beta", "DRAFT"],
    ]);
    expect((await view(admin, betaSubmission)).status).toBe(200);
  });
});
