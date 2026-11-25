// Thin wrapper over fetch. Errors from the API arrive as { code, message, details } (A7 Section 58.6).

export type Role = "PARTICIPANT" | "EVALUATOR" | "ADMINISTRATOR" | "MANAGEMENT";

export type ChallengeStatus =
  | "DRAFT"
  | "PUBLISHED"
  | "REGISTRATION_CLOSED"
  | "UNDER_EVALUATION"
  | "RESULTS_PUBLISHED"
  | "COMPLETED"
  | "CANCELLED";

export type ChallengeAction = "publish" | "closeRegistration" | "startEvaluation" | "complete" | "cancel";

export interface User {
  id: number;
  name: string;
  email: string;
  role: Role;
}

export interface ChallengeSummary {
  id: number;
  title: string;
  category: string | null;
  status: ChallengeStatus;
  registrationDeadline: string | null;
  submissionDeadline: string | null;
  minTeamSize: number | null;
  maxTeamSize: number | null;
}

export interface Criterion {
  id: number;
  label: string;
  weight: number;
  maxScore: number;
}

export interface ChallengeDetails extends ChallengeSummary {
  description: string | null;
  startDate: string | null;
  endDate: string | null;
  eligibilityCriteria: string | null;
  submissionRequirements: string | null;
  instructions: string | null;
  cancellationReason: string | null;
  rubric: { id: number; title: string; status: string; criteria: Criterion[] } | null;
  // Administrators only
  assignments?: { id: number; evaluator: { id: number; name: string; email: string } }[];
  availableActions: ChallengeAction[];
}

export interface TeamSize {
  memberCount: number;
  complete: boolean;
  needed: number;
  full: boolean;
}

// GET /challenges/:id/me - the participant's registration and team (UI-02)
export interface MyParticipation {
  registration: { status: string; registeredAt: string } | null;
  registrationOpen: boolean;
  teamFormationOpen: boolean;
  team: {
    id: number;
    name: string;
    inviteCode: string;
    isLeader: boolean;
    leaderId: number;
    members: { id: number; name: string; email: string; role: "LEADER" | "MEMBER"; joinedAt: string }[];
    size: TeamSize;
    locked: boolean;
    submissionStatus: string | null;
  } | null;
}

// GET /challenges/:id/participants - administrator view
export interface Participants {
  registrations: { id: number; name: string; email: string; registeredAt: string; inTeam: boolean }[];
  teams: {
    id: number;
    name: string;
    leaderId: number;
    members: { id: number; name: string }[];
    size: TeamSize;
    submissionStatus: string | null;
  }[];
}

export type SubmissionStatus = "DRAFT" | "SUBMITTED" | "UNDER_EVALUATION" | "EVALUATED";

export interface SubmissionFields {
  projectTitle: string;
  problemStatement: string | null;
  proposedSolution: string | null;
  proposalLink: string | null;
  presentationLink: string | null;
  sourceCodeLink: string | null;
}

export interface Submission extends SubmissionFields {
  id: number;
  teamId: number;
  challengeId: number;
  status: SubmissionStatus;
  submittedAt: string | null;
  updatedAt: string;
}

// GET /challenges/:id/submission - UI-03 Submission Workspace
export interface Workspace {
  challenge: {
    id: number;
    title: string;
    status: ChallengeStatus;
    submissionDeadline: string | null;
    minTeamSize: number | null;
    maxTeamSize: number | null;
    submissionRequirements: string | null;
    currentRound: number;
  };
  team: { id: number; name: string; size: TeamSize } | null;
  eligibility: { registered: boolean; teamMember: boolean; teamSizeValid: boolean; teamId: number | null };
  submissionOpen: boolean;
  canEdit: boolean;
  submission: Submission | null;
  missingFields: string[];
  feedback: TeamFeedback[] | null; // after results are published
  shortlist: { currentRound: number; reachedRound: number; shortlisted: boolean } | null; // CR-001 FR-064
}

