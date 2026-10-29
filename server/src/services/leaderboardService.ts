// Leaderboard Module (A5 component) - ILeaderboardService (A7 Section 58.6).
// UC-010 Generate Leaderboard, FR-045 to FR-047, BR-009. generateLeaderboard() follows CS-03 (A7 Section 59.5).
import type { Prisma, Role } from "@prisma/client";
import { prisma } from "../lib/prisma.js";
import { audit } from "../lib/audit.js";
import { AppError } from "../lib/errors.js";
import { average, rankEntries, weightedTotal } from "../domain/scoring.js";

const EVALUATED_STATES = ["SUBMITTED", "UNDER_EVALUATION", "EVALUATED"] as const;

// Challenge.checkAggregationAllowed(): scores are final only once evaluation has started.
const aggregationAllowed = (status: string) => status === "UNDER_EVALUATION";

const round2 = (n: number) => Math.round(n * 100) / 100;

/**
 * IEvaluationService.getValidEvaluations(): saved evaluations of submitted proposals, by evaluators who
 * are still assigned to the challenge, plus how many evaluations are still required.
 */
async function evaluationState(db: Prisma.TransactionClient, challengeId: number) {
  const [rubric, assignees, submissions] = await Promise.all([
    db.rubric.findUnique({ where: { challengeId }, include: { criteria: true } }),
    db.evaluationAssignment.findMany({ where: { challengeId, status: "ACTIVE" }, select: { evaluatorId: true } }),
    db.submission.findMany({
      where: { challengeId, status: { in: [...EVALUATED_STATES] } },
      select: {
        id: true,
        projectTitle: true,
        submittedAt: true,
        team: { select: { id: true, name: true } },
        evaluations: { where: { status: "SAVED" }, select: { evaluatorId: true, recordedAt: true, scores: true } },
      },
    }),
  ]);
  const active = new Set(assignees.map((a) => a.evaluatorId));
  const criteria = rubric?.criteria ?? [];

  const rows = submissions.map((s) => {
    const valid = s.evaluations.filter((e) => active.has(e.evaluatorId));
    return {
      ...s,
      valid,
      totals: valid.map((e) => weightedTotal(criteria, new Map(e.scores.map((sc) => [sc.criterionId, sc.score])))),
    };
  });
  const required = submissions.length * active.size;
  const saved = rows.reduce((n, r) => n + r.valid.length, 0);
  const latestEvaluation = rows
    .flatMap((r) => r.valid.map((e) => e.recordedAt?.getTime() ?? 0))
    .reduce((a, b) => Math.max(a, b), 0);
  return { rows, required, pending: Math.max(0, required - saved), evaluatorsAssigned: active.size, latestEvaluation };
}

// ---------- CS-03 LeaderboardService.generateLeaderboard() ----------

export async function generateLeaderboard(adminId: number, challengeId: number) {
  const ch = await prisma.challenge.findUnique({ where: { id: challengeId } });
  if (!ch) throw new AppError("NOT_FOUND");
  const existing = await prisma.leaderboard.findUnique({ where: { challengeId } });
  if (existing && (existing.status === "PUBLISHED" || existing.status === "ARCHIVED")) throw new AppError("ALREADY_PUBLISHED"); // MSG-12
  if (!aggregationAllowed(ch.status)) throw new AppError("AGGREGATION_NOT_ALLOWED");

  await prisma.$transaction(async (tx) => {
    const state = await evaluationState(tx, challengeId);
    const evaluated = state.rows.filter((r) => r.valid.length > 0);
    if (evaluated.length === 0) throw new AppError("NO_VALID_EVALUATIONS"); // UC-010 alt. 2, MSG-11

    // FR-045 aggregate = average weighted total of valid evaluations; BR-009 rank with the tie rule.
    const ranked = rankEntries(
      evaluated.map((r) => ({ submissionId: r.id, aggregateScore: round2(average(r.totals)), submittedAt: r.submittedAt ?? new Date(0) })),
    );

    const lb = await tx.leaderboard.upsert({
      where: { challengeId },
      create: { challengeId, status: "RANKED", provisional: state.pending > 0, generatedAt: new Date() },
      update: { status: "RANKED", provisional: state.pending > 0, generatedAt: new Date() },
    });
    await tx.leaderboardEntry.deleteMany({ where: { leaderboardId: lb.id } }); // replaces the previous entries
    await tx.leaderboardEntry.createMany({
      data: ranked.map((e) => ({ leaderboardId: lb.id, submissionId: e.submissionId, rank: e.rank, aggregateScore: e.aggregateScore })),
    });
    await audit(tx, adminId, "LEADERBOARD_GENERATED", "Challenge", challengeId, { provisional: state.pending > 0, entries: ranked.length });
  });
  return getLeaderboard({ id: adminId, role: "ADMINISTRATOR" }, challengeId);
}

