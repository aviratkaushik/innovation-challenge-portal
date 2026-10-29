import { Router } from "express";
import { z } from "zod";
import { asyncHandler } from "../middleware/errorHandler.js";
import { requireAuth, requireRole } from "../middleware/auth.js";
import { notImplemented } from "../lib/errors.js";
import * as submissionService from "../services/submissionService.js";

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

// UC-008 Evaluate Submission - increment I4. Implement in services/evaluationService.ts following CS-02 (A7 Section 59.4).
submissionsRouter.post("/:id/evaluations", requireRole("EVALUATOR"), (_req, _res, next) =>
  next(notImplemented("Save evaluation (CS-02)")),
);

export const evaluatorRouter = Router();
evaluatorRouter.use(requireAuth, requireRole("EVALUATOR"));

// FR-039 View assigned submissions (UI-05)
evaluatorRouter.get("/submissions", (_req, _res, next) => next(notImplemented("Assigned submissions")));
