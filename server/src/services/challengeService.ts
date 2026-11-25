// Challenge & Team Module (A5 component). IChallengeQuery (A7 Section 58.6) plus challenge administration.
// FR-006 to FR-020; registration and teams live in participationService.ts. Sends the FR-052/FR-054 notifications.
import type { ChallengeStatus, Prisma, Role } from "@prisma/client";
import { prisma } from "../lib/prisma.js";
import { audit } from "../lib/audit.js";
import { AppError } from "../lib/errors.js";
import { formatDateTime } from "../lib/format.js";
import { changedFieldLabels } from "../domain/notification.js";
import { activeParticipants, evaluatorsOf, notifyUsers, registrantsOf } from "./notificationService.js";
import {
  availableActions,
  canEditEvaluators,
  canEditRubric,
  configProblems,
  editProblems,
  nextStatus,
  publishProblems,
  rubricProblems,
  type ChallengeAction,
  type ChallengePatch,
  type CriterionInput,
} from "../domain/challenge.js";

const STAFF_ROLES: Role[] = ["ADMINISTRATOR", "MANAGEMENT"];

export interface ChallengeFilters {
  q?: string;
  category?: string;
  status?: ChallengeStatus;
  mine?: boolean; // participants: only challenges they are registered for
}

export async function listChallenges(user: { id: number; role: Role }, filters: ChallengeFilters) {
  const role = user.role;
  const where: Prisma.ChallengeWhereInput = {
    category: filters.category,
    status: filters.status,
    ...(filters.mine ? { registrations: { some: { participantId: user.id, status: "ACTIVE" } } } : {}),
    // Participants and evaluators never see drafts (FR-016, NFR-006).
    ...(STAFF_ROLES.includes(role) ? {} : { NOT: { status: "DRAFT" } }),
    ...(filters.q
      ? {
          OR: [
            { title: { contains: filters.q, mode: "insensitive" } },
            { description: { contains: filters.q, mode: "insensitive" } },
          ],
        }
      : {}),
  };
  return prisma.challenge.findMany({
    where,
    orderBy: [{ submissionDeadline: { sort: "asc", nulls: "last" } }, { createdAt: "desc" }],
    select: {
      id: true,
      title: true,
      category: true,
      status: true,
      registrationDeadline: true,
      submissionDeadline: true,
      minTeamSize: true,
      maxTeamSize: true,
    },
  });
}

export async function listCategories() {
  const rows = await prisma.challenge.findMany({
    where: { NOT: [{ status: "DRAFT" }, { category: null }] },
    distinct: ["category"],
    select: { category: true },
    orderBy: { category: "asc" },
  });
  return rows.map((r) => r.category as string);
}

export async function getChallenge(id: number, role: Role) {
  const isAdmin = role === "ADMINISTRATOR";
  const challenge = await prisma.challenge.findUnique({
    where: { id },
    include: {
      rubric: { include: { criteria: { orderBy: { id: "asc" } } } },
      ...(isAdmin
        ? {
            assignments: {
              where: { status: "ACTIVE" },
              include: { evaluator: { select: { id: true, name: true, email: true } } },
              orderBy: { assignedAt: "asc" },
            },
          }
        : {}),
    },
  });
  if (!challenge || (challenge.status === "DRAFT" && !STAFF_ROLES.includes(role))) {
    throw new AppError("NOT_FOUND");
  }
  return { ...challenge, availableActions: isAdmin ? availableActions(challenge.status) : [] };
}

async function findOrThrow(id: number) {
  const challenge = await prisma.challenge.findUnique({ where: { id } });
  if (!challenge) throw new AppError("NOT_FOUND");
  return challenge;
}

// ---------- UC-003 Create / edit (FR-006 to FR-009) ----------

export type ChallengeInput = ChallengePatch & { title: string };

export async function createChallenge(adminId: number, input: ChallengeInput) {
  const problems = configProblems(input);
  if (problems.length) throw new AppError("INVALID_CONFIGURATION", problems[0], problems);

  const challenge = await prisma.$transaction(async (tx) => {
    const created = await tx.challenge.create({ data: { ...input, createdById: adminId, status: "DRAFT" } as Prisma.ChallengeUncheckedCreateInput });
    await audit(tx, adminId, "CHALLENGE_CREATED", "Challenge", created.id);
    return created;
  });
  return getChallenge(challenge.id, "ADMINISTRATOR");
}

