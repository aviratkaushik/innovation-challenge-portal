import { Router } from "express";
import { z } from "zod";
import { asyncHandler } from "../middleware/errorHandler.js";
import { requireAuth, requireRole } from "../middleware/auth.js";
import * as userService from "../services/userService.js";

export const usersRouter = Router();
usersRouter.use(requireAuth, requireRole("ADMINISTRATOR"));

const listQuery = z.object({ role: z.enum(["PARTICIPANT", "EVALUATOR", "ADMINISTRATOR", "MANAGEMENT"]).optional() });

// Used by the evaluator picker (FR-011).
usersRouter.get(
  "/",
  asyncHandler(async (req, res) => {
    res.json(await userService.listUsers(listQuery.parse(req.query).role));
  }),
);
