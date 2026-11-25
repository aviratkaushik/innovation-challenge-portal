// Notification rules (increment I7). Pure functions - no database access.

// FR-051: a deadline reminder is due once the deadline is within the reminder window and still ahead.
export const REMINDER_WINDOW_HOURS = 48;

export function reminderDue(deadline: Date | null, now: Date, windowHours = REMINDER_WINDOW_HOURS): boolean {
  if (!deadline) return false;
  const msLeft = deadline.getTime() - now.getTime();
  return msLeft > 0 && msLeft <= windowHours * 60 * 60 * 1000;
}

// FR-052: only changes that matter to participants are announced.
const LABELS: Record<string, string> = {
  title: "Title",
  description: "Description",
  category: "Category",
  eligibilityCriteria: "Eligibility criteria",
  submissionRequirements: "Submission requirements",
  instructions: "Instructions",
  startDate: "Start date",
  endDate: "End date",
  registrationDeadline: "Registration deadline",
  submissionDeadline: "Submission deadline",
  minTeamSize: "Minimum team size",
  maxTeamSize: "Maximum team size",
};

export function changedFieldLabels(before: Record<string, unknown>, after: Record<string, unknown>): string[] {
  const same = (a: unknown, b: unknown) =>
    a instanceof Date && b instanceof Date ? a.getTime() === b.getTime() : (a ?? null) === (b ?? null);
  return Object.keys(after)
    .filter((k) => k in LABELS && !same(before[k], after[k]))
    .map((k) => LABELS[k]);
}

// Each user gets one copy of a deduplicated notification (e.g. one reminder per deadline).
export const dedupeKeyFor = (key: string | undefined, userId: number) => (key ? `${key}:${userId}` : null);
