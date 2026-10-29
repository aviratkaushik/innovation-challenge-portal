-- AlterTable
ALTER TABLE "teams" ADD COLUMN     "inviteCode" TEXT NOT NULL DEFAULT upper(substr(md5(random()::text), 1, 8));

-- CreateIndex
CREATE UNIQUE INDEX "teams_inviteCode_key" ON "teams"("inviteCode");

