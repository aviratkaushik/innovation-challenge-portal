// Submission Module (A5 component) - ISubmissionService (A7 Section 58.6).
// UC-007 Submit Proposal, FR-031 to FR-038, BR-005 to BR-007. submitProposal() follows CS-01 (A7 Section 59.3).
import type { Prisma, Role, Submission } from "@prisma/client";
import { prisma } from "../lib/prisma.js";
import { audit } from "../lib/audit.js";
import { AppError } from "../lib/errors.js";
import { formatDateTime } from "../lib/format.js";
import { isSubmissionOpen } from "../domain/challenge.js";
import { invalidLinks, isEditable, validateRequiredFields } from "../domain/submission.js";
import { teamSizeStatus } from "../domain/team.js";
import { checkEligibility } from "./participationService.js";
import { feedbackForTeam } from "./evaluationService.js";
import { notifyUsers } from "./notificationService.js";

export type SubmissionData = Partial<
  Pick<Submission, "projectTitle" | "problemStatement" | "proposedSolution" | "proposalLink" | "presentationLink" | "sourceCodeLink">
>;



async function myTeam(userId: number, challengeId: number) {
  return prisma.teamMembership.findFirst({
    where: { userId, status: "ACTIVE", team: { challengeId, status: "ACTIVE" } },
    include: { team: { include: { _count: { select: { memberships: { where: { status: "ACTIVE" } } } } } } },
  });
}

// ---------- UI-03 Submission Workspace ----------

export async function getWorkspace(userId: number, challengeId: number) {
  const challenge = await prisma.challenge.findUnique({ where: { id: challengeId } });
  if (!challenge || challenge.status === "DRAFT") throw new AppError("NOT_FOUND");
  const eligibility = await checkEligibility(userId, challengeId);
  const membership = await myTeam(userId, challengeId);
  const submission = membership ? await prisma.submission.findUnique({ where: { teamId: membership.teamId } }) : null;
  const open = isSubmissionOpen(challenge, new Date());

  return {
    challenge: {
      id: challenge.id,
      title: challenge.title,
      status: challenge.status,
      submissionDeadline: challenge.submissionDeadline,
      minTeamSize: challenge.minTeamSize,
      maxTeamSize: challenge.maxTeamSize,
      submissionRequirements: challenge.submissionRequirements,
      currentRound: challenge.currentRound,
    },
    team: membership
      ? { id: membership.team.id, name: membership.team.name, size: teamSizeStatus(membership.team._count.memberships, challenge) }
      : null,
    eligibility,
    submissionOpen: open,
    canEdit: Boolean(membership) && open && (!submission || isEditable(submission.status)),
    submission,
    missingFields: submission ? validateRequiredFields(submission) : [],
    feedback: submission ? await feedbackForTeam(submission.id) : null, // FR-042, after results are published
    // CR-001 FR-064: once shortlisting has happened, tell the team whether they went through.
    shortlist:
      submission && submission.status !== "DRAFT" && challenge.currentRound > 1
        ? { currentRound: challenge.currentRound, reachedRound: submission.round, shortlisted: submission.round >= challenge.currentRound }
        : null,
  };
}

// FR-031 Create Submission - one draft per team, created on first save.
export async function createDraft(userId: number, challengeId: number) {
  const challenge = await prisma.challenge.findUnique({ where: { id: challengeId } });
  if (!challenge || challenge.status === "DRAFT") throw new AppError("NOT_FOUND");
  const eligibility = await checkEligibility(userId, challengeId);
  if (!eligibility.registered) throw new AppError("NOT_REGISTERED");
  if (!eligibility.teamId) throw new AppError("NOT_ELIGIBLE", "Join or create a team before starting a proposal.");
  if (!isSubmissionOpen(challenge, new Date())) throw deadlinePassed(challenge.submissionDeadline);

  const teamId = eligibility.teamId;
  await prisma.$transaction(async (tx) => {
    const existing = await tx.submission.findUnique({ where: { teamId } });
    if (existing) return;
    const created = await tx.submission.create({ data: { teamId, challengeId } });
    await audit(tx, userId, "SUBMISSION_DRAFT_CREATED", "Submission", created.id);
  });
  return getWorkspace(userId, challengeId);
}

// FR-033 Save Draft, FR-034 Edit Submission (before the deadline, while still a draft).
export async function saveDraft(userId: number, submissionId: number, data: SubmissionData) {
  const s = await loadForTeamMember(userId, submissionId);
  if (!isEditable(s.status)) throw new AppError("NOT_EDITABLE", "This proposal has been submitted and can no longer be edited.");
  if (!isSubmissionOpen(s.challenge, new Date())) throw deadlinePassed(s.challenge.submissionDeadline);

  const bad = invalidLinks({ ...s, ...data });
  // MSG-02 exactly as designed (A7 §58.3, DEF-02); `details` names the fields so the screen can mark them.
  if (bad.length) throw new AppError("INVALID_LINKS", undefined, bad);

  await prisma.$transaction(async (tx) => {
    // Conditional update: refuses if a teammate submitted in the meantime.
    const { count } = await tx.submission.updateMany({ where: { id: submissionId, status: "DRAFT" }, data });
    if (count === 0) throw new AppError("NOT_EDITABLE", "This proposal has just been submitted by a teammate.");
    await audit(tx, userId, "SUBMISSION_DRAFT_SAVED", "Submission", submissionId);
  });
  return getWorkspace(userId, s.challengeId);
}

// ---------- CS-01 SubmissionService.submitProposal() ----------

