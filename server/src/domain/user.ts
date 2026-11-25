// UC-002 Manage Users and Roles (FR-004): rules an administrator's change must satisfy.
// Pure functions; userService loads the facts and applies the change.
import type { Role } from "@prisma/client";

export const ROLES = ["PARTICIPANT", "EVALUATOR", "ADMINISTRATOR", "MANAGEMENT"] as const satisfies readonly Role[];

// What the user is currently taking part in, counted over challenges that are not finished.
export interface Involvement {
  activeRegistrations: number; // as a participant
  activeAssignments: number; // as an evaluator
}

export interface UserChange {
  role?: Role;
  isActive?: boolean;
}

export type ChangeRefusal = { code: "SELF_CHANGE" | "USER_IN_USE"; message: string };

const SELF_MESSAGE = "You cannot change your own role or deactivate your own account.";

/**
 * Decides whether an administrator may apply `change` to `target`.
 * - Administrators cannot change or deactivate themselves, so at least one active administrator always remains.
 * - A user who is taking part in a running challenge keeps their role and stays active until it finishes,
 *   so registrations, teams and evaluation assignments never point at someone who can no longer act on them.
 */
export function checkUserChange(
  actorId: number,
  target: { id: number; role: Role; isActive: boolean },
  change: UserChange,
  involvement: Involvement,
): ChangeRefusal | null {
  const roleChanges = change.role !== undefined && change.role !== target.role;
  const deactivates = change.isActive === false && target.isActive;
  if (!roleChanges && !deactivates) return null;
  if (actorId === target.id) return { code: "SELF_CHANGE", message: SELF_MESSAGE };

  const reasons: string[] = [];
  if (target.role === "PARTICIPANT" && involvement.activeRegistrations > 0) {
    reasons.push(`registered for ${plural(involvement.activeRegistrations, "running challenge")}`);
  }
  if (target.role === "EVALUATOR" && involvement.activeAssignments > 0) {
    reasons.push(`assigned to evaluate ${plural(involvement.activeAssignments, "running challenge")}`);
  }
  if (reasons.length === 0) return null;
  const what = roleChanges ? "change this user's role" : "deactivate this user";
  return { code: "USER_IN_USE", message: `Cannot ${what}: they are ${reasons.join(" and ")}.` };
}

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;

// Only the ID that matches the role is kept (studentId for participants, staffId for evaluators).
export function idsForRole(role: Role, ids: { studentId?: string | null; staffId?: string | null }) {
  return {
    studentId: role === "PARTICIPANT" ? ids.studentId?.trim() || null : null,
    staffId: role === "EVALUATOR" ? ids.staffId?.trim() || null : null,
  };
}
