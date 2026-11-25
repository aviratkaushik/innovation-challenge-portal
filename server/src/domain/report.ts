// Reporting rules (increment I7b: FR-055 to FR-059). Pure functions, no database access.
import type { ChallengeStatus } from "@prisma/client";

/** Percentage rounded to one decimal; null when there is nothing to divide by. */
export function percent(part: number, whole: number): number | null {
  return whole > 0 ? Math.round((part / whole) * 1000) / 10 : null;
}

export interface ScoreSummary {
  count: number;
  average: number | null;
  min: number | null;
  max: number | null;
}

/** Average, lowest and highest of a set of scores, rounded to two decimals. */
export function summarize(values: number[]): ScoreSummary {
  if (values.length === 0) return { count: 0, average: null, min: null, max: null };
  const r = (n: number) => Math.round(n * 100) / 100;
  return {
    count: values.length,
    average: r(values.reduce((a, b) => a + b, 0) / values.length),
    min: r(Math.min(...values)),
    max: r(Math.max(...values)),
  };
}

/** Counts items per key, keeping keys that have no items at zero. */
export function countBy<T, K extends string>(items: T[], key: (item: T) => K, keys: readonly K[] = []): Record<K, number> {
  const out = Object.fromEntries(keys.map((k) => [k, 0])) as Record<K, number>;
  for (const item of items) {
    const k = key(item);
    out[k] = (out[k] ?? 0) + 1;
  }
  return out;
}

/** "2026-11" for a date, in campus time (Asia/Kolkata), so late-evening activity lands in the right month. */
export function monthKey(d: Date): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata", year: "numeric", month: "2-digit" }).format(d);
}

/** The last `count` month keys up to and including the month of `now`, oldest first. */
export function recentMonths(now: Date, count: number): string[] {
  const [y, m] = monthKey(now).split("-").map(Number);
  return Array.from({ length: count }, (_, i) => {
    const total = y * 12 + (m - 1) - (count - 1 - i);
    return `${Math.floor(total / 12)}-${String((total % 12) + 1).padStart(2, "0")}`;
  });
}

// ---------- CSV export ----------

// A cell starting with one of these is run as a formula by spreadsheet programs (CSV injection),
// so it is prefixed with an apostrophe. Participant-entered text such as team names ends up in reports.
const FORMULA_START = /^[=+\-@\t\r]/;

