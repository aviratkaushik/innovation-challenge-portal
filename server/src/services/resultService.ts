// Results / Notification Module (A5 component) - IResultService (A7 Section 58.6).
// UC-011 Publish Results, FR-014, FR-048 (A7 Section 59.5 "Publication").
// CR-001: shortlist() moves the top N of the current round into the next round (FR-061, FR-062, BR-012);
// publishResults() makes the current round the final one (FR-065).
import { prisma } from "../lib/prisma.js";
import { audit } from "../lib/audit.js";
import { AppError } from "../lib/errors.js";
import { shortlistCut } from "../domain/scoring.js";
import { assertRankingFinal, getLeaderboard, markPublished } from "./leaderboardService.js";

// Locks the challenge so publishing and shortlisting cannot run at the same time, then returns it.
async function lockChallenge(tx: Parameters<Parameters<typeof prisma.$transaction>[0]>[0], challengeId: number) {
  await tx.$queryRaw`SELECT id FROM challenges WHERE id = ${challengeId} FOR UPDATE`;
  const ch = await tx.challenge.findUnique({ where: { id: challengeId } });
  if (!ch) throw new AppError("NOT_FOUND");
  return ch;
}

export async function publishResults(adminId: number, challengeId: number) {
  await prisma.$transaction(async (tx) => {
    const ch = await lockChallenge(tx, challengeId);
    // Ranking checks first, so a second publish gets MSG-12 rather than a generic status error.
    const lb = await assertRankingFinal(tx, challengeId, ch.currentRound); // NOT_RANKED, PROVISIONAL, stale, already published
    if (ch.status !== "UNDER_EVALUATION") {
      throw new AppError("INVALID_TRANSITION", "Results can be published only while the challenge is under evaluation.");
    }
    await markPublished(tx, lb.id);
    await tx.challenge.update({ where: { id: challengeId }, data: { status: "RESULTS_PUBLISHED" } });
    await audit(tx, adminId, "RESULTS_PUBLISHED", "Challenge", challengeId, { round: ch.currentRound });
  });
  // TODO(I7): notifyResultsPublished(challengeId) (FR-053). A delivery failure must not undo publication.
  return getLeaderboard({ id: adminId, role: "ADMINISTRATOR" }, challengeId);
}

export async function shortlist(adminId: number, challengeId: number, count: number) {
  const result = await prisma.$transaction(async (tx) => {
    const ch = await lockChallenge(tx, challengeId);
    if (ch.status !== "UNDER_EVALUATION") throw new AppError("INVALID_TRANSITION", "Shortlisting is possible only while the challenge is under evaluation.");
    const round = ch.currentRound;
    const lb = await assertRankingFinal(tx, challengeId, round); // BR-012

    const entries = await tx.leaderboardEntry.findMany({ where: { leaderboardId: lb.id }, select: { submissionId: true, rank: true } });
    if (count < 1 || count >= entries.length) {
      throw new AppError("VALIDATION_ERROR", `Shortlist between 1 and ${entries.length - 1} of the ${entries.length} ranked proposals.`);
    }
    const selected = shortlistCut(entries, count); // FR-062: ties at the cut-off go through together
    if (selected.length === entries.length) {
      throw new AppError("VALIDATION_ERROR", "Everyone is tied at that cut-off, so nobody would be left out. Choose a smaller number.");
    }

    const ids = selected.map((e) => e.submissionId);
    // Shortlisted proposals enter the next round and await its evaluation (Evaluated → Submitted).
    await tx.submission.updateMany({ where: { id: { in: ids } }, data: { round: round + 1, status: "SUBMITTED" } });
    await tx.leaderboard.update({ where: { id: lb.id }, data: { status: "SHORTLISTED" } });
    await tx.challenge.update({ where: { id: challengeId }, data: { currentRound: round + 1 } });
    await audit(tx, adminId, "SHORTLISTED", "Challenge", challengeId, { fromRound: round, requested: count, submissionIds: ids });
    return { shortlistedCount: ids.length, fromRound: round };
  });
  // TODO(I7): notify teams whether they were shortlisted (FR-064 is met in the workspace today).
  return { ...result, leaderboard: await getLeaderboard({ id: adminId, role: "ADMINISTRATOR" }, challengeId) };
}
