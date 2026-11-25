// Authentication / RBAC filter (A6 Section 57.3): checks the session and role of every protected request.
// Enforces FR-005, NFR-004, NFR-005.
import type { RequestHandler } from "express";
import jwt from "jsonwebtoken";
import type { Role } from "@prisma/client";
import { config } from "../config.js";
import { AppError } from "../lib/errors.js";
import { sessionUser } from "../services/userService.js";

export const SESSION_COOKIE = "icmp_session";

export interface SessionUser {
  id: number;
  role: Role;
}

declare global {
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace Express {
    interface Request {
      user?: SessionUser;
    }
  }
}

export function signSession(user: SessionUser): string {
  return jwt.sign({ sub: String(user.id), role: user.role }, config.jwtSecret, { expiresIn: "8h" });
}

// The token proves who the user is; their role and active flag are read from the database on each
// request, so a role change or deactivation by an administrator (FR-004) applies at once.
export const requireAuth: RequestHandler = (req, _res, next) => {
  const token = req.cookies?.[SESSION_COOKIE];
  if (!token) return next(new AppError("UNAUTHENTICATED"));
  let id: number;
  try {
    id = Number((jwt.verify(token, config.jwtSecret) as jwt.JwtPayload).sub);
  } catch {
    return next(new AppError("UNAUTHENTICATED"));
  }
  sessionUser(id)
    .then((user) => {
      if (!user || !user.isActive) return next(new AppError("UNAUTHENTICATED"));
      req.user = { id: user.id, role: user.role };
      next();
    })
    .catch(next);
};

export const requireRole =
  (...roles: Role[]): RequestHandler =>
  (req, _res, next) => {
    if (!req.user) return next(new AppError("UNAUTHENTICATED"));
    if (!roles.includes(req.user.role)) return next(new AppError("FORBIDDEN"));
    next();
  };
