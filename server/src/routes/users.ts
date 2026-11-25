// UC-002 Manage Users and Roles (FR-004). Administrators only (FR-005).
import { Router } from "express";
import { z } from "zod";
import { asyncHandler } from "../middleware/errorHandler.js";
import { requireAuth, requireRole } from "../middleware/auth.js";
import { ROLES } from "../domain/user.js";
import * as userService from "../services/userService.js";

export const usersRouter = Router();
usersRouter.use(requireAuth, requireRole("ADMINISTRATOR"));

const role = z.enum(ROLES);
const listQuery = z.object({ role: role.optional() });
const idParam = z.object({ id: z.coerce.number().int().positive() });

const newUserBody = z.object({
  name: z.string().trim().min(1, "Enter a name.").max(100),
  email: z.string().trim().email("Enter a valid email address."),
  role,
  password: z.string().min(8, "The initial password must be at least 8 characters.").max(72),
  studentId: z.string().trim().max(30).nullish(),
  staffId: z.string().trim().max(30).nullish(),
});

const changeBody = z
  .object({ role: role.optional(), isActive: z.boolean().optional() })
  .refine((b) => b.role !== undefined || b.isActive !== undefined, "Give a role or an active flag to change.");

// Active users, optionally of one role: used by the evaluator picker (FR-011).
usersRouter.get(
  "/",
  asyncHandler(async (req, res) => {
    res.json(await userService.listUsers(listQuery.parse(req.query).role));
  }),
);

// Every account with its status and what it is taking part in.
usersRouter.get(
  "/manage",
  asyncHandler(async (_req, res) => {
    res.json(await userService.listAllUsers());
  }),
);

usersRouter.post(
  "/",
  asyncHandler(async (req, res) => {
    res.status(201).json(await userService.createUser(req.user!.id, newUserBody.parse(req.body)));
  }),
);

// FR-004: assign a role; deactivate or reactivate an account.
usersRouter.patch(
  "/:id",
  asyncHandler(async (req, res) => {
    const { id } = idParam.parse(req.params);
    res.json(await userService.updateUser(req.user!.id, id, changeBody.parse(req.body)));
  }),
);
