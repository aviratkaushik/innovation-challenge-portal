// Challenge rules (A6 Figure 1: isSubmissionOpen(), teamSizeAllowed()). Pure functions - no database access.
import type { Challenge } from "@prisma/client";

type ChallengeDates = Pick<Challenge, "status" | "registrationDeadline" | "submissionDeadline">;

// BR-002, BR-003, BR-010
export function isRegistrationOpen(ch: ChallengeDates, now: Date): boolean {
  return ch.status === "PUBLISHED" && now <= ch.registrationDeadline;
}

// BR-007, BR-010. An authorized extension simply moves submissionDeadline (FR-037).
export function isSubmissionOpen(ch: ChallengeDates, now: Date): boolean {
  return (ch.status === "PUBLISHED" || ch.status === "REGISTRATION_CLOSED") && now <= ch.submissionDeadline;
}

// BR-005
export function teamSizeAllowed(ch: Pick<Challenge, "minTeamSize" | "maxTeamSize">, memberCount: number): boolean {
  return memberCount >= ch.minTeamSize && memberCount <= ch.maxTeamSize;
}
