import { Router } from "express";
import { requireAuth, requireRole } from "../middleware/auth.js";
import { notImplemented } from "../lib/errors.js";

export const submissionsRouter = Router();
submissionsRouter.use(requireAuth);

// UC-007 Submit Proposal - increment I3. Implement in services/submissionService.ts following CS-01 (A7 Section 59.3).
submissionsRouter.put("/:id", requireRole("PARTICIPANT"), (_req, _res, next) => next(notImplemented("Save submission draft")));
submissionsRouter.post("/:id/submit", requireRole("PARTICIPANT"), (_req, _res, next) =>
  next(notImplemented("Submit proposal (CS-01)")),
);

// UC-008 Evaluate Submission - increment I4. Implement in services/evaluationService.ts following CS-02 (A7 Section 59.4).
submissionsRouter.post("/:id/evaluations", requireRole("EVALUATOR"), (_req, _res, next) =>
  next(notImplemented("Save evaluation (CS-02)")),
);

export const evaluatorRouter = Router();
evaluatorRouter.use(requireAuth, requireRole("EVALUATOR"));

// FR-039 View assigned submissions (UI-05)
evaluatorRouter.get("/submissions", (_req, _res, next) => next(notImplemented("Assigned submissions")));