export async function updateChallenge(adminId: number, id: number, patch: ChallengePatch) {
  const current = await findOrThrow(id);

  const notAllowed = editProblems(current, patch);
  if (notAllowed.length) throw new AppError("NOT_EDITABLE", notAllowed[0], notAllowed);

  const merged = { ...current, ...patch } as typeof current;
  // Drafts only need to be self-consistent; published challenges must stay fully configured.
  // (The "deadline in the future" check applies only at publish time, hence the epoch as "now".)
  const problems =
    current.status === "DRAFT"
      ? configProblems(merged)
      : publishProblems(merged, await prisma.criterion.count({ where: { rubric: { challengeId: id } } }), new Date(0));
  if (problems.length) throw new AppError("INVALID_CONFIGURATION", problems[0], problems);

  await prisma.$transaction(async (tx) => {
    await tx.challenge.update({ where: { id }, data: patch as Prisma.ChallengeUpdateInput });
    await audit(tx, adminId, "CHALLENGE_UPDATED", "Challenge", id, { fields: Object.keys(patch) });
    // FR-052: once a challenge is live, tell registered participants and evaluators what changed.
    const changed = changedFieldLabels(current, patch);
    if (current.status !== "DRAFT" && changed.length) {
      const deadline =
        "submissionDeadline" in patch && changed.includes("Submission deadline")
          ? ` The submission deadline is now ${formatDateTime(merged.submissionDeadline)}.`
          : "";
      await notifyUsers(tx, [...(await registrantsOf(tx, id)), ...(await evaluatorsOf(tx, id))], {
        type: "CHALLENGE_UPDATED",
        title: `${merged.title} was updated`,
        body: `Changed: ${changed.join(", ")}.${deadline}`,
        link: `/challenges/${id}`,
        challengeId: id,
      });
    }
  });
  return getChallenge(id, "ADMINISTRATOR");
}

// ---------- UC-004 Publish, close, cancel (FR-010, FR-013, FR-015) ----------

export async function changeStatus(adminId: number, id: number, action: ChallengeAction, reason?: string) {
  const current = await prisma.challenge.findUnique({
    where: { id },
    include: {
      rubric: { include: { _count: { select: { criteria: true } } } },
      _count: { select: { assignments: { where: { status: "ACTIVE" } } } },
    },
  });
  if (!current) throw new AppError("NOT_FOUND");

  const to = nextStatus(current.status, action);
  if (!to) {
    throw new AppError("INVALID_TRANSITION", `A ${label(current.status)} challenge cannot be ${ACTION_PAST[action]}.`);
  }

  const criteria = current.rubric?._count.criteria ?? 0;
  if (action === "publish") {
    const problems = publishProblems(current, criteria, new Date());
    if (problems.length) throw new AppError("INVALID_CONFIGURATION", problems[0], problems);
  }
  if (action === "startEvaluation") {
    const problems = [
      ...(criteria === 0 ? ["Add at least one evaluation criterion to the rubric."] : []),
      ...(current._count.assignments === 0 ? ["Assign at least one evaluator before starting evaluation."] : []),
    ];
    if (problems.length) throw new AppError("INVALID_CONFIGURATION", problems[0], problems);
  }

  await prisma.$transaction(async (tx) => {
    // Conditional update: fails if another admin changed the status in the meantime.
    const { count } = await tx.challenge.updateMany({
      where: { id, status: current.status },
      data: { status: to, ...(action === "cancel" ? { cancellationReason: reason ?? null } : {}) },
    });
    if (count === 0) throw new AppError("INVALID_TRANSITION", "The challenge status changed. Reload and try again.");
    if (action === "publish") await tx.rubric.update({ where: { challengeId: id }, data: { status: "ACTIVE" } });
    // Completed challenges keep their results as a historical record (FR-049, A5 Leaderboard states).
    if (action === "complete") await tx.leaderboard.updateMany({ where: { challengeId: id, status: "PUBLISHED" }, data: { status: "ARCHIVED" } });
    await audit(tx, adminId, `CHALLENGE_${to}`, "Challenge", id, reason ? { reason } : undefined);
    await notifyStatusChange(tx, current, action, reason);
  });
  return getChallenge(id, "ADMINISTRATOR");
}

