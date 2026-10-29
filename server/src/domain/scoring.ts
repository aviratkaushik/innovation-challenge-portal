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

export function average(values: number[]): number {
  return values.length === 0 ? 0 : values.reduce((a, b) => a + b, 0) / values.length;
}
