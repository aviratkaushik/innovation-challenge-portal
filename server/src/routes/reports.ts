// Reports and the administrative dashboard (increment I7b: FR-055 to FR-059).
// Administrators and management only (FR-005, NFR-005); participants and evaluators get 403 (MSG-13).
import { Router } from "express";
import { z } from "zod";
import { asyncHandler } from "../middleware/errorHandler.js";
import { requireAuth, requireRole } from "../middleware/auth.js";
import * as reportService from "../services/reportService.js";

export const reportsRouter = Router();
reportsRouter.use(requireAuth);

const idParam = z.object({ id: z.coerce.number().int().positive() });
const roundQuery = z.object({ round: z.coerce.number().int().positive().optional() });
const sectionParam = z.object({ section: z.enum(["participation", "submissions", "evaluation"]) });

function sendCsv(res: import("express").Response, filename: string, csv: string) {
  res.setHeader("Content-Type", "text/csv; charset=utf-8");
  res.setHeader("Content-Disposition", `attachment; filename="${filename}"`);
  res.send("﻿" + csv); // byte-order mark so Excel reads names with accents correctly
}

// FR-059 Administrative dashboard
reportsRouter.get(
  "/dashboard",
  requireRole("ADMINISTRATOR"),
  asyncHandler(async (_req, res) => {
    res.json(await reportService.adminDashboard());
  }),
);

// FR-058 Innovation activity report
reportsRouter.get(
  "/activity",
  requireRole("MANAGEMENT", "ADMINISTRATOR"),
  asyncHandler(async (_req, res) => {
    res.json(await reportService.activityReport());
  }),
);

reportsRouter.get(
  "/activity.csv",
  requireRole("MANAGEMENT", "ADMINISTRATOR"),
  asyncHandler(async (_req, res) => {
    sendCsv(res, "innovation-activity.csv", await reportService.activityReportCsv());
  }),
);

// FR-055 participation, FR-056 submissions, FR-057 evaluation - one challenge (?round=N for evaluation)
reportsRouter.get(
  "/challenges/:id",
  requireRole("ADMINISTRATOR", "MANAGEMENT"),
  asyncHandler(async (req, res) => {
    const { id } = idParam.parse(req.params);
    res.json(await reportService.challengeReport(id, roundQuery.parse(req.query).round));
  }),
);

reportsRouter.get(
  "/challenges/:id/:section.csv",
  requireRole("ADMINISTRATOR", "MANAGEMENT"),
  asyncHandler(async (req, res) => {
    const { id } = idParam.parse(req.params);
    const { section } = sectionParam.parse(req.params);
    const csv = await reportService.challengeReportCsv(id, section, roundQuery.parse(req.query).round);
    sendCsv(res, `challenge-${id}-${section}.csv`, csv);
  }),
);
