// Submission rules (A6 Figure 1: validateRequiredFields(), submit()) and the A5 Submission state diagram.
import type { Submission, SubmissionStatus } from "@prisma/client";

const REQUIRED_FIELDS = [
  ["projectTitle", "Project title"],
  ["problemStatement", "Problem statement"],
  ["proposedSolution", "Proposed solution and technical approach"],
  ["proposalLink", "Proposal link"],
] as const;

const LINK_FIELDS = ["proposalLink", "presentationLink", "sourceCodeLink"] as const;

type SubmissionFields = Pick<Submission, (typeof REQUIRED_FIELDS)[number][0] | (typeof LINK_FIELDS)[number]>;

// FR-036, UC-007 alt. 1 - returns the labels of missing fields (MSG-01).
export function validateRequiredFields(s: SubmissionFields): string[] {
  return REQUIRED_FIELDS.filter(([key]) => !s[key]?.trim()).map(([, label]) => label);
}

// FR-032, MSG-02 - links must start with https://
export function invalidLinks(s: SubmissionFields): string[] {
  return LINK_FIELDS.filter((key) => {
    const value = s[key];
    if (!value) return false;
    try {
      return new URL(value).protocol !== "https:";
    } catch {
      return true;
    }
  });
}

// Allowed transitions from A5 Figure 4.
const TRANSITIONS: Record<SubmissionStatus, SubmissionStatus[]> = {
  DRAFT: ["SUBMITTED"],
  SUBMITTED: ["UNDER_EVALUATION"],
  UNDER_EVALUATION: ["EVALUATED"],
  EVALUATED: ["SUBMITTED"], // CR-001: shortlisted into the next round, awaiting its evaluation
};

export function canTransition(from: SubmissionStatus, to: SubmissionStatus): boolean {
  return TRANSITIONS[from].includes(to);
}

// FR-034, AC-04
export function isEditable(status: SubmissionStatus): boolean {
  return status === "DRAFT";
}
