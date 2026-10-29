// Error codes and HTTP mapping from A7 Section 58.6. Default messages come from MSG-01 to MSG-13.

const HTTP_STATUS = {
  VALIDATION_ERROR: 400,
  UNAUTHENTICATED: 401,
  INVALID_CREDENTIALS: 401,
  FORBIDDEN: 403,
  NOT_ASSIGNED: 403,
  NOT_ELIGIBLE: 403,
  NOT_REGISTERED: 403,
  NOT_FOUND: 404,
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
  INVALID_CONFIGURATION: 422,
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
  RUBRIC_UNAVAILABLE: "The evaluation rubric is not available. The administrator has been notified.", // MSG-07
  NO_VALID_EVALUATIONS: "No valid evaluations found. A ranked leaderboard cannot be generated.", // MSG-11
  ALREADY_PUBLISHED: "Results are published. The leaderboard can no longer be regenerated.", // MSG-12
  NOT_FOUND: "The requested item was not found.",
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
