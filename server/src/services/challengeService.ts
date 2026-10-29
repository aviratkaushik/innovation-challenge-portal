// IChallengeQuery (A7 Section 58.6) - Challenge & Team Module. FR-016 to FR-020.
// TODO(I1/I2): create/edit/publish challenges (FR-006 to FR-015), registration (FR-021 to FR-025),
// teams (FR-026 to FR-030) and checkEligibility() used by CS-01.
import type { ChallengeStatus, Prisma, Role } from "@prisma/client";
import { prisma } from "../lib/prisma.js";
import { AppError } from "../lib/errors.js";

const STAFF_ROLES: Role[] = ["ADMINISTRATOR", "MANAGEMENT"];

export interface ChallengeFilters {
  q?: string;
  category?: string;
  status?: ChallengeStatus;
}

export async function listChallenges(role: Role, filters: ChallengeFilters) {
  const where: Prisma.ChallengeWhereInput = {
    category: filters.category,
    status: filters.status,
    // Participants and evaluators never see drafts (FR-016, NFR-006).
    ...(STAFF_ROLES.includes(role) ? {} : { NOT: { status: "DRAFT" } }),
    ...(filters.q
      ? {
          OR: [
            { title: { contains: filters.q, mode: "insensitive" } },
            { description: { contains: filters.q, mode: "insensitive" } },
          ],
        }
      : {}),
  };
  return prisma.challenge.findMany({
    where,
    orderBy: { submissionDeadline: "asc" },
    select: {
      id: true,
      title: true,
      category: true,
      status: true,
      registrationDeadline: true,
      submissionDeadline: true,
      minTeamSize: true,
      maxTeamSize: true,
    },
  });
}

export async function getChallenge(id: number, role: Role) {
  const challenge = await prisma.challenge.findUnique({
    where: { id },
    include: { rubric: { include: { criteria: true } } },
  });
  if (!challenge || (challenge.status === "DRAFT" && !STAFF_ROLES.includes(role))) {
    throw new AppError("NOT_FOUND");
  }
  return challenge;
}
