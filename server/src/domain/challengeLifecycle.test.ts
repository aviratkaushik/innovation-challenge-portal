import { describe, expect, it } from "vitest";
import {
  availableActions,
  canEditEvaluators,
  canEditRubric,
  configProblems,
  editProblems,
  nextStatus,
  publishProblems,
  rubricProblems,
  type ChallengeConfig,
} from "./challenge.js";

const now = new Date("2026-10-29T12:00:00Z");
const complete: ChallengeConfig = {
  title: "Campus Ideas",
  description: "Solve a campus problem.",
  category: "Sustainability",
  startDate: new Date("2026-10-30T00:00:00Z"),
  registrationDeadline: new Date("2026-11-05T23:59:00Z"),
  submissionDeadline: new Date("2026-11-15T23:59:00Z"),
  endDate: new Date("2026-11-30T23:59:00Z"),
  minTeamSize: 2,
  maxTeamSize: 4,
};

describe("challenge lifecycle (FR-010, FR-013, FR-015)", () => {
  it("publishes only drafts", () => {
    expect(nextStatus("DRAFT", "publish")).toBe("PUBLISHED");
    expect(nextStatus("PUBLISHED", "publish")).toBeNull();
  });

  it("allows cancelling until results are published", () => {
    expect(nextStatus("UNDER_EVALUATION", "cancel")).toBe("CANCELLED");
    expect(nextStatus("RESULTS_PUBLISHED", "cancel")).toBeNull();
    expect(nextStatus("CANCELLED", "cancel")).toBeNull();
  });

  it("completes only after results are published", () => {
    expect(nextStatus("UNDER_EVALUATION", "complete")).toBeNull();
    expect(nextStatus("RESULTS_PUBLISHED", "complete")).toBe("COMPLETED");
  });

  it("lists the actions available from each status", () => {
    expect(availableActions("DRAFT")).toEqual(["publish", "cancel"]);
    expect(availableActions("PUBLISHED")).toEqual(["closeRegistration", "startEvaluation", "cancel"]);
    expect(availableActions("COMPLETED")).toEqual([]);
  });
});

describe("publish checks (FR-007, FR-010)", () => {
  it("accepts a fully configured challenge with a rubric", () => {
    expect(publishProblems(complete, 4, now)).toEqual([]);
  });

  it("lists missing fields and a missing rubric", () => {
    const problems = publishProblems({ ...complete, description: " ", maxTeamSize: null }, 0, now);
    expect(problems).toContain("Description is required.");
    expect(problems).toContain("Maximum team size is required.");
    expect(problems).toContain("Add at least one evaluation criterion to the rubric.");
  });

  it("rejects a registration deadline in the past", () => {
    expect(publishProblems({ ...complete, registrationDeadline: new Date("2026-10-01T00:00:00Z") }, 1, now)).toContain(
      "Registration deadline must be in the future.",
    );
  });

  it("checks date order and team sizes even on drafts", () => {
    expect(
      configProblems({
        registrationDeadline: new Date("2026-11-20T00:00:00Z"),
        submissionDeadline: new Date("2026-11-15T00:00:00Z"),
        minTeamSize: 3,
        maxTeamSize: 2,
      }),
    ).toEqual([
      "Submission deadline must be on or after the registration deadline.",
      "Maximum team size must be at least the minimum team size.",
    ]);
    expect(configProblems({ title: "Only a title" })).toEqual([]);
  });
});

describe("edit rules by status (FR-009)", () => {
  const published = { ...complete, status: "PUBLISHED" as const, eligibilityCriteria: null, submissionRequirements: null, instructions: null };

  it("allows any change to a draft", () => {
    expect(editProblems({ ...published, status: "DRAFT" }, { minTeamSize: 1, startDate: new Date("2026-10-01") })).toEqual([]);
  });

  it("allows text changes and deadline extensions after publishing", () => {
    expect(
      editProblems(published, { description: "Updated", submissionDeadline: new Date("2026-11-20T23:59:00Z") }),
    ).toEqual([]);
  });

  it("blocks moving a deadline earlier or changing team size after publishing", () => {
    expect(editProblems(published, { submissionDeadline: new Date("2026-11-10T00:00:00Z"), maxTeamSize: 5 })).toEqual([
      "Submission deadline can only be extended after publishing.",
      "Maximum team size cannot change after the challenge is published.",
    ]);
  });

  it("ignores fields sent with unchanged values", () => {
    expect(editProblems(published, { maxTeamSize: 4, submissionDeadline: new Date(complete.submissionDeadline!) })).toEqual([]);
  });

  it("locks dates once evaluation starts and everything once finished", () => {
    expect(editProblems({ ...published, status: "UNDER_EVALUATION" }, { endDate: new Date("2026-12-31") })).toEqual([
      "End date cannot change once evaluation has started.",
    ]);
    expect(editProblems({ ...published, status: "CANCELLED" }, { title: "New" })).toHaveLength(1);
  });
});

describe("rubric and judges (FR-011, FR-012)", () => {
  it("validates criteria", () => {
    expect(rubricProblems([{ label: "Innovation", weight: 30, maxScore: 10 }])).toEqual([]);
    expect(rubricProblems([])).toEqual(["Add at least one criterion."]);
    expect(
      rubricProblems([
        { label: "Innovation", weight: 0, maxScore: 10 },
        { label: "innovation ", weight: 10, maxScore: 0 },
      ]),
    ).toEqual([
      "Criterion names must be unique.",
      "Every weight must be greater than 0.",
      "Maximum score must be a whole number from 1 to 100.",
    ]);
  });

  it("locks the rubric when evaluation starts but keeps judges editable", () => {
    expect(canEditRubric("REGISTRATION_CLOSED")).toBe(true);
    expect(canEditRubric("UNDER_EVALUATION")).toBe(false);
    expect(canEditEvaluators("UNDER_EVALUATION")).toBe(true);
    expect(canEditEvaluators("RESULTS_PUBLISHED")).toBe(false);
  });
});