export interface TeamFeedback {
  round: number;
  evaluator: string;
  comments: string | null;
  scores: { label: string; maxScore: number; score: number | null }[];
  total: number;
}

// GET /evaluator/submissions - UI-05 Assigned Submissions
export interface AssignedChallenge {
  challenge: { id: number; title: string; status: ChallengeStatus; currentRound: number; evaluationOpen: boolean };
  submissions: {
    id: number;
    projectTitle: string;
    teamName: string;
    status: SubmissionStatus;
    submittedAt: string;
    myEvaluation: { recordedAt: string; total: number } | null;
  }[];
}

// GET /submissions/:id/evaluation - UI-06 Evaluation Form
export interface EvaluationForm {
  submission: SubmissionFields & { id: number; status: SubmissionStatus; submittedAt: string; teamName: string };
  challenge: { id: number; title: string; status: ChallengeStatus };
  round: number;
  rubric: { title: string; criteria: Criterion[] } | null;
  canEvaluate: boolean;
  closedReason: string | null;
  myEvaluation: { id: number; comments: string | null; recordedAt: string; scores: Record<string, number>; total: number } | null;
}

export type LeaderboardStatus = "NOT_GENERATED" | "GENERATED" | "RANKED" | "SHORTLISTED" | "PUBLISHED" | "ARCHIVED";

// GET /challenges/:id/leaderboard - UI-07 (staff fields only for administrators and management)
export interface Leaderboard {
  challenge: { id: number; title: string; status: ChallengeStatus };
  round: number;
  currentRound: number;
  status: LeaderboardStatus;
  provisional: boolean;
  generatedAt: string | null;
  evaluatorsAssigned: number;
  requiredEvaluations?: number;
  pendingEvaluations?: number;
  stale?: boolean;
  canGenerate?: boolean;
  canPublish?: boolean;
  canShortlist?: boolean;
  rounds?: { round: number; status: LeaderboardStatus }[];
  entries: {
    rank: number;
    aggregateScore: number;
    submissionId: number;
    projectTitle: string;
    teamName: string;
    submittedAt: string;
    tied: boolean;
    evaluationsSaved: number;
    advanced: boolean; // shortlisted into a later round
    isMine: boolean;
  }[];
}

// GET /submissions/:id/evaluations - administrators
export interface EvaluationList {
  assigned: number;
  roundReached: number;
  criteria: Criterion[];
  evaluations: {
    round: number;
    evaluator: { id: number; name: string };
    recordedAt: string;
    comments: string | null;
    scores: Record<string, number>;
    total: number;
  }[];
}

// GET /notifications - increment I7
export interface NotificationItem {
  id: number;
  type: string;
  title: string;
  body: string;
  link: string | null;
  readAt: string | null;
  createdAt: string;
}

export interface NotificationList {
  items: NotificationItem[];
  unreadCount: number;
}

// GET /submissions/:id
export interface SubmissionView extends Submission {
  team: { id: number; name: string; members: { id: number; name: string }[] };
  challenge: { id: number; title: string; submissionDeadline: string | null };
}

export class ApiError extends Error {
  constructor(
    readonly code: string,
    message: string,
    readonly details?: unknown,
  ) {
    super(message);
  }
}

export async function api<T>(path: string, options: RequestInit = {}): Promise<T> {
  const res = await fetch(`/api${path}`, {
    credentials: "include",
    headers: { "Content-Type": "application/json" },
    ...options,
  });
  if (res.status === 204) return undefined as T;
  const body = await res.json().catch(() => ({}));
  if (!res.ok) throw new ApiError(body.code ?? "ERROR", body.message ?? "Request failed.", body.details);
  return body as T;
}

export const send = <T>(method: "POST" | "PUT" | "PATCH" | "DELETE", path: string, body?: unknown) =>
  api<T>(path, { method, body: body === undefined ? undefined : JSON.stringify(body) });

