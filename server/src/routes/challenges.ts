import { Router } from "express";
import { z } from "zod";
import { asyncHandler } from "../middleware/errorHandler.js";
import { requireAuth, requireRole } from "../middleware/auth.js";
import { notImplemented } from "../lib/errors.js";
import * as challengeService from "../services/challengeService.js";

export const challengesRouter = Router();
challengesRouter.use(requireAuth);

const listQuery = z.object({
  q: z.string().optional(),
  category: z.string().optional(),
  status: z
    .enum(["DRAFT", "PUBLISHED", "REGISTRATION_CLOSED", "UNDER_EVALUATION", "RESULTS_PUBLISHED", "COMPLETED", "CANCELLED"])
    .optional(),
});
const idParam = z.object({ id: z.coerce.number().int().positive() });

// FR-016 to FR-018: list, search, filter
challengesRouter.get(
  "/",
  asyncHandler(async (req, res) => {
    res.json(await challengeService.listChallenges(req.user!.role, listQuery.parse(req.query)));
  }),
);

// FR-019, FR-020: details and status
challengesRouter.get(
  "/:id",
  asyncHandler(async (req, res) => {
    const { id } = idParam.parse(req.params);
    res.json(await challengeService.getChallenge(id, req.user!.role));
  }),
);

// UC-003 / UC-004 (FR-006 to FR-015) - increment I1
challengesRouter.post("/", requireRole("ADMINISTRATOR"), (_req, _res, next) => next(notImplemented("Create challenge")));

// UC-005 Register for challenge (FR-021 to FR-025) - increment I2
challengesRouter.post("/:id/registrations", requireRole("PARTICIPANT"), (_req, _res, next) =>
  next(notImplemented("Challenge registration")),
);

// UC-010 Generate Leaderboard - CS-03, increment I5
challengesRouter.post("/:id/leaderboard", requireRole("ADMINISTRATOR"), (_req, _res, next) =>
  next(notImplemented("Generate leaderboard (CS-03)")),
);
challengesRouter.get("/:id/leaderboard", (_req, _res, next) => next(notImplemented("View leaderboard")));

// UC-011 Publish Results - increment I5
challengesRouter.post("/:id/results", requireRole("ADMINISTRATOR"), (_req, _res, next) =>
  next(notImplemented("Publish results")),
);
