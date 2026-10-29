// Thin wrapper over fetch. Errors from the API arrive as { code, message, details } (A7 Section 58.6).

export type Role = "PARTICIPANT" | "EVALUATOR" | "ADMINISTRATOR" | "MANAGEMENT";

export interface User {
  id: number;
  name: string;
  email: string;
  role: Role;
}

export interface ChallengeSummary {
  id: number;
  title: string;
  category: string;
  status: string;
  registrationDeadline: string;
  submissionDeadline: string;
  minTeamSize: number;
  maxTeamSize: number;
}

export interface ChallengeDetails extends ChallengeSummary {
  description: string;
  eligibilityCriteria: string | null;
  submissionRequirements: string | null;
  instructions: string | null;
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