// Same checks and order as the CS-01 pseudocode, except that registration and team membership are
// checked first so that people outside the team learn nothing about its draft.
export async function submitProposal(participantId: number, submissionId: number) {
  const s = await prisma.submission.findUnique({ where: { id: submissionId } });
  if (!s) throw new AppError("NOT_FOUND");
  const elig = await checkEligibility(participantId, s.challengeId);
  if (!elig.registered) throw new AppError("NOT_REGISTERED"); // AC-02
  if (elig.teamId !== s.teamId) throw new AppError("FORBIDDEN"); // AC-03: only this team's members

  if (s.status !== "DRAFT") throw new AppError("NOT_EDITABLE", "This proposal has already been submitted."); // AC-04

  const missing = validateRequiredFields(s);
  if (missing.length) {
    throw new AppError("MISSING_FIELDS", `Please complete the required fields: ${missing.join(", ")}.`, missing); // UC-007 alt. 1, AC-05, MSG-01
  }
  const bad = invalidLinks(s);
  if (bad.length) throw new AppError("INVALID_LINKS", undefined, bad); // FR-032, MSG-02

  const ch = await prisma.challenge.findUniqueOrThrow({ where: { id: s.challengeId } });
  if (!elig.teamSizeValid) {
    throw new AppError("NOT_ELIGIBLE", `Your team does not meet the team rules (${ch.minTeamSize} to ${ch.maxTeamSize} members).`); // UC-007 alt. 3, BR-005, MSG-04
  }

  const now = new Date();
  if (!isSubmissionOpen(ch, now)) throw deadlinePassed(ch.submissionDeadline); // UC-007 alt. 2, BR-007, MSG-03

  await prisma.$transaction(async (tx) => {
    const { count } = await tx.submission.updateMany({
      where: { id: submissionId, status: "DRAFT" },
      data: { status: "SUBMITTED", submittedAt: now }, // AC-07, AC-08
    });
    if (count === 0) throw new AppError("NOT_EDITABLE", "This proposal has already been submitted.");
    await audit(tx, participantId, "SUBMISSION_SUBMITTED", "Submission", submissionId);
    // The whole team learns the proposal is in (MSG-05 is only shown to the person who submitted).
    const members = await tx.teamMembership.findMany({ where: { teamId: s.teamId, status: "ACTIVE" }, select: { userId: true } });
    await notifyUsers(tx, members.map((m) => m.userId), {
      type: "SUBMISSION_CONFIRMED",
      title: `Proposal submitted for ${ch.title}`,
      body: `“${s.projectTitle}” was submitted on ${formatDateTime(now)}. Editing is now locked.`,
      link: `/challenges/${ch.id}/submission`,
      challengeId: ch.id,
    });
  });
  return { submissionId, status: "SUBMITTED" as const, submittedAt: now }; // SubmissionResult
}

function deadlinePassed(deadline: Date | null) {
  return new AppError("DEADLINE_PASSED", `The submission deadline (${formatDateTime(deadline)}) has passed. Submission is closed.`);
}

async function loadForTeamMember(userId: number, submissionId: number) {
  const s = await prisma.submission.findUnique({ where: { id: submissionId }, include: { challenge: true } });
  if (!s) throw new AppError("NOT_FOUND");
  const member = await prisma.teamMembership.findFirst({ where: { teamId: s.teamId, userId, status: "ACTIVE" } });
  if (!member) throw new AppError("FORBIDDEN");
  return s;
}

// ---------- Viewing a submission (ISubmissionService.getSubmission) ----------

const VIEW_INCLUDE = {
  team: {
    select: {
      id: true,
      name: true,
      memberships: { where: { status: "ACTIVE" }, select: { user: { select: { id: true, name: true } } }, orderBy: { joinedAt: "asc" } },
    },
  },
  challenge: { select: { id: true, title: true, submissionDeadline: true } },
} satisfies Prisma.SubmissionInclude;

// Team members always; administrators and management always; evaluators only once submitted and
// only for challenges they are assigned to (NFR-006: unreleased ideas stay private).
export async function getSubmission(user: { id: number; role: Role }, submissionId: number) {
  const s = await prisma.submission.findUnique({ where: { id: submissionId }, include: VIEW_INCLUDE });
  if (!s) throw new AppError("NOT_FOUND");
  const allowed =
    user.role === "ADMINISTRATOR" ||
    user.role === "MANAGEMENT" ||
    (user.role === "PARTICIPANT" && s.team.memberships.some((m) => m.user.id === user.id)) ||
    (user.role === "EVALUATOR" &&
      s.status !== "DRAFT" &&
      (await prisma.evaluationAssignment.count({ where: { evaluatorId: user.id, challengeId: s.challengeId, status: "ACTIVE" } })) > 0);
  if (!allowed) throw new AppError("NOT_FOUND"); // do not reveal that the submission exists
  return { ...s, team: { id: s.team.id, name: s.team.name, members: s.team.memberships.map((m) => m.user) } };
}

// FR-056 Submission summary for a challenge, with FR-044 evaluation progress (administrators and management).
export async function listForChallenge(challengeId: number) {
  const [teams, evaluatorsAssigned] = await Promise.all([
    prisma.team.findMany({
      where: { challengeId, status: "ACTIVE" },
      orderBy: { createdAt: "asc" },
      select: {
        id: true,
        name: true,
        submission: {
          select: {
            id: true,
            projectTitle: true,
            status: true,
            round: true,
            submittedAt: true,
            updatedAt: true,
            _count: { select: { evaluations: { where: { status: "SAVED" } } } },
          },
        },
      },
    }),
    prisma.evaluationAssignment.count({ where: { challengeId, status: "ACTIVE" } }),
  ]);
  return teams.map((t) => ({
    teamId: t.id,
    teamName: t.name,
    submission: t.submission
      ? { ...t.submission, _count: undefined, evaluationsSaved: t.submission._count.evaluations, evaluatorsAssigned }
      : null,
  }));
}
