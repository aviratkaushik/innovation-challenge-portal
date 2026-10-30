// Scoring and ranking rules from A7 Section 59.5 (CS-03 "Scoring rule").

export interface CriterionDef {
  id: number;
  weight: number;
  maxScore: number;
}

// Criterion.isScoreInRange(): whole number from 0 to maxScore.
export function isScoreInRange(score: number, maxScore: number): boolean {
  return Number.isInteger(score) && score >= 0 && score <= maxScore;
}

// Evaluation.weightedTotal() = 100 x sum(weight x score / maxScore) / sum(weights), on a 0-100 scale.
export function weightedTotal(criteria: CriterionDef[], scores: Map<number, number>): number {
  const totalWeight = criteria.reduce((sum, c) => sum + c.weight, 0);
  if (totalWeight === 0) return 0;
  const weighted = criteria.reduce((sum, c) => sum + (c.weight * (scores.get(c.id) ?? 0)) / c.maxScore, 0);
  return (100 * weighted) / totalWeight;
}

export interface CriterionWithLabel extends CriterionDef {
  label: string;
}

export interface ScoreProblems {
  missing: string[]; // UC-008 alt. 3, AC-06
  outOfRange: { label: string; maxScore: number }[]; // AC-05, MSG-08
  unknown: number[]; // criterion ids that are not part of this rubric
}

// Rubric.validateScores() / Criterion.isScoreInRange() for one evaluation (CS-02 loop).
export function scoreProblems(criteria: CriterionWithLabel[], scores: Map<number, number>): ScoreProblems {
  const ids = new Set(criteria.map((c) => c.id));
  return {
    missing: criteria.filter((c) => !scores.has(c.id)).map((c) => c.label),
    outOfRange: criteria
      .filter((c) => scores.has(c.id) && !isScoreInRange(scores.get(c.id)!, c.maxScore))
      .map((c) => ({ label: c.label, maxScore: c.maxScore })),
    unknown: [...scores.keys()].filter((id) => !ids.has(id)),
  };
}

// Submission moves to Under Evaluation with the first saved evaluation and to Evaluated once every
// assigned evaluator has saved one (A5 Submission state diagram, CS-02).
export function submissionStatusAfterEvaluation(
  current: "SUBMITTED" | "UNDER_EVALUATION" | "EVALUATED",
  savedEvaluations: number,
  activeEvaluators: number,
): "UNDER_EVALUATION" | "EVALUATED" {
  if (current === "EVALUATED") return "EVALUATED"; // the state diagram never moves backwards
  return activeEvaluators > 0 && savedEvaluations >= activeEvaluators ? "EVALUATED" : "UNDER_EVALUATION";
}

export interface RankInput {
  submissionId: number;
  aggregateScore: number;
  submittedAt: Date;
}

export interface RankedEntry extends RankInput {
  rank: number;
}

// Leaderboard.applyTieRule(): sort by aggregate score DESC, then earlier submittedAt.
// Entries equal on both keys share a rank (standard competition ranking: 1, 2, 2, 4).
export function rankEntries(entries: RankInput[]): RankedEntry[] {
  const sorted = [...entries].sort(
    (a, b) => b.aggregateScore - a.aggregateScore || a.submittedAt.getTime() - b.submittedAt.getTime(),
  );
  const ranked: RankedEntry[] = [];
  sorted.forEach((entry, i) => {
    const prev = ranked[i - 1];
    const tied =
      prev !== undefined &&
      prev.aggregateScore === entry.aggregateScore &&
      prev.submittedAt.getTime() === entry.submittedAt.getTime();
    ranked.push({ ...entry, rank: tied ? prev.rank : i + 1 });
  });
  return ranked;
}

// CR-001 FR-061/FR-062: the top `count` ranked entries go through; anyone tied with the last one
// shortlisted goes through too, so the cut never separates equal results.
export function shortlistCut<T extends { rank: number }>(ranked: T[], count: number): T[] {
  if (count <= 0 || ranked.length === 0) return [];
  const sorted = [...ranked].sort((a, b) => a.rank - b.rank);
  const cutoffRank = sorted[Math.min(count, sorted.length) - 1].rank;
  return sorted.filter((e) => e.rank <= cutoffRank);
}

export function average(values: number[]): number {
  return values.length === 0 ? 0 : values.reduce((a, b) => a + b, 0) / values.length;
}
