// FR-029 Manage team membership.
import { Router } from "express";
import { z } from "zod";
import { asyncHandler } from "../middleware/errorHandler.js";
import { requireAuth, requireRole } from "../middleware/auth.js";
import * as participationService from "../services/participationService.js";

export const teamsRouter = Router();
teamsRouter.use(requireAuth, requireRole("PARTICIPANT"));

const teamParam = z.object({ teamId: z.coerce.number().int().positive() });
const memberParam = teamParam.extend({ userId: z.coerce.number().int().positive() });
const leaderBody = z.object({ userId: z.number().int().positive() });

teamsRouter.post(
  "/:teamId/leave",
  asyncHandler(async (req, res) => {
    const { teamId } = teamParam.parse(req.params);
    res.json(await participationService.leaveTeam(req.user!.id, teamId));
  }),
);

teamsRouter.delete(
  "/:teamId/members/:userId",
  asyncHandler(async (req, res) => {
    const { teamId, userId } = memberParam.parse(req.params);
    res.json(await participationService.removeMember(req.user!.id, teamId, userId));
  }),
);

teamsRouter.put(
  "/:teamId/leader",
  asyncHandler(async (req, res) => {
    const { teamId } = teamParam.parse(req.params);
    res.json(await participationService.transferLeadership(req.user!.id, teamId, leaderBody.parse(req.body).userId));
  }),
);