// Turns an error into the lines to show the user (server "details" lists every problem when there are several).
export function errorLines(err: unknown): string[] {
  if (err instanceof ApiError) {
    if (Array.isArray(err.details) && err.details.every((d) => typeof d === "string")) return err.details;
    if (err.details && typeof err.details === "object") {
      return Object.entries(err.details as Record<string, string[]>).map(([field, msgs]) => `${field}: ${msgs.join(", ")}`);
    }
    return [err.message];
  }
  return ["Could not reach the server."];
}

// ---------- Reports and dashboard (increment I7b, FR-055 to FR-059) ----------

export interface ScoreSummary {
  count?: number;
  average: number | null;
  min: number | null;
  max: number | null;
}

export interface ChallengeReport {
  challenge: { id: number; title: string; category: string | null; status: ChallengeStatus; currentRound: number; minTeamSize: number | null; maxTeamSize: number | null };
  generatedAt: string;
  participation: {
    registrations: { active: number; cancelled: number };
    participantsInTeams: number;
    participantsWithoutTeam: number;
    teams: { total: number; withinSizeRule: number };
    teamSizes: { size: number; teams: number }[];
    teamRows: { name: string; leader: string | null; members: string[]; size: number; sizeOk: boolean; submissionStatus: SubmissionStatus | null; createdAt: string }[];
    participants: { name: string; email: string; studentId: string | null; registeredAt: string; team: string | null }[];
  };
  submissions: {
    teams: number;
    notStarted: number;
    byStatus: Record<SubmissionStatus, number>;
    submitted: number;
    submissionRate: number | null;
    shortlisted: number | null;
    rows: {
      teamName: string;
      submissionId: number | null;
      projectTitle: string | null;
      status: SubmissionStatus | null;
      round: number | null;
      submittedAt: string | null;
      lastUpdated: string | null;
      links: { proposal: boolean; presentation: boolean; sourceCode: boolean };
    }[];
  };
  evaluation: {
    round: number;
    rounds: number[];
    rubric: { title: string; status: string } | null;
    evaluatorsAssigned: number;
    submissions: number;
    required: number;
    saved: number;
    pending: number;
    completion: number | null;
    scores: ScoreSummary;
    byEvaluator: ({ name: string; saved: number; pending: number } & ScoreSummary)[];
    bySubmission: ({ teamName: string; projectTitle: string; saved: number; required: number } & ScoreSummary)[];
    byCriterion: { label: string; weight: number; maxScore: number; average: number | null; averagePercent: number | null }[];
  };
}

export interface ActivityReport {
  generatedAt: string;
  totals: {
    challenges: number;
    drafts: number;
    running: number;
    finished: number;
    cancelled: number;
    participants: number;
    registrations: number;
    teams: number;
    submitted: number;
    submissionRate: number | null;
    evaluationsSaved: number;
  };
  byStatus: Record<ChallengeStatus, number>;
  byCategory: { category: string; challenges: number; registrations: number; teams: number; submitted: number }[];
  monthly: { month: string; registrations: number; submissions: number }[];
  challenges: {
    id: number;
    title: string;
    category: string;
    status: ChallengeStatus;
    registrations: number;
    teams: number;
    submitted: number;
    submissionRate: number | null;
    rounds: number;
    winners: { team: string; project: string; score: number }[];
  }[];
}

export interface AdminDashboard {
  generatedAt: string;
  counts: Record<ChallengeStatus, number>;
  attention: { challengeId: number; title: string; status: ChallengeStatus; level: "action" | "info"; message: string }[];
  deadlines: { challengeId: number; title: string; kind: "registration" | "submission"; at: string }[];
  active: {
    id: number;
    title: string;
    status: ChallengeStatus;
    registrations: number;
    teams: number;
    submitted: number;
    evaluation: { round: number; saved: number; required: number } | null;
  }[];
  recentActivity: { id: number; who: string; role: Role | null; what: string; challenge: { id: number; title: string } | null; at: string }[];
}

// ---------- Users and roles (UC-002, FR-004) ----------

export interface ManagedUser extends User {
  studentId: string | null;
  staffId: string | null;
  isActive: boolean;
  createdAt: string;
  activeRegistrations: number; // in running challenges
  activeAssignments: number;
}
