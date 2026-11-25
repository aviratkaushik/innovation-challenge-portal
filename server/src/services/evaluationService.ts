// Evaluation Module (A5 component) - IEvaluationService (A7 Section 58.6).
// UC-008 Evaluate Submission, FR-039 to FR-044, BR-008. saveEvaluation() follows CS-02 (A7 Section 59.4).
// CR-001: evaluations belong to the challenge's current round; only submissions shortlisted into that
// round can be scored (FR-060, FR-063, BR-011).
import { prisma } from "../lib/prisma.js";
import { audit } from "../lib/audit.js";
import { AppError } from "../lib/errors.js";
import { notifyAdministrator } from "./notificationService.js";
import { scoreProblems, submissionStatusAfterEvaluation, weightedTotal } from "../domain/scoring.js";

// Scores are entered once the administrator has started evaluation (the rubric is then locked) and
// can be updated until results are published (FR-043).
const isEvaluationOpen = (challengeStatus: string) => challengeStatus === "UNDER_EVALUATION";

const EVALUABLE = ["SUBMITTED", "UNDER_EVALUATION", "EVALUATED"];

function activeAssignment(evaluatorId: number, challengeId: number) {
  return prisma.evaluationAssignment.findFirst({ where: { evaluatorId, challengeId, status: "ACTIVE" } });
}

function totalOf(criteria: { id: number; weight: number; maxScore: number }[], scores: { criterionId: number; score: number }[]) {
  return weightedTotal(criteria, new Map(scores.map((s) => [s.criterionId, s.score])));
}

// ---------- FR-039 View Assigned Submissions (UI-05) ----------

export async function getAssignedSubmissions(evaluatorId: number) {
  const assignments = await prisma.evaluationAssignment.findMany({
    where: { evaluatorId, status: "ACTIVE", challenge: { status: { not: "DRAFT" } } },
    orderBy: { assignedAt: "asc" },
    include: {
      challenge: {
        select: {
          id: true,
          title: true,
          status: true,
          currentRound: true,
          rubric: { select: { criteria: { select: { id: true, weight: true, maxScore: true } } } },
          submissions: {
            where: { status: { in: ["SUBMITTED", "UNDER_EVALUATION", "EVALUATED"] } },
            orderBy: { submittedAt: "asc" },
            select: {
              id: true,
              projectTitle: true,
              status: true,
              round: true,
              submittedAt: true,
              team: { select: { name: true } },
              evaluations: { where: { evaluatorId }, select: { status: true, round: true, recordedAt: true, scores: true } },
            },
          },
        },
      },
    },
  });

  return assignments.map(({ challenge: c }) => ({
    challenge: { id: c.id, title: c.title, status: c.status, currentRound: c.currentRound, evaluationOpen: isEvaluationOpen(c.status) },
    // Only proposals shortlisted into the current round (BR-011).
    submissions: c.submissions.filter((s) => s.round >= c.currentRound).map((s) => {
      const mine = s.evaluations.find((e) => e.round === c.currentRound);
      return {
        id: s.id,
        projectTitle: s.projectTitle,
        teamName: s.team.name,
        status: s.status,
        submittedAt: s.submittedAt,
        myEvaluation: mine?.status === "SAVED" ? { recordedAt: mine.recordedAt, total: totalOf(c.rubric?.criteria ?? [], mine.scores) } : null,
      };
    }),
  }));
}

// ---------- UI-06 Evaluation Form data ----------

