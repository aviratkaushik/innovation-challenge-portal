// Registration and team rules (FR-021 to FR-030, BR-002 to BR-005). Pure functions - no database access.
import type { Challenge, SubmissionStatus } from "@prisma/client";

type ChallengeWindow = Pick<Challenge, "status" | "submissionDeadline">;

// Teams can form and change while the challenge is live and submissions are still open.
export function isTeamFormationOpen(ch: ChallengeWindow, now: Date): boolean {
  return (
    (ch.status === "PUBLISHED" || ch.status === "REGISTRATION_CLOSED") &&
    ch.submissionDeadline !== null &&
    now <= ch.submissionDeadline
  );
}

// Once a team has submitted its proposal, its membership is frozen.
export function isMembershipLocked(submissionStatus: SubmissionStatus | null | undefined): boolean {
  return submissionStatus != null && submissionStatus !== "DRAFT";
}

export interface TeamSizeStatus {
  memberCount: number;
  complete: boolean; // meets the minimum and maximum (BR-005)
  needed: number; // members still needed to reach the minimum
  full: boolean; // no more members can join
}

// FR-028, FR-030
export function teamSizeStatus(memberCount: number, ch: Pick<Challenge, "minTeamSize" | "maxTeamSize">): TeamSizeStatus {
  const min = ch.minTeamSize ?? 1;
  const max = ch.maxTeamSize ?? Infinity;
  return {
    memberCount,
    complete: memberCount >= min && memberCount <= max,
    needed: Math.max(0, min - memberCount),
    full: memberCount >= max,
  };
}

// When the leader leaves, leadership passes to the member who joined earliest.
export function nextLeader<T extends { userId: number; joinedAt: Date }>(members: T[], leavingUserId: number): T | null {
  const remaining = members.filter((m) => m.userId !== leavingUserId);
  remaining.sort((a, b) => a.joinedAt.getTime() - b.joinedAt.getTime() || a.userId - b.userId);
  return remaining[0] ?? null;
}

export const normalizeInviteCode = (code: string) => code.trim().toUpperCase();
