// Error codes and HTTP mapping from A7 Section 58.6. Default messages come from MSG-01 to MSG-13.

const HTTP_STATUS = {
  VALIDATION_ERROR: 400,
  UNAUTHENTICATED: 401,
  INVALID_CREDENTIALS: 401,
  FORBIDDEN: 403,
  NOT_ASSIGNED: 403,
  NOT_ELIGIBLE: 403,
  NOT_REGISTERED: 403,
  NOT_TEAM_LEADER: 403,
  NOT_FOUND: 404,
  INVALID_INVITE: 404,
  REGISTRATION_CLOSED: 409,
  ALREADY_REGISTERED: 409,
  TEAM_FORMATION_CLOSED: 409,
  ALREADY_IN_TEAM: 409,
  TEAM_FULL: 409,
  TEAM_NAME_TAKEN: 409,
  TEAM_LOCKED: 409,
  DEADLINE_PASSED: 409,
  NOT_EDITABLE: 409,
  INVALID_TRANSITION: 409,
  NOT_AVAILABLE: 409,
  RUBRIC_UNAVAILABLE: 409,
  AGGREGATION_NOT_ALLOWED: 409,
  ALREADY_PUBLISHED: 409,
  NOT_GENERATED: 409,
  NOT_RANKED: 409,
  PROVISIONAL: 409,
  LEADERBOARD_STALE: 409,
  SELF_CHANGE: 409,
  USER_IN_USE: 409,
  EMAIL_TAKEN: 409,
  INVALID_CONFIGURATION: 422,
  INVALID_LINKS: 422,
  MISSING_FIELDS: 422,
  SCORE_MISSING: 422,
  SCORE_OUT_OF_RANGE: 422,
  NO_VALID_EVALUATIONS: 422,
  DATA_ACCESS_ERROR: 500,
  NOT_IMPLEMENTED: 501,
} as const;

export type ErrorCode = keyof typeof HTTP_STATUS;

const DEFAULT_MESSAGE: Partial<Record<ErrorCode, string>> = {
  UNAUTHENTICATED: "Please log in to continue.",
  INVALID_CREDENTIALS: "Invalid email or password.", // FR-002: does not reveal which part was wrong
  FORBIDDEN: "You do not have permission to perform this action.", // MSG-13
  NOT_ASSIGNED: "You are not assigned to evaluate this challenge.", // MSG-06
  NOT_AVAILABLE: "This submission is not available for evaluation.",
  RUBRIC_UNAVAILABLE: "The evaluation rubric is not available. The administrator has been notified.", // MSG-07
  NO_VALID_EVALUATIONS: "No valid evaluations found. A ranked leaderboard cannot be generated.", // MSG-11
  ALREADY_PUBLISHED: "Results are published. The leaderboard can no longer be regenerated.", // MSG-12
  AGGREGATION_NOT_ALLOWED: "The leaderboard can be generated only while the challenge is under evaluation.",
  NOT_GENERATED: "Generate the leaderboard first.",
  NOT_RANKED: "Generate the leaderboard first.",
  LEADERBOARD_STALE: "Evaluations have changed since the leaderboard was generated. Generate it again before publishing.",
  NOT_FOUND: "The requested item was not found.",
  NOT_REGISTERED: "You need to register for this challenge first.",
  NOT_EDITABLE: "This item can no longer be edited.",
  INVALID_LINKS: "Enter a valid link starting with https://.", // MSG-02
  DEADLINE_PASSED: "The submission deadline has passed. Submission is closed.", // MSG-03
  NOT_ELIGIBLE: "Your team does not meet the team rules.", // MSG-04
  NOT_TEAM_LEADER: "Only the team leader can do this.",
  INVALID_INVITE: "That invite code does not match any team in this challenge.",
  REGISTRATION_CLOSED: "Registration for this challenge is closed.",
  ALREADY_REGISTERED: "You are already registered for this challenge.",
  TEAM_FORMATION_CLOSED: "Teams can no longer be changed for this challenge.",
  ALREADY_IN_TEAM: "You are already in a team for this challenge. Leave it first.",
  TEAM_NAME_TAKEN: "Another team in this challenge already uses that name.",
  TEAM_LOCKED: "This team has submitted its proposal, so its members can no longer change.",
  SELF_CHANGE: "You cannot change your own role or deactivate your own account.",
  EMAIL_TAKEN: "Another account already uses that email address.",
  NOT_IMPLEMENTED: "This feature has not been implemented yet.",
};

export class AppError extends Error {
  readonly status: number;

  constructor(
    readonly code: ErrorCode,
    message?: string,
    readonly details?: unknown,
  ) {
    super(message ?? DEFAULT_MESSAGE[code] ?? code);
    this.status = HTTP_STATUS[code];
  }
}

export const notImplemented = (what: string) => new AppError("NOT_IMPLEMENTED", `${what} is not implemented yet.`);