export async function getEvaluationForm(evaluatorId: number, submissionId: number) {
  const s = await prisma.submission.findUnique({
    where: { id: submissionId },
    include: {
      team: { select: { name: true } },
      challenge: {
        select: { id: true, title: true, status: true, currentRound: true, rubric: { include: { criteria: { orderBy: { id: "asc" } } } } },
      },
      evaluations: { where: { evaluatorId }, include: { scores: true } },
    },
  });
  // Unassigned evaluators and drafts get "not found" so unreleased ideas stay private (NFR-006).
  if (!s || !EVALUABLE.includes(s.status) || !(await activeAssignment(evaluatorId, s.challengeId))) throw new AppError("NOT_FOUND");

  const round = s.challenge.currentRound;
  const mine = s.evaluations.find((e) => e.round === round);
  const criteria = s.challenge.rubric?.criteria ?? [];
  const inRound = s.round >= round;
  const open = isEvaluationOpen(s.challenge.status) && inRound;
  return {
    submission: {
      id: s.id,
      projectTitle: s.projectTitle,
      problemStatement: s.problemStatement,
      proposedSolution: s.proposedSolution,
      proposalLink: s.proposalLink,
      presentationLink: s.presentationLink,
      sourceCodeLink: s.sourceCodeLink,
      status: s.status,
      submittedAt: s.submittedAt,
      teamName: s.team.name,
    },
    challenge: { id: s.challenge.id, title: s.challenge.title, status: s.challenge.status },
    round,
    rubric: s.challenge.rubric ? { title: s.challenge.rubric.title, criteria } : null,
    canEvaluate: open && criteria.length > 0,
    closedReason: open
      ? null
      : !inRound && isEvaluationOpen(s.challenge.status)
        ? `This proposal was not shortlisted for round ${round}.`
        : s.challenge.status === "PUBLISHED" || s.challenge.status === "REGISTRATION_CLOSED"
          ? "Scoring opens when the administrator starts evaluation for this challenge."
          : "Results are published, so evaluations can no longer be changed.",
    myEvaluation:
      mine?.status === "SAVED"
        ? {
            id: mine.id,
            comments: mine.comments,
            recordedAt: mine.recordedAt,
            scores: Object.fromEntries(mine.scores.map((sc) => [sc.criterionId, sc.score])),
            total: totalOf(criteria, mine.scores),
          }
        : null,
  };
}

// ---------- CS-02 EvaluationService.saveEvaluation() ----------

export async function saveEvaluation(evaluatorId: number, submissionId: number, scores: Map<number, number>, comments: string | null) {
  const s = await prisma.submission.findUnique({ where: { id: submissionId }, include: { challenge: true } });
  if (!s || !EVALUABLE.includes(s.status)) throw new AppError("NOT_AVAILABLE"); // AC-03

  const assignment = await activeAssignment(evaluatorId, s.challengeId);
  if (!assignment) throw new AppError("NOT_ASSIGNED"); // UC-008 alt. 1, BR-008, MSG-06

  if (!isEvaluationOpen(s.challenge.status)) {
    throw new AppError(
      "NOT_AVAILABLE",
      s.challenge.status === "RESULTS_PUBLISHED" || s.challenge.status === "COMPLETED"
        ? "Results are published, so evaluations can no longer be changed."
        : "Scoring opens when the administrator starts evaluation for this challenge.",
    );
  }
  const round = s.challenge.currentRound;
  if (s.round < round) throw new AppError("NOT_AVAILABLE", `This proposal was not shortlisted for round ${round}.`); // BR-011

  const rubric = await prisma.rubric.findUnique({ where: { challengeId: s.challengeId }, include: { criteria: { orderBy: { id: "asc" } } } });
  if (!rubric || rubric.criteria.length === 0) {
    // UC-008 alt. 2, AC-04, MSG-07: INotificationService.notifyAdministrator() (fixes DEF-01).
    await prisma.$transaction(async (tx) => {
      await audit(tx, evaluatorId, "RUBRIC_UNAVAILABLE_REPORTED", "Challenge", s.challengeId);
      await notifyAdministrator(tx, s.challengeId, {
        type: "RUBRIC_UNAVAILABLE",
        title: `Evaluation blocked: ${s.challenge.title} has no rubric`,
        body: `An evaluator tried to score “${s.projectTitle || "a proposal"}”, but the challenge has no evaluation criteria. Add the rubric on the challenge page.`,
        link: `/challenges/${s.challengeId}`,
        dedupe: `rubric-missing:${s.challengeId}`, // one alert per challenge, however many evaluators try
      });
    });
    throw new AppError("RUBRIC_UNAVAILABLE");
  }

  const problems = scoreProblems(rubric.criteria, scores);
  if (problems.unknown.length) throw new AppError("VALIDATION_ERROR", "Some scores are for criteria that are not in this rubric.");
  if (problems.missing.length) {
    throw new AppError("SCORE_MISSING", problems.missing.map((l) => `Enter a score for ${l}.`).join(" "), problems.missing); // UC-008 alt. 3
  }
  if (problems.outOfRange.length) {
    const lines = problems.outOfRange.map((p) => `Enter a score for ${p.label} between 0 and ${p.maxScore}.`); // MSG-08
    throw new AppError("SCORE_OUT_OF_RANGE", lines.join(" "), lines);
  }

  const result = await prisma.$transaction(async (tx) => {
    // Lock the submission so judges saving at the same moment see each other's evaluations
    // when deciding whether it is now fully evaluated.
    const [locked] = await tx.$queryRaw<{ status: string }[]>`SELECT status FROM submissions WHERE id = ${submissionId} FOR UPDATE`;

    // One evaluation per evaluator per submission per round; saving again updates it (FR-043).
    const evaluation = await tx.evaluation.upsert({
      where: { submissionId_evaluatorId_round: { submissionId, evaluatorId, round } },
      create: { submissionId, evaluatorId, round, comments, status: "SAVED", recordedAt: new Date() },
      update: { comments, status: "SAVED", recordedAt: new Date() },
    });
    await tx.criterionScore.deleteMany({ where: { evaluationId: evaluation.id } });
    await tx.criterionScore.createMany({
      data: rubric.criteria.map((c) => ({ evaluationId: evaluation.id, criterionId: c.id, score: scores.get(c.id)! })),
    });

    const [saved, active] = await Promise.all([
      tx.evaluation.count({
        where: { submissionId, round, status: "SAVED", evaluator: { assignments: { some: { challengeId: s.challengeId, status: "ACTIVE" } } } },
      }),
      tx.evaluationAssignment.count({ where: { challengeId: s.challengeId, status: "ACTIVE" } }),
    ]);
    const current = locked.status as "SUBMITTED" | "UNDER_EVALUATION" | "EVALUATED";
    const status = submissionStatusAfterEvaluation(current, saved, active);
    if (status !== current) await tx.submission.update({ where: { id: submissionId }, data: { status } });

    await audit(tx, evaluatorId, "EVALUATION_SAVED", "Submission", submissionId, { evaluationId: evaluation.id, round });
    return { evaluationId: evaluation.id, submissionStatus: status, round };
  });

  return {
    ...result,
    total: weightedTotal(rubric.criteria, scores),
    message: `Evaluation saved for ${s.projectTitle || "this proposal"}.`, // MSG-09
  };
}

