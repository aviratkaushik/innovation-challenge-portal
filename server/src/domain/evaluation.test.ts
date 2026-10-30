import { describe, expect, it } from "vitest";
import { scoreProblems, shortlistCut, submissionStatusAfterEvaluation } from "./scoring.js";

const criteria = [
  { id: 1, label: "Innovation", weight: 30, maxScore: 10 },
  { id: 2, label: "Feasibility", weight: 25, maxScore: 10 },
  { id: 3, label: "Technical depth", weight: 25, maxScore: 10 },
  { id: 4, label: "Presentation", weight: 20, maxScore: 10 },
];

describe("score validation (CS-02, AC-05, AC-06)", () => {
  it("accepts a whole score for every criterion", () => {
    expect(scoreProblems(criteria, new Map([[1, 8], [2, 7], [3, 0], [4, 10]]))).toEqual({ missing: [], outOfRange: [], unknown: [] });
  });

  it("reports the UI-06 wireframe case: one score too high, one missing", () => {
    expect(scoreProblems(criteria, new Map([[1, 8], [2, 7], [3, 12]]))).toEqual({
      missing: ["Presentation"],
      outOfRange: [{ label: "Technical depth", maxScore: 10 }],
      unknown: [],
    });
  });

  it("rejects fractions, negatives and criteria from another rubric", () => {
    const problems = scoreProblems(criteria, new Map([[1, 7.5], [2, -1], [3, 5], [4, 5], [99, 3]]));
    expect(problems.outOfRange.map((p) => p.label)).toEqual(["Innovation", "Feasibility"]);
    expect(problems.unknown).toEqual([99]);
  });
});

describe("submission status after an evaluation is saved", () => {
  it("moves to Under Evaluation with the first of several evaluations", () => {
    expect(submissionStatusAfterEvaluation("SUBMITTED", 1, 2)).toBe("UNDER_EVALUATION");
  });

  it("moves to Evaluated once every assigned evaluator has saved", () => {
    expect(submissionStatusAfterEvaluation("UNDER_EVALUATION", 2, 2)).toBe("EVALUATED");
    expect(submissionStatusAfterEvaluation("SUBMITTED", 1, 1)).toBe("EVALUATED");
  });

  it("never moves backwards", () => {
    expect(submissionStatusAfterEvaluation("EVALUATED", 1, 3)).toBe("EVALUATED");
  });
});

describe("shortlist cut (CR-001 FR-061, FR-062)", () => {
  const ranked = [
    { id: "a", rank: 1 },
    { id: "b", rank: 2 },
    { id: "c", rank: 3 },
    { id: "d", rank: 3 },
    { id: "e", rank: 5 },
  ];

  it("takes the top N", () => {
    expect(shortlistCut(ranked, 2).map((e) => e.id)).toEqual(["a", "b"]);
  });

  it("includes everyone tied with the last shortlisted entry", () => {
    expect(shortlistCut(ranked, 3).map((e) => e.id)).toEqual(["a", "b", "c", "d"]);
  });

  it("handles N larger than the field and N of zero", () => {
    expect(shortlistCut(ranked, 10)).toHaveLength(5);
    expect(shortlistCut(ranked, 0)).toEqual([]);
  });
});
