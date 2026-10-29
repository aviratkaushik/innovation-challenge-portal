// Results / Notification Module (A5 component) - IResultService (A7 Section 58.6).
// UC-011 Publish Results, FR-014, FR-048 (A7 Section 59.5 "Publication").
import { prisma } from "../lib/prisma.js";
import { audit } from "../lib/audit.js";
import { AppError } from "../lib/errors.js";
import { assertPublishable, getLeaderboard, markPublished } from "./leaderboardService.js";

export async function publishResults(adminId: number, challengeId: number) {
  const ch = await prisma.challenge.findUnique({ where: { id: challengeId } });
  if (!ch) throw new AppError("NOT_FOUND");

  await prisma.$transaction(async (tx) => {
    // Lock the challenge so two administrators cannot publish at once.
    await tx.$queryRaw`SELECT id FROM challenges WHERE id = ${challengeId} FOR UPDATE`;
    const lb = await assertPublishable(tx, challengeId); // NOT_RANKED, PROVISIONAL, stale, already published
    await markPublished(tx, lb.id);
    const { count } = await tx.challenge.updateMany({
      where: { id: challengeId, status: "UNDER_EVALUATION" },
      data: { status: "RESULTS_PUBLISHED" },
    });
    if (count === 0) throw new AppError("INVALID_TRANSITION", "Results can be published only while the challenge is under evaluation.");
    await audit(tx, adminId, "RESULTS_PUBLISHED", "Challenge", challengeId);
  });
  // TODO(I7): notifyResultsPublished(challengeId) (FR-053). A delivery failure must not undo publication.
  return getLeaderboard({ id: adminId, role: "ADMINISTRATOR" }, challengeId);
}