// ---------- FR-044 evaluation status / FR-041 records, for administrators ----------

export async function listEvaluations(submissionId: number) {
  const s = await prisma.submission.findUnique({
    where: { id: submissionId },
    include: {
      challenge: { select: { rubric: { include: { criteria: { orderBy: { id: "asc" } } } } } },
      evaluations: {
        where: { status: "SAVED" },
        orderBy: [{ round: "asc" }, { recordedAt: "asc" }],
        include: { evaluator: { select: { id: true, name: true } }, scores: true },
      },
    },
  });
  if (!s) throw new AppError("NOT_FOUND");
  const criteria = s.challenge.rubric?.criteria ?? [];
  const assigned = await prisma.evaluationAssignment.count({ where: { challengeId: s.challengeId, status: "ACTIVE" } });
  return {
    assigned,
    roundReached: s.round,
    criteria: criteria.map((c) => ({ id: c.id, label: c.label, weight: c.weight, maxScore: c.maxScore })),
    evaluations: s.evaluations.map((e) => ({
      round: e.round,
      evaluator: e.evaluator,
      recordedAt: e.recordedAt,
      comments: e.comments,
      scores: Object.fromEntries(e.scores.map((sc) => [sc.criterionId, sc.score])),
      total: totalOf(criteria, e.scores),
    })),
  };
}

// ---------- FR-042 feedback for the team, once results are published ----------

export async function feedbackForTeam(submissionId: number) {
  const s = await prisma.submission.findUnique({
    where: { id: submissionId },
    include: {
      challenge: { select: { status: true, rubric: { include: { criteria: { orderBy: { id: "asc" } } } } } },
      evaluations: { where: { status: "SAVED" }, orderBy: [{ round: "asc" }, { recordedAt: "asc" }], include: { scores: true } },
    },
  });
  if (!s || !["RESULTS_PUBLISHED", "COMPLETED"].includes(s.challenge.status)) return null;
  const criteria = s.challenge.rubric?.criteria ?? [];
  // Evaluators stay anonymous to participants; numbering restarts in each round.
  return s.evaluations.map((e, i, all) => ({
    round: e.round,
    evaluator: `Evaluator ${all.slice(0, i + 1).filter((o) => o.round === e.round).length}`,
    comments: e.comments,
    scores: criteria.map((c) => ({ label: c.label, maxScore: c.maxScore, score: e.scores.find((sc) => sc.criterionId === c.id)?.score ?? null })),
    total: totalOf(criteria, e.scores),
  }));
}
