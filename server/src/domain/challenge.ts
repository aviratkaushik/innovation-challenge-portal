// Challenge rules (A6 Figure 1: isSubmissionOpen(), teamSizeAllowed()) and the challenge lifecycle (SRS Section 17).
// Pure functions - no database access.
import type { Challenge, ChallengeStatus } from "@prisma/client";

type ChallengeDates = Pick<Challenge, "status" | "registrationDeadline" | "submissionDeadline">;

// BR-002, BR-003, BR-010
export function isRegistrationOpen(ch: ChallengeDates, now: Date): boolean {
  return ch.status === "PUBLISHED" && ch.registrationDeadline !== null && now <= ch.registrationDeadline;
}

// BR-007, BR-010. An authorized extension simply moves submissionDeadline (FR-037).
export function isSubmissionOpen(ch: ChallengeDates, now: Date): boolean {
  return (
    (ch.status === "PUBLISHED" || ch.status === "REGISTRATION_CLOSED") &&
    ch.submissionDeadline !== null &&
    now <= ch.submissionDeadline
  );
}

// BR-005
export function teamSizeAllowed(ch: Pick<Challenge, "minTeamSize" | "maxTeamSize">, memberCount: number): boolean {
  return ch.minTeamSize !== null && ch.maxTeamSize !== null && memberCount >= ch.minTeamSize && memberCount <= ch.maxTeamSize;
}

// ---------- Lifecycle (FR-010, FR-013, FR-015) ----------

export type ChallengeAction = "publish" | "closeRegistration" | "startEvaluation" | "complete" | "cancel";

const ACTION_TRANSITIONS: Record<ChallengeAction, { from: ChallengeStatus[]; to: ChallengeStatus }> = {
  publish: { from: ["DRAFT"], to: "PUBLISHED" },
  closeRegistration: { from: ["PUBLISHED"], to: "REGISTRATION_CLOSED" },
  startEvaluation: { from: ["PUBLISHED", "REGISTRATION_CLOSED"], to: "UNDER_EVALUATION" },
  // RESULTS_PUBLISHED is reached through "Publish Results" in increment I5 (FR-014, FR-048).
  complete: { from: ["RESULTS_PUBLISHED"], to: "COMPLETED" },
  cancel: { from: ["DRAFT", "PUBLISHED", "REGISTRATION_CLOSED", "UNDER_EVALUATION"], to: "CANCELLED" },
};

// Returns the new status, or null when the action is not allowed from the current status.
export function nextStatus(current: ChallengeStatus, action: ChallengeAction): ChallengeStatus | null {
  const t = ACTION_TRANSITIONS[action];
  return t.from.includes(current) ? t.to : null;
}

export function availableActions(current: ChallengeStatus): ChallengeAction[] {
  return (Object.keys(ACTION_TRANSITIONS) as ChallengeAction[]).filter((a) => nextStatus(current, a) !== null);
}

// ---------- Configuration checks (FR-007, FR-010) ----------

export type ChallengeConfig = Pick<
  Challenge,
  | "title"
  | "description"
  | "category"
  | "startDate"
  | "endDate"
  | "registrationDeadline"
  | "submissionDeadline"
  | "minTeamSize"
  | "maxTeamSize"
>;

const REQUIRED_TO_PUBLISH: [keyof ChallengeConfig, string][] = [
  ["title", "Title"],
  ["description", "Description"],
  ["category", "Category"],
  ["startDate", "Start date"],
  ["endDate", "End date"],
  ["registrationDeadline", "Registration deadline"],
  ["submissionDeadline", "Submission deadline"],
  ["minTeamSize", "Minimum team size"],
  ["maxTeamSize", "Maximum team size"],
];

// Consistency rules that apply whenever the values are present (drafts included).
export function configProblems(c: Partial<ChallengeConfig>): string[] {
  const problems: string[] = [];
  const before = (a: Date | null | undefined, b: Date | null | undefined) => !a || !b || a <= b;
  if (!before(c.startDate, c.endDate)) problems.push("End date must be after the start date.");
  if (!before(c.registrationDeadline, c.submissionDeadline)) {
    problems.push("Submission deadline must be on or after the registration deadline.");
  }
  if (!before(c.submissionDeadline, c.endDate)) problems.push("Submission deadline must be on or before the end date.");
  if (c.minTeamSize != null && c.minTeamSize < 1) problems.push("Minimum team size must be at least 1.");
  if (c.minTeamSize != null && c.maxTeamSize != null && c.maxTeamSize < c.minTeamSize) {
    problems.push("Maximum team size must be at least the minimum team size.");
  }
  return problems;
}

