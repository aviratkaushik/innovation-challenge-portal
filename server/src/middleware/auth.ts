// Authentication / RBAC filter (A6 Section 57.3): checks the session and role of every protected request.
// Enforces FR-005, NFR-004, NFR-005.
import type { RequestHandler } from "express";
import jwt from "jsonwebtoken";
import type { Role } from "@prisma/client";
import { config } from "../config.js";
import { AppError } from "../lib/errors.js";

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

export const requireAuth: RequestHandler = (req, _res, next) => {
  const token = req.cookies?.[SESSION_COOKIE];
  if (!token) return next(new AppError("UNAUTHENTICATED"));
  try {
    const payload = jwt.verify(token, config.jwtSecret) as jwt.JwtPayload;
    req.user = { id: Number(payload.sub), role: payload.role as Role };
    next();
  } catch {
    next(new AppError("UNAUTHENTICATED"));
  }
};

export const requireRole =
  (...roles: Role[]): RequestHandler =>
  (req, _res, next) => {
    if (!req.user) return next(new AppError("UNAUTHENTICATED"));
    if (!roles.includes(req.user.role)) return next(new AppError("FORBIDDEN"));
    next();
  };
