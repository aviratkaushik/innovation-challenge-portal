import { Router } from "express";
import { z } from "zod";
import { config } from "../config.js";
import { asyncHandler } from "../middleware/errorHandler.js";
import { requireAuth, SESSION_COOKIE, signSession } from "../middleware/auth.js";
import * as authService from "../services/authService.js";

export const authRouter = Router();

const loginBody = z.object({ email: z.string().email(), password: z.string().min(1) });

// UC-001 Login
authRouter.post(
  "/login",
  asyncHandler(async (req, res) => {
    const { email, password } = loginBody.parse(req.body);
    const user = await authService.authenticate(email, password);
    res.cookie(SESSION_COOKIE, signSession({ id: user.id, role: user.role }), {
      httpOnly: true,
      sameSite: "lax",
      secure: config.isProduction,
      maxAge: 8 * 60 * 60 * 1000,
    });
    res.json(user);
  }),
);

// FR-003 Logout
authRouter.post("/logout", (_req, res) => {
  res.clearCookie(SESSION_COOKIE);
  res.status(204).end();
});

authRouter.get(
  "/me",
  requireAuth,
  asyncHandler(async (req, res) => {
    res.json(await authService.getUser(req.user!.id));
  }),
);
