// Integration tests for increment I1 - challenge management (UC-003, UC-004; FR-006 to FR-015).
// Needs TEST_DATABASE_URL (see server/.env.example); skipped otherwise.
import request from "supertest";
import { beforeAll, describe, expect, it } from "vitest";
import { hasTestDatabase } from "../test/setup.js";
import { createUser, resetDatabase } from "../test/db.js";
import { createApp } from "../app.js";
import { prisma } from "../lib/prisma.js";

const app = createApp();
const day = 24 * 60 * 60 * 1000;
const inDays = (n: number) => new Date(Date.now() + n * day).toISOString();

const fullConfig = {
  description: "Propose a technology solution to a campus problem.",
  category: "Sustainability",
  startDate: inDays(1),
  registrationDeadline: inDays(7),
  submissionDeadline: inDays(14),
  endDate: inDays(30),
  minTeamSize: 2,
  maxTeamSize: 4,
};
const rubric = {
  title: "Initial review",
  criteria: [
    { label: "Innovation", weight: 30, maxScore: 10 },
    { label: "Feasibility", weight: 25, maxScore: 10 },
  ],
};

describe.skipIf(!hasTestDatabase)("challenge management (I1)", () => {
  let admin: string;
  let participant: string;
  let judgeId: number;
  let challengeId: number;

  beforeAll(async () => {
    await resetDatabase();
    admin = (await createUser("ADMINISTRATOR")).cookie;
    participant = (await createUser("PARTICIPANT")).cookie;
    judgeId = (await createUser("EVALUATOR")).user.id;
  });

  it("saves a challenge with only a title as a draft (FR-006, FR-008)", async () => {
    const res = await request(app).post("/api/challenges").set("Cookie", admin).send({ title: "Campus Ideas" });
    expect(res.status).toBe(201);
    expect(res.body.status).toBe("DRAFT");
    expect(res.body.availableActions).toEqual(["publish", "cancel"]);
    challengeId = res.body.id;
  });

  it("only lets administrators create challenges (BR-001)", async () => {
    const res = await request(app).post("/api/challenges").set("Cookie", participant).send({ title: "Nope" });
    expect(res.status).toBe(403);
  });

  it("hides drafts from participants (NFR-006)", async () => {
    expect((await request(app).get(`/api/challenges/${challengeId}`).set("Cookie", participant)).status).toBe(404);
    expect((await request(app).get("/api/challenges").set("Cookie", participant)).body).toEqual([]);
  });

  it("rejects inconsistent dates even on a draft", async () => {
    const res = await request(app)
      .patch(`/api/challenges/${challengeId}`)
      .set("Cookie", admin)
      .send({ registrationDeadline: inDays(10), submissionDeadline: inDays(5) });
    expect(res.status).toBe(422);
    expect(res.body.code).toBe("INVALID_CONFIGURATION");
  });

  it("refuses to publish an incomplete challenge and lists what is missing (FR-010)", async () => {
    const res = await request(app).post(`/api/challenges/${challengeId}/publish`).set("Cookie", admin);
    expect(res.status).toBe(422);
    expect(res.body.details).toContain("Description is required.");
    expect(res.body.details).toContain("Add at least one evaluation criterion to the rubric.");
  });

  it("publishes once configured with a rubric (FR-007, FR-010, FR-012)", async () => {
    expect((await request(app).patch(`/api/challenges/${challengeId}`).set("Cookie", admin).send(fullConfig)).status).toBe(200);
    const r = await request(app).put(`/api/challenges/${challengeId}/rubric`).set("Cookie", admin).send(rubric);
    expect(r.status).toBe(200);
    expect(r.body.rubric.criteria).toHaveLength(2);

    const res = await request(app).post(`/api/challenges/${challengeId}/publish`).set("Cookie", admin);
    expect(res.status).toBe(200);
    expect(res.body.status).toBe("PUBLISHED");
    expect(res.body.rubric.status).toBe("ACTIVE");
  });

  it("shows the published challenge to participants (FR-016)", async () => {
    const res = await request(app).get("/api/challenges?q=campus").set("Cookie", participant);
    expect(res.body.map((c: { id: number }) => c.id)).toEqual([challengeId]);
  });

  it("after publishing, allows deadline extensions but not team-size changes (FR-009)", async () => {
    const extend = await request(app)
      .patch(`/api/challenges/${challengeId}`)
      .set("Cookie", admin)
      .send({ submissionDeadline: inDays(20) });
    expect(extend.status).toBe(200);

    const size = await request(app).patch(`/api/challenges/${challengeId}`).set("Cookie", admin).send({ maxTeamSize: 6 });
    expect(size.status).toBe(409);
    expect(size.body.code).toBe("NOT_EDITABLE");
  });

  it("requires an evaluator before evaluation starts, then locks the rubric (FR-011)", async () => {
    const early = await request(app).post(`/api/challenges/${challengeId}/start-evaluation`).set("Cookie", admin);
    expect(early.status).toBe(422);
    expect(early.body.details).toContain("Assign at least one evaluator before starting evaluation.");

    const notJudge = await request(app)
      .put(`/api/challenges/${challengeId}/evaluators`)
      .set("Cookie", admin)
      .send({ evaluatorIds: [1] }); // user 1 is the administrator
    expect(notJudge.status).toBe(422);

    const assign = await request(app)
      .put(`/api/challenges/${challengeId}/evaluators`)
      .set("Cookie", admin)
      .send({ evaluatorIds: [judgeId] });
    expect(assign.body.assignments.map((a: { evaluator: { id: number } }) => a.evaluator.id)).toEqual([judgeId]);

    const start = await request(app).post(`/api/challenges/${challengeId}/start-evaluation`).set("Cookie", admin);
    expect(start.body.status).toBe("UNDER_EVALUATION");

    const rubricEdit = await request(app).put(`/api/challenges/${challengeId}/rubric`).set("Cookie", admin).send(rubric);
    expect(rubricEdit.status).toBe(409);
  });

  it("cancels with a reason and blocks further moves (FR-015, BR-010)", async () => {
    const cancel = await request(app)
      .post(`/api/challenges/${challengeId}/cancel`)
      .set("Cookie", admin)
      .send({ reason: "Venue unavailable" });
    expect(cancel.body.status).toBe("CANCELLED");
    expect(cancel.body.cancellationReason).toBe("Venue unavailable");

    const again = await request(app).post(`/api/challenges/${challengeId}/publish`).set("Cookie", admin);
    expect(again.status).toBe(409);
    expect(again.body.code).toBe("INVALID_TRANSITION");
  });

  it("records every administrative action in the audit log (NFR-007)", async () => {
    const actions = (await prisma.auditLog.findMany({ orderBy: { id: "asc" } })).map((a) => a.action);
    expect(actions).toEqual(
      expect.arrayContaining([
        "CHALLENGE_CREATED",
        "RUBRIC_UPDATED",
        "CHALLENGE_PUBLISHED",
        "EVALUATORS_ASSIGNED",
        "CHALLENGE_UNDER_EVALUATION",
        "CHALLENGE_CANCELLED",
      ]),
    );
  });
});
