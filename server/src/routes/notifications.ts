// In-app notifications for the signed-in user (increment I7). Users only ever see their own.
import { Router } from "express";
import { z } from "zod";
import { asyncHandler } from "../middleware/errorHandler.js";
import { requireAuth } from "../middleware/auth.js";
import * as notificationService from "../services/notificationService.js";

export const notificationsRouter = Router();
notificationsRouter.use(requireAuth);

const idParam = z.object({ id: z.coerce.number().int().positive() });

notificationsRouter.get(
  "/",
  asyncHandler(async (req, res) => {
    res.json(await notificationService.listForUser(req.user!.id));
  }),
);

notificationsRouter.post(
  "/read-all",
  asyncHandler(async (req, res) => {
    res.json(await notificationService.markAllRead(req.user!.id));
  }),
);

notificationsRouter.post(
  "/:id/read",
  asyncHandler(async (req, res) => {
    const { id } = idParam.parse(req.params);
    res.json(await notificationService.markRead(req.user!.id, id));
  }),
);
