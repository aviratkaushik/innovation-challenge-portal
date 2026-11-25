// Presentation / API layer (A6 Section 57). Requests flow: route -> RBAC middleware -> service -> Prisma.
import express from "express";
import cookieParser from "cookie-parser";
import cors from "cors";
import { config } from "./config.js";
import { errorHandler } from "./middleware/errorHandler.js";
import { authRouter } from "./routes/auth.js";
import { challengesRouter } from "./routes/challenges.js";
import { evaluatorRouter, submissionsRouter } from "./routes/submissions.js";
import { usersRouter } from "./routes/users.js";
import { teamsRouter } from "./routes/teams.js";
import { notificationsRouter } from "./routes/notifications.js";
import { reportsRouter } from "./routes/reports.js";

export function createApp() {
  const app = express();
  app.use(cors({ origin: config.clientOrigin, credentials: true }));
  app.use(express.json());
  app.use(cookieParser());

  app.get("/api/health", (_req, res) => {
    res.json({ status: "ok" });
  });
  app.use("/api/auth", authRouter);
  app.use("/api/challenges", challengesRouter);
  app.use("/api/submissions", submissionsRouter);
  app.use("/api/evaluator", evaluatorRouter);
  app.use("/api/users", usersRouter);
  app.use("/api/teams", teamsRouter);
  app.use("/api/notifications", notificationsRouter);
  app.use("/api/reports", reportsRouter);

  app.use(errorHandler);
  return app;
}
