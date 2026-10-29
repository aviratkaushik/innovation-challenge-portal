// IAuthService (A7 Section 58.6). FR-001 to FR-003.
import bcrypt from "bcryptjs";
import type { User } from "@prisma/client";
import { prisma } from "../lib/prisma.js";
import { AppError } from "../lib/errors.js";

export async function authenticate(email: string, password: string) {
  const user = await prisma.user.findUnique({ where: { email: email.toLowerCase() } });
  // Same error whether the email or the password is wrong (FR-002).
  if (!user || !user.isActive || !(await bcrypt.compare(password, user.passwordHash))) {
    throw new AppError("INVALID_CREDENTIALS");
  }
  return toPublicUser(user);
}

export async function getUser(id: number) {
  const user = await prisma.user.findUnique({ where: { id } });
  if (!user) throw new AppError("UNAUTHENTICATED");
  return toPublicUser(user);
}

function toPublicUser(user: Pick<User, "id" | "name" | "email" | "role">) {
  return { id: user.id, name: user.name, email: user.email, role: user.role };
}