// FR-010: a challenge can be published only once it is fully configured.
export function publishProblems(c: ChallengeConfig, criteriaCount: number, now: Date): string[] {
  const missing = REQUIRED_TO_PUBLISH.filter(([key]) => {
    const v = c[key];
    return v === null || v === undefined || (typeof v === "string" && v.trim() === "");
  }).map(([, label]) => `${label} is required.`);
  const problems = [...missing, ...configProblems(c)];
  if (c.registrationDeadline && c.registrationDeadline <= now) problems.push("Registration deadline must be in the future.");
  if (criteriaCount === 0) problems.push("Add at least one evaluation criterion to the rubric.");
  return problems;
}

// ---------- What may be edited in each status (FR-009) ----------

const TEXT_FIELDS = ["title", "description", "category", "eligibilityCriteria", "submissionRequirements", "instructions"] as const;
const DATE_FIELDS = ["startDate", "endDate", "registrationDeadline", "submissionDeadline"] as const;
const SIZE_FIELDS = ["minTeamSize", "maxTeamSize"] as const;

export type EditableField = (typeof TEXT_FIELDS)[number] | (typeof DATE_FIELDS)[number] | (typeof SIZE_FIELDS)[number];
export type ChallengePatch = Partial<Pick<Challenge, EditableField>>;

const LABELS: Record<EditableField, string> = {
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

/**
 * Returns why a patch is not allowed for a challenge in its current status (empty list = allowed).
 * - DRAFT: anything.
 * - PUBLISHED / REGISTRATION_CLOSED: text; deadlines may only be extended (FR-037); team size is locked
 *   because teams may already have formed.
 * - UNDER_EVALUATION: text only.
 * - RESULTS_PUBLISHED / COMPLETED / CANCELLED: nothing.
 */
export function editProblems(current: Pick<Challenge, "status" | EditableField>, patch: ChallengePatch): string[] {
  const changed = (Object.keys(patch) as EditableField[]).filter((k) => !sameValue(current[k], patch[k]));
  if (changed.length === 0 || current.status === "DRAFT") return [];

  if (["RESULTS_PUBLISHED", "COMPLETED", "CANCELLED"].includes(current.status)) {
    return [`A challenge that is ${current.status.toLowerCase().replace("_", " ")} can no longer be edited.`];
  }

  const problems: string[] = [];
  for (const field of changed) {
    if ((TEXT_FIELDS as readonly string[]).includes(field)) continue;
    if ((SIZE_FIELDS as readonly string[]).includes(field)) {
      problems.push(`${LABELS[field]} cannot change after the challenge is published.`);
      continue;
    }
    // Date fields
    if (current.status === "UNDER_EVALUATION") {
      problems.push(`${LABELS[field]} cannot change once evaluation has started.`);
      continue;
    }
    const before = current[field] as Date | null;
    const after = patch[field] instanceof Date ? (patch[field] as Date) : null;
    if (!after || (before && after < before)) problems.push(`${LABELS[field]} can only be extended after publishing.`);
  }
  return problems;
}

function sameValue(a: unknown, b: unknown): boolean {
  if (a instanceof Date && b instanceof Date) return a.getTime() === b.getTime();
  return (a ?? null) === (b ?? null);
}

// ---------- Rubric (FR-012) ----------

export interface CriterionInput {
  label: string;
  weight: number;
  maxScore: number;
}

// The rubric can change until evaluation starts, so scores always refer to the final criteria.
export function canEditRubric(status: ChallengeStatus): boolean {
  return status === "DRAFT" || status === "PUBLISHED" || status === "REGISTRATION_CLOSED";
}

export function rubricProblems(criteria: CriterionInput[]): string[] {
  const problems: string[] = [];
  if (criteria.length === 0) problems.push("Add at least one criterion.");
  const labels = criteria.map((c) => c.label.trim().toLowerCase());
  if (labels.some((l) => l === "")) problems.push("Every criterion needs a name.");
  if (new Set(labels).size !== labels.length) problems.push("Criterion names must be unique.");
  if (criteria.some((c) => !(c.weight > 0))) problems.push("Every weight must be greater than 0.");
  if (criteria.some((c) => !Number.isInteger(c.maxScore) || c.maxScore < 1 || c.maxScore > 100)) {
    problems.push("Maximum score must be a whole number from 1 to 100.");
  }
  return problems;
}

// Judges can be changed until results are published.
export function canEditEvaluators(status: ChallengeStatus): boolean {
  return ["DRAFT", "PUBLISHED", "REGISTRATION_CLOSED", "UNDER_EVALUATION"].includes(status);
}