// Challenge announcements (topic), judging open, and FR-054 cancellation notices.
async function notifyStatusChange(
  tx: Prisma.TransactionClient,
  ch: { id: number; title: string; category: string | null; registrationDeadline: Date | null },
  action: ChallengeAction,
  reason?: string,
) {
  const link = `/challenges/${ch.id}`;
  if (action === "publish") {
    await notifyUsers(tx, await activeParticipants(tx), {
      type: "CHALLENGE_ANNOUNCED",
      title: `New challenge: ${ch.title}`,
      body: `${ch.category ? `${ch.category} · ` : ""}Registration is open until ${formatDateTime(ch.registrationDeadline)}.`,
      link,
      challengeId: ch.id,
    });
  }
  if (action === "startEvaluation") {
    await notifyUsers(tx, await evaluatorsOf(tx, ch.id), {
      type: "EVALUATION_OPEN",
      title: `Scoring is open for ${ch.title}`,
      body: "Submitted proposals are waiting for your evaluation.",
      link: "/evaluator/submissions",
      challengeId: ch.id,
    });
  }
  if (action === "cancel") {
    await notifyUsers(tx, [...(await registrantsOf(tx, ch.id)), ...(await evaluatorsOf(tx, ch.id))], {
      type: "CHALLENGE_CANCELLED",
      title: `${ch.title} has been cancelled`,
      body: reason ? `Reason: ${reason}` : "The administrator cancelled this challenge.",
      link,
      challengeId: ch.id,
    });
  }
}

const ACTION_PAST: Record<ChallengeAction, string> = {
  publish: "published",
  closeRegistration: "closed for registration",
  startEvaluation: "moved to evaluation",
  complete: "completed",
  cancel: "cancelled",
};

const label = (status: ChallengeStatus) => status.toLowerCase().replace(/_/g, " ");

// ---------- Rubric (FR-012) ----------

export async function setRubric(adminId: number, id: number, title: string, criteria: CriterionInput[]) {
  const current = await findOrThrow(id);
  if (!canEditRubric(current.status)) {
    throw new AppError("NOT_EDITABLE", "The rubric cannot change once evaluation has started.");
  }
  const problems = rubricProblems(criteria);
  if (problems.length) throw new AppError("INVALID_CONFIGURATION", problems[0], problems);

  await prisma.$transaction(async (tx) => {
    const rubric = await tx.rubric.upsert({
      where: { challengeId: id },
      create: { challengeId: id, title, status: current.status === "DRAFT" ? "DRAFT" : "ACTIVE" },
      update: { title },
    });
    // No scores exist before evaluation starts, so the criteria can simply be replaced.
    await tx.criterion.deleteMany({ where: { rubricId: rubric.id } });
    await tx.criterion.createMany({
      data: criteria.map((c) => ({ rubricId: rubric.id, label: c.label.trim(), weight: c.weight, maxScore: c.maxScore })),
    });
    await audit(tx, adminId, "RUBRIC_UPDATED", "Challenge", id, { criteria: criteria.length });
  });
  return getChallenge(id, "ADMINISTRATOR");
}

// ---------- Assign evaluators (FR-011) ----------

export async function setEvaluators(adminId: number, id: number, evaluatorIds: number[]) {
  const current = await findOrThrow(id);
  if (!canEditEvaluators(current.status)) {
    throw new AppError("NOT_EDITABLE", "Evaluators cannot change after results are published.");
  }
  const ids = [...new Set(evaluatorIds)];
  const valid = await prisma.user.count({ where: { id: { in: ids }, role: "EVALUATOR", isActive: true } });
  if (valid !== ids.length) throw new AppError("INVALID_CONFIGURATION", "Only active evaluator accounts can be assigned.");

  await prisma.$transaction(async (tx) => {
    await tx.evaluationAssignment.updateMany({
      where: { challengeId: id, evaluatorId: { notIn: ids }, status: "ACTIVE" },
      data: { status: "INACTIVE" },
    });
    for (const evaluatorId of ids) {
      await tx.evaluationAssignment.upsert({
        where: { evaluatorId_challengeId: { evaluatorId, challengeId: id } },
        create: { evaluatorId, challengeId: id },
        update: { status: "ACTIVE" },
      });
    }
    await audit(tx, adminId, "EVALUATORS_ASSIGNED", "Challenge", id, { evaluatorIds: ids });
  });
  return getChallenge(id, "ADMINISTRATOR");
}
