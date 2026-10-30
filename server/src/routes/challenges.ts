import { Router } from "express";
import { z } from "zod";
import { asyncHandler } from "../middleware/errorHandler.js";
import { requireAuth, requireRole } from "../middleware/auth.js";
import * as challengeService from "../services/challengeService.js";
import * as participationService from "../services/participationService.js";
import * as submissionService from "../services/submissionService.js";
import * as leaderboardService from "../services/leaderboardService.js";
import * as resultService from "../services/resultService.js";

export const challengesRouter = Router();
challengesRouter.use(requireAuth);

const STATUSES = ["DRAFT", "PUBLISHED", "REGISTRATION_CLOSED", "UNDER_EVALUATION", "RESULTS_PUBLISHED", "COMPLETED", "CANCELLED"] as const;

const listQuery = z.object({
  q: z.string().optional(),
  category: z.string().optional(),
  status: z.enum(STATUSES).optional(),
  mine: z
    .enum(["true", "false"])
    .transform((v) => v === "true")
    .optional(),
});
const idParam = z.object({ id: z.coerce.number().int().positive() });

// Empty strings from forms become null so cleared fields are stored as "not set".
const text = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .transform((s) => (s === "" ? null : s))
    .nullable()
    .optional();
const date = z.coerce.date().nullable().optional();
const teamSize = z.number().int().min(1).max(20).nullable().optional();

// FR-007 challenge information
const challengeFields = z.object({
  title: z.string().trim().min(1, "Title is required.").max(200),
  description: text(5000),
  category: text(100),
  eligibilityCriteria: text(2000),
  submissionRequirements: text(2000),
  instructions: text(5000),
  startDate: date,
  endDate: date,
  registrationDeadline: date,
  submissionDeadline: date,
  minTeamSize: teamSize,
  maxTeamSize: teamSize,
});

const actionBody = z.object({ reason: z.string().trim().max(500).optional() });

const rubricBody = z.object({
  title: z.string().trim().min(1).max(200).default("Evaluation rubric"),
  criteria: z
    .array(
      z.object({
        label: z.string().trim().min(1).max(100),
        weight: z.number().positive(),
        maxScore: z.number().int().min(1).max(100),
      }),
    )
    .max(20),
});

const evaluatorsBody = z.object({ evaluatorIds: z.array(z.number().int().positive()).max(50) });

// FR-016 to FR-018: list, search, filter
challengesRouter.get(
  "/",
  asyncHandler(async (req, res) => {
    res.json(await challengeService.listChallenges(req.user!, listQuery.parse(req.query)));
  }),
);