// ---------- FR-047 Leaderboard Access ----------

export async function getLeaderboard(user: { id: number; role: Role }, challengeId: number) {
  const ch = await prisma.challenge.findUnique({ where: { id: challengeId }, select: { id: true, title: true, status: true } });
  if (!ch) throw new AppError("NOT_FOUND");
  const isStaff = user.role === "ADMINISTRATOR" || user.role === "MANAGEMENT";
  const lb = await prisma.leaderboard.findUnique({
    where: { challengeId },
    include: {
      entries: {
        orderBy: [{ rank: "asc" }, { id: "asc" }],
        include: { submission: { select: { id: true, projectTitle: true, submittedAt: true, team: { select: { id: true, name: true } } } } },
      },
    },
  });
  const published = lb?.status === "PUBLISHED" || lb?.status === "ARCHIVED";
  // Before publication only administrators and management may see rankings (FR-047, NFR-006).
  if (!isStaff && !published) throw new AppError("NOT_FOUND", "Results for this challenge have not been published yet.");

  const state = await evaluationState(prisma, challengeId);
  const savedBySubmission = new Map(state.rows.map((r) => [r.id, r.valid.length]));
  const myTeamIds =
    user.role === "PARTICIPANT"
      ? new Set(
          (await prisma.teamMembership.findMany({ where: { userId: user.id, status: "ACTIVE", team: { challengeId } }, select: { teamId: true } })).map(
            (m) => m.teamId,
          ),
        )
      : new Set<number>();

  const entries = (lb?.entries ?? []).map((e, _i, all) => ({
    rank: e.rank,
    aggregateScore: e.aggregateScore,
    submissionId: e.submission.id,
    projectTitle: e.submission.projectTitle,
    teamName: e.submission.team.name,
    submittedAt: e.submission.submittedAt,
    tied: all.some((o) => o !== e && o.aggregateScore === e.aggregateScore),
    evaluationsSaved: savedBySubmission.get(e.submission.id) ?? 0,
    isMine: myTeamIds.has(e.submission.team.id),
  }));

  const stale = Boolean(lb?.generatedAt && lb.status === "RANKED" && state.latestEvaluation > lb.generatedAt.getTime());
  return {
    challenge: ch,
    status: lb?.status ?? "NOT_GENERATED",
    provisional: lb?.provisional ?? true,
    generatedAt: lb?.generatedAt ?? null,
    evaluatorsAssigned: state.evaluatorsAssigned,
    ...(isStaff
      ? {
          requiredEvaluations: state.required,
          pendingEvaluations: state.pending,
          stale,
          canGenerate: aggregationAllowed(ch.status) && !published,
          canPublish: lb?.status === "RANKED" && !lb.provisional && state.pending === 0 && !stale,
        }
      : {}),
    entries,
  };
}

// ILeaderboardService.markPublished() - called by ResultService inside its transaction.
export function markPublished(tx: Prisma.TransactionClient, leaderboardId: number) {
  return tx.leaderboard.update({ where: { id: leaderboardId }, data: { status: "PUBLISHED" } });
}

// Re-checks, at publish time, that the ranking is final and still matches the saved evaluations.
export async function assertPublishable(tx: Prisma.TransactionClient, challengeId: number) {
  const lb = await tx.leaderboard.findUnique({ where: { challengeId } });
  if (!lb || lb.status === "NOT_GENERATED" || lb.status === "GENERATED") throw new AppError("NOT_RANKED");
  if (lb.status === "PUBLISHED" || lb.status === "ARCHIVED") throw new AppError("ALREADY_PUBLISHED");
  const state = await evaluationState(tx, challengeId);
  if (lb.provisional || state.pending > 0) {
    throw new AppError("PROVISIONAL", `Provisional: ${state.pending} required evaluation${state.pending === 1 ? " is" : "s are"} pending. Publish Results is disabled.`); // MSG-10
  }
  if (lb.generatedAt && state.latestEvaluation > lb.generatedAt.getTime()) throw new AppError("LEADERBOARD_STALE");
  return lb;
}