export function csvCell(value: unknown): string {
  if (value === null || value === undefined) return "";
  let s = value instanceof Date ? value.toISOString() : String(value);
  if (typeof value === "string" && FORMULA_START.test(s)) s = `'${s}`;
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

export function toCsv(headers: string[], rows: unknown[][]): string {
  return [headers, ...rows].map((row) => row.map(csvCell).join(",")).join("\r\n") + "\r\n";
}

// ---------- FR-059 Administrative dashboard: what needs the administrator's attention ----------

export interface AttentionInput {
  status: ChallengeStatus;
  registrationDeadline: Date | null;
  submissionDeadline: Date | null;
  hasActiveRubric: boolean;
  evaluatorsAssigned: number;
  evaluationsPending: number; // in the current round, UNDER_EVALUATION only
  submissionsToEvaluate: number; // in the current round, UNDER_EVALUATION only
  leaderboardStatus: string | null; // current round
}

export interface AttentionItem {
  level: "action" | "info";
  message: string;
}

/** The next step the administrator should take on a challenge, or null when nothing is waiting. */
export function attentionFor(c: AttentionInput, now: Date): AttentionItem | null {
  const passed = (d: Date | null) => d !== null && d.getTime() <= now.getTime();
  const setupGaps = [!c.hasActiveRubric && "no active rubric", c.evaluatorsAssigned === 0 && "no evaluators assigned"].filter(Boolean);

  switch (c.status) {
    case "DRAFT":
      return { level: "info", message: "Draft: complete the details and publish." };
    case "PUBLISHED":
      if (passed(c.registrationDeadline)) return { level: "action", message: "Registration deadline has passed: close registration." };
      if (setupGaps.length) return { level: "action", message: `Before evaluation: ${setupGaps.join(" and ")}.` };
      return null;
    case "REGISTRATION_CLOSED":
      if (setupGaps.length) return { level: "action", message: `Before evaluation: ${setupGaps.join(" and ")}.` };
      if (passed(c.submissionDeadline)) return { level: "action", message: "Submission deadline has passed: start evaluation." };
      return null;
    case "UNDER_EVALUATION":
      if (c.submissionsToEvaluate === 0) return { level: "info", message: "No submitted proposals to evaluate." };
      if (c.evaluationsPending > 0) {
        const n = c.evaluationsPending;
        return { level: "info", message: `${n} evaluation${n === 1 ? "" : "s"} still pending.` };
      }
      if (c.leaderboardStatus === "RANKED") return { level: "action", message: "Leaderboard is final: shortlist or publish results." };
      return { level: "action", message: "All evaluations saved: generate the leaderboard." };
    case "RESULTS_PUBLISHED":
      return { level: "info", message: "Results published: mark the challenge complete to archive it." };
    default:
      return null;
  }
}

/** Upcoming deadline of a challenge within `days`, for the dashboard. */
export function upcomingDeadline(
  c: Pick<AttentionInput, "status" | "registrationDeadline" | "submissionDeadline">,
  now: Date,
  days: number,
): { kind: "registration" | "submission"; at: Date } | null {
  const within = (d: Date | null) => d !== null && d.getTime() > now.getTime() && d.getTime() - now.getTime() <= days * 86_400_000;
  if (c.status === "PUBLISHED" && within(c.registrationDeadline)) return { kind: "registration", at: c.registrationDeadline! };
  if ((c.status === "PUBLISHED" || c.status === "REGISTRATION_CLOSED") && within(c.submissionDeadline)) {
    return { kind: "submission", at: c.submissionDeadline! };
  }
  return null;
}

// Audit actions in plain words for the dashboard's recent activity list.
const ACTION_LABELS: Record<string, string> = {
  CHALLENGE_CREATED: "created challenge",
  CHALLENGE_UPDATED: "updated challenge",
  CHALLENGE_PUBLISHED: "published challenge",
  CHALLENGE_REGISTRATION_CLOSED: "closed registration",
  CHALLENGE_UNDER_EVALUATION: "started evaluation",
  CHALLENGE_COMPLETED: "completed and archived the challenge",
  CHALLENGE_CANCELLED: "cancelled challenge",
  RUBRIC_UPDATED: "updated the rubric",
  EVALUATORS_ASSIGNED: "assigned evaluators",
  REGISTERED: "registered",
  REGISTRATION_CANCELLED: "cancelled registration",
  TEAM_CREATED: "created a team",
  TEAM_JOINED: "joined a team",
  TEAM_LEFT: "left a team",
  TEAM_MEMBER_REMOVED: "removed a team member",
  TEAM_LEADER_CHANGED: "handed over team leadership",
  SUBMISSION_DRAFT_CREATED: "started a proposal",
  SUBMISSION_DRAFT_SAVED: "saved a proposal draft",
  SUBMISSION_SUBMITTED: "submitted a proposal",
  EVALUATION_SAVED: "saved an evaluation",
  RUBRIC_UNAVAILABLE_REPORTED: "was blocked by a missing rubric",
  LEADERBOARD_GENERATED: "generated the leaderboard",
  SHORTLISTED: "shortlisted teams",
  RESULTS_PUBLISHED: "published results",
  USER_CREATED: "added a user account",
  USER_ROLE_CHANGED: "changed a user's role",
  USER_DEACTIVATED: "deactivated a user account",
  USER_REACTIVATED: "reactivated a user account",
};

export function describeAction(action: string): string {
  return ACTION_LABELS[action] ?? action.toLowerCase().replace(/_/g, " ");
}