challengesRouter.get(
  "/categories",
  asyncHandler(async (_req, res) => {
    res.json(await challengeService.listCategories());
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

// UC-003 Create Challenge - saved as a draft (FR-006 to FR-008)
challengesRouter.post(
  "/",
  requireRole("ADMINISTRATOR"),
  asyncHandler(async (req, res) => {
    res.status(201).json(await challengeService.createChallenge(req.user!.id, challengeFields.parse(req.body)));
  }),
);

// FR-009 Edit Challenge, subject to its status
challengesRouter.patch(
  "/:id",
  requireRole("ADMINISTRATOR"),
  asyncHandler(async (req, res) => {
    const { id } = idParam.parse(req.params);
    res.json(await challengeService.updateChallenge(req.user!.id, id, challengeFields.partial().parse(req.body)));
  }),
);

// UC-004 Publish (FR-010), lifecycle moves, Close (FR-013), Cancel (FR-015)
const ACTIONS = {
  publish: "publish",
  "close-registration": "closeRegistration",
  "start-evaluation": "startEvaluation",
  complete: "complete",
  cancel: "cancel",
} as const;

for (const [path, action] of Object.entries(ACTIONS)) {
  challengesRouter.post(
    `/:id/${path}`,
    requireRole("ADMINISTRATOR"),
    asyncHandler(async (req, res) => {
      const { id } = idParam.parse(req.params);
      const { reason } = actionBody.parse(req.body ?? {});
      res.json(await challengeService.changeStatus(req.user!.id, id, action, reason));
    }),
  );
}

// FR-012 Configure Evaluation Rubric
challengesRouter.put(
  "/:id/rubric",
  requireRole("ADMINISTRATOR"),
  asyncHandler(async (req, res) => {
    const { id } = idParam.parse(req.params);
    const { title, criteria } = rubricBody.parse(req.body);
    res.json(await challengeService.setRubric(req.user!.id, id, title, criteria));
  }),
);

// FR-011 Assign Evaluators
challengesRouter.put(
  "/:id/evaluators",
  requireRole("ADMINISTRATOR"),
  asyncHandler(async (req, res) => {
    const { id } = idParam.parse(req.params);
    res.json(await challengeService.setEvaluators(req.user!.id, id, evaluatorsBody.parse(req.body).evaluatorIds));
  }),
);

// ---------- Participation (UC-005, UC-006) ----------

const teamNameBody = z.object({ name: z.string().trim().min(2, "Team name must be at least 2 characters.").max(60) });
const inviteBody = z.object({ inviteCode: z.string().trim().min(4).max(20) });

// The participant's own registration and team (UI-02)
challengesRouter.get(
  "/:id/me",
  requireRole("PARTICIPANT"),
  asyncHandler(async (req, res) => {
    const { id } = idParam.parse(req.params);
    res.json(await participationService.getMyStatus(req.user!.id, id));
  }),
);

// FR-021 to FR-024 Register
challengesRouter.post(
  "/:id/registrations",
  requireRole("PARTICIPANT"),
  asyncHandler(async (req, res) => {
    const { id } = idParam.parse(req.params);
    res.status(201).json(await participationService.register(req.user!.id, id));
  }),
);

// FR-025 Cancel registration
challengesRouter.delete(
  "/:id/registrations/me",
  requireRole("PARTICIPANT"),
  asyncHandler(async (req, res) => {
    const { id } = idParam.parse(req.params);
    res.json(await participationService.cancelRegistration(req.user!.id, id));
  }),
);

// FR-026 Create team
challengesRouter.post(
  "/:id/teams",
  requireRole("PARTICIPANT"),
  asyncHandler(async (req, res) => {
    const { id } = idParam.parse(req.params);
    res.status(201).json(await participationService.createTeam(req.user!.id, id, teamNameBody.parse(req.body).name));
  }),
);

// FR-027 Join team with an invite code
challengesRouter.post(
  "/:id/teams/join",
  requireRole("PARTICIPANT"),
  asyncHandler(async (req, res) => {
    const { id } = idParam.parse(req.params);
    res.json(await participationService.joinTeam(req.user!.id, id, inviteBody.parse(req.body).inviteCode));
  }),
);

// UI-03 Submission Workspace for the participant's team
challengesRouter.get(
  "/:id/submission",
  requireRole("PARTICIPANT"),
  asyncHandler(async (req, res) => {
    const { id } = idParam.parse(req.params);
    res.json(await submissionService.getWorkspace(req.user!.id, id));
  }),
);

// FR-031 Create Submission (draft) for the participant's team
challengesRouter.post(
  "/:id/submission",
  requireRole("PARTICIPANT"),
  asyncHandler(async (req, res) => {
    const { id } = idParam.parse(req.params);
    res.status(201).json(await submissionService.createDraft(req.user!.id, id));
  }),
);

// FR-056 Submission summary
challengesRouter.get(
  "/:id/submissions",
  requireRole("ADMINISTRATOR", "MANAGEMENT"),
  asyncHandler(async (req, res) => {
    const { id } = idParam.parse(req.params);
    res.json(await submissionService.listForChallenge(id));
  }),
);

// Registrations and teams for the administrator
challengesRouter.get(
  "/:id/participants",
  requireRole("ADMINISTRATOR", "MANAGEMENT"),
  asyncHandler(async (req, res) => {
    const { id } = idParam.parse(req.params);
    res.json(await participationService.listParticipants(id));
  }),
);

// UC-010 Generate Leaderboard - CS-03 (A7 Section 59.5)
challengesRouter.post(
  "/:id/leaderboard",
  requireRole("ADMINISTRATOR"),
  asyncHandler(async (req, res) => {
    const { id } = idParam.parse(req.params);
    res.json(await leaderboardService.generateLeaderboard(req.user!.id, id));
  }),
);

// FR-047 Leaderboard Access - staff any round (?round=N), everyone else the published final round
const roundQuery = z.object({ round: z.coerce.number().int().positive().optional() });
challengesRouter.get(
  "/:id/leaderboard",
  asyncHandler(async (req, res) => {
    const { id } = idParam.parse(req.params);
    res.json(await leaderboardService.getLeaderboard(req.user!, id, roundQuery.parse(req.query).round));
  }),
);

// CR-001 FR-061 Shortlist the top N of the current round into the next round
const shortlistBody = z.object({ count: z.number().int().positive() });
challengesRouter.post(
  "/:id/shortlist",
  requireRole("ADMINISTRATOR"),
  asyncHandler(async (req, res) => {
    const { id } = idParam.parse(req.params);
    res.json(await resultService.shortlist(req.user!.id, id, shortlistBody.parse(req.body).count));
  }),
);

// UC-011 Publish Results (FR-014, FR-048)
challengesRouter.post(
  "/:id/results",
  requireRole("ADMINISTRATOR"),
  asyncHandler(async (req, res) => {
    const { id } = idParam.parse(req.params);
    res.json(await resultService.publishResults(req.user!.id, id));
  }),
);
