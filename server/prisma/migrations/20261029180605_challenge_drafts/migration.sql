-- AlterTable
ALTER TABLE "challenges" ADD COLUMN     "cancellationReason" TEXT,
ALTER COLUMN "description" DROP NOT NULL,
ALTER COLUMN "category" DROP NOT NULL,
ALTER COLUMN "startDate" DROP NOT NULL,
ALTER COLUMN "endDate" DROP NOT NULL,
ALTER COLUMN "registrationDeadline" DROP NOT NULL,
ALTER COLUMN "submissionDeadline" DROP NOT NULL,
ALTER COLUMN "minTeamSize" DROP NOT NULL,
ALTER COLUMN "maxTeamSize" DROP NOT NULL;
