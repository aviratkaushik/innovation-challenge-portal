import { Router } from "express";
import { z } from "zod";
import { asyncHandler } from "../middleware/errorHandler.js";
import { requireAuth, requireRole } from "../middleware/auth.js";
import * as submissionService from "../services/submissionService.js";
import * as evaluationService from "../services/evaluationService.js";

export const submissionsRouter = Router();
submissionsRouter.use(requireAuth);

const idParam = z.object({ id: z.coerce.number().int().positive() });

// Empty strings become null so cleared fields are stored as "not set".
const text = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .transform((s) => (s === "" ? null : s))
    .nullable()
    .optional();

// FR-032 Submission information
const draftBody = z.object({
  projectTitle: z.string().trim().max(200).optional(),
  problemStatement: text(5000),
  proposedSolution: text(10000),
  proposalLink: text(500),
  presentationLink: text(500),
  sourceCodeLink: text(500),
});

// FR-040, FR-042: { scores: { "<criterionId>": score }, comments }. Range checks happen in CS-02 so the
// evaluator gets the MSG-08 wording rather than a generic validation error.
const evaluationBody = z.object({
  scores: z.record(z.string().regex(/^\d+$/), z.number()),
  comments: text(5000),
});

// View one submission (team, administrators, assigned evaluators once submitted)
submissionsRouter.get(
  "/:id",
  asyncHandler(async (req, res) => {
    const { id } = idParam.parse(req.params);
    res.json(await submissionService.getSubmission(req.user!, id));
  }),
);

// FR-033 Save Draft / FR-034 Edit Submission
submissionsRouter.put(
  "/:id",
  requireRole("PARTICIPANT"),
  asyncHandler(async (req, res) => {
    const { id } = idParam.parse(req.params);
    res.json(await submissionService.saveDraft(req.user!.id, id, draftBody.parse(req.body)));
  }),
);

// UC-007 Submit Proposal - CS-01 (A7 Section 59.3)
submissionsRouter.post(
  "/:id/submit",
  requireRole("PARTICIPANT"),
  asyncHandler(async (req, res) => {
    const { id } = idParam.parse(req.params);
    res.json(await submissionService.submitProposal(req.user!.id, id));
  }),
);

// UI-06 Evaluation Form data for the signed-in evaluator
submissionsRouter.get(
  "/:id/evaluation",
  requireRole("EVALUATOR"),
  asyncHandler(async (req, res) => {
    const { id } = idParam.parse(req.params);
    res.json(await evaluationService.getEvaluationForm(req.user!.id, id));
  }),
);

// UC-008 Evaluate Submission - CS-02 (A7 Section 59.4)
submissionsRouter.post(
  "/:id/evaluations",
  requireRole("EVALUATOR"),
  asyncHandler(async (req, res) => {
    const { id } = idParam.parse(req.params);
    const { scores, comments } = evaluationBody.parse(req.body);
    const map = new Map(Object.entries(scores).map(([k, v]) => [Number(k), v]));
    res.json(await evaluationService.saveEvaluation(req.user!.id, id, map, comments ?? null));
  }),
);

// FR-041, FR-044 All evaluations of a submission (administrators and management)
submissionsRouter.get(
  "/:id/evaluations",
  requireRole("ADMINISTRATOR", "MANAGEMENT"),
  asyncHandler(async (req, res) => {
    const { id } = idParam.parse(req.params);
    res.json(await evaluationService.listEvaluations(id));
  }),
);

export const evaluatorRouter = Router();
evaluatorRouter.use(requireAuth, requireRole("EVALUATOR"));

// FR-039 View assigned submissions (UI-05)
evaluatorRouter.get(
  "/submissions",
  asyncHandler(async (req, res) => {
    res.json(await evaluationService.getAssignedSubmissions(req.user!.id));
  }),
);
