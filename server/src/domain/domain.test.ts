import { describe, expect, it } from "vitest";
import { isRegistrationOpen, isSubmissionOpen, teamSizeAllowed } from "./challenge.js";
import { average, isScoreInRange, rankEntries, weightedTotal } from "./scoring.js";
import { canTransition, invalidLinks, isEditable, validateRequiredFields } from "./submission.js";

const deadline = new Date("2026-11-15T23:59:00Z");
const challenge = {
  status: "PUBLISHED" as const,
  registrationDeadline: new Date("2026-11-01T23:59:00Z"),
  submissionDeadline: deadline,
  minTeamSize: 2,
  maxTeamSize: 4,
};

describe("challenge rules", () => {
  it("accepts submissions only before the deadline (BR-007)", () => {
    expect(isSubmissionOpen(challenge, new Date("2026-11-14T21:05:00Z"))).toBe(true);
    expect(isSubmissionOpen(challenge, new Date("2026-11-16T00:00:00Z"))).toBe(false);
  });

  it("rejects submissions to cancelled challenges (BR-010)", () => {
    expect(isSubmissionOpen({ ...challenge, status: "CANCELLED" }, new Date("2026-11-01T00:00:00Z"))).toBe(false);
  });

  it("allows registration only while published and before the registration deadline (BR-002, BR-003)", () => {
    expect(isRegistrationOpen(challenge, new Date("2026-10-30T00:00:00Z"))).toBe(true);
    expect(isRegistrationOpen(challenge, new Date("2026-11-02T00:00:00Z"))).toBe(false);
    expect(isRegistrationOpen({ ...challenge, status: "DRAFT" }, new Date("2026-10-30T00:00:00Z"))).toBe(false);
  });

  it("enforces min and max team size (BR-005)", () => {
    expect(teamSizeAllowed(challenge, 1)).toBe(false);
    expect(teamSizeAllowed(challenge, 2)).toBe(true);
    expect(teamSizeAllowed(challenge, 4)).toBe(true);
    expect(teamSizeAllowed(challenge, 5)).toBe(false);
  });
});

describe("submission rules", () => {
  const draft = {
    projectTitle: "Smart Hostel Energy Monitor",
    problemStatement: "",
    proposedSolution: "Sensor nodes report room-wise consumption to a dashboard.",
    proposalLink: null,
    presentationLink: "https://drive.example/slides",
    sourceCodeLink: "http://github.com/team-alpha/shem",
  };

  it("lists missing required fields (FR-036, MSG-01)", () => {
    expect(validateRequiredFields(draft)).toEqual(["Problem statement", "Proposal link"]);
  });

  it("flags links that are not https (MSG-02)", () => {
    expect(invalidLinks(draft)).toEqual(["sourceCodeLink"]);
  });

  it("follows the Submission state diagram", () => {
    expect(canTransition("DRAFT", "SUBMITTED")).toBe(true);
    expect(canTransition("DRAFT", "EVALUATED")).toBe(false);
    expect(canTransition("EVALUATED", "DRAFT")).toBe(false);
    expect(canTransition("EVALUATED", "SUBMITTED")).toBe(true); // CR-001: shortlisted into the next round
    expect(isEditable("DRAFT")).toBe(true);
    expect(isEditable("SUBMITTED")).toBe(false);
  });
});

describe("scoring rules (CS-03)", () => {
  const criteria = [
    { id: 1, weight: 30, maxScore: 10 },
    { id: 2, weight: 25, maxScore: 10 },
    { id: 3, weight: 25, maxScore: 10 },
    { id: 4, weight: 20, maxScore: 10 },
  ];

  it("validates score range", () => {
    expect(isScoreInRange(10, 10)).toBe(true);
    expect(isScoreInRange(12, 10)).toBe(false);
    expect(isScoreInRange(7.5, 10)).toBe(false);
  });

  it("computes the weighted total on a 0-100 scale", () => {
    expect(weightedTotal(criteria, new Map([[1, 10], [2, 10], [3, 10], [4, 10]]))).toBe(100);
    // 100 * (30*0.8 + 25*0.7 + 25*0.9 + 20*0.6) / 100 = 76
    expect(weightedTotal(criteria, new Map([[1, 8], [2, 7], [3, 9], [4, 6]]))).toBeCloseTo(76);
  });

  it("ranks by score, then earlier submission, sharing ranks on full ties", () => {
    const t1 = new Date("2026-11-14T10:00:00Z");
    const t2 = new Date("2026-11-14T12:00:00Z");
    const ranked = rankEntries([
      { submissionId: 3, aggregateScore: 78.25, submittedAt: t2 },
      { submissionId: 1, aggregateScore: 86.5, submittedAt: t2 },
      { submissionId: 2, aggregateScore: 78.25, submittedAt: t1 },
      { submissionId: 4, aggregateScore: 78.25, submittedAt: t2 },
    ]);
    expect(ranked.map((e) => [e.submissionId, e.rank])).toEqual([
      [1, 1],
      [2, 2],
      [3, 3],
      [4, 3],
    ]);
  });

  it("averages evaluation totals", () => {
    expect(average([80, 90])).toBe(85);
    expect(average([])).toBe(0);
  });
});
