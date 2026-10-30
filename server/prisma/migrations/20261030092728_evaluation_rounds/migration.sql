-- AlterEnum
ALTER TYPE "LeaderboardStatus" ADD VALUE 'SHORTLISTED';

-- DropIndex
DROP INDEX "evaluations_submissionId_evaluatorId_key";

-- DropIndex
DROP INDEX "leaderboards_challengeId_key";

-- AlterTable
ALTER TABLE "challenges" ADD COLUMN     "currentRound" INTEGER NOT NULL DEFAULT 1;

-- AlterTable
ALTER TABLE "evaluations" ADD COLUMN     "round" INTEGER NOT NULL DEFAULT 1;

-- AlterTable
ALTER TABLE "leaderboards" ADD COLUMN     "round" INTEGER NOT NULL DEFAULT 1;

-- AlterTable
ALTER TABLE "submissions" ADD COLUMN     "round" INTEGER NOT NULL DEFAULT 1;

-- CreateIndex
CREATE UNIQUE INDEX "evaluations_submissionId_evaluatorId_round_key" ON "evaluations"("submissionId", "evaluatorId", "round");

-- CreateIndex
CREATE UNIQUE INDEX "leaderboards_challengeId_round_key" ON "leaderboards"("challengeId", "round");

