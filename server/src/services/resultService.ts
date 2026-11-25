// Results / Notification Module (A5 component) - IResultService (A7 Section 58.6).
// UC-011 Publish Results, FR-014, FR-048 (A7 Section 59.5 "Publication").
// CR-001: shortlist() moves the top N of the current round into the next round (FR-061, FR-062, BR-012);
// publishResults() makes the current round the final one (FR-065). Both notify the teams (FR-053, FR-064).
import { prisma } from "../lib/prisma.js";
import { audit } from "../lib/audit.js";
import { AppError } from "../lib/errors.js";
import { shortlistCut } from "../domain/scoring.js";
import { assertRankingFinal, getLeaderboard, markPublished } from "./leaderboardService.js";
import { evaluatorsOf, notifyUsers, participatingMembers } from "./notificationService.js";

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

    // INotificationService.notifyResultsPublished() (FR-053): every member of every participating team.
    const entries = await tx.leaderboardEntry.findMany({ where: { leaderboardId: lb.id }, select: { submissionId: true, rank: true, aggregateScore: true } });
    const bySubmission = new Map(entries.map((e) => [e.submissionId, e]));
    for (const team of await participatingMembers(tx, challengeId)) {
      const entry = bySubmission.get(team.submission.id);
      await notifyUsers(tx, team.userIds, {
        type: "RESULTS_PUBLISHED",
        title: `Results are out for ${ch.title}`,
        body: entry
          ? `${team.teamName} ranked #${entry.rank} of ${entries.length} with ${entry.aggregateScore.toFixed(2)} / 100. Evaluator feedback is in your Submission Workspace.`
          : `Your team reached round ${team.submission.round}. See the final ranking and your evaluator feedback.`,
        link: `/challenges/${challengeId}`,
        challengeId,
      });
    }
  });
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

    // CR-001 FR-064: tell every team in this round whether it went through; open the next round for judges.
    const inRound = new Set(entries.map((e) => e.submissionId));
    const through = new Set(ids);
    for (const team of await participatingMembers(tx, challengeId)) {
      if (!inRound.has(team.submission.id)) continue;
      const ok = through.has(team.submission.id);
      await notifyUsers(tx, team.userIds, {
        type: "SHORTLIST_RESULT",
        title: ok ? `${team.teamName} is shortlisted for round ${round + 1}` : `${team.teamName} was not shortlisted`,
        body: ok
          ? `Your proposal for ${ch.title} goes through to round ${round + 1}. The judges will evaluate it again.`
          : `Your proposal for ${ch.title} did not go beyond round ${round}. Thank you for taking part — feedback will be shared when results are published.`,
        link: `/challenges/${challengeId}/submission`,
        challengeId,
      });
    }
    await notifyUsers(tx, await evaluatorsOf(tx, challengeId), {
      type: "EVALUATION_OPEN",
      title: `Round ${round + 1} scoring is open for ${ch.title}`,
      body: `${ids.length} shortlisted proposal${ids.length === 1 ? " is" : "s are"} waiting for your evaluation.`,
      link: "/evaluator/submissions",
      challengeId,
    });
    return { shortlistedCount: ids.length, fromRound: round };
  });
  return { ...result, leaderboard: await getLeaderboard({ id: adminId, role: "ADMINISTRATOR" }, challengeId) };
}
