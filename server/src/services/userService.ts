// UC-002 Manage Users and Roles (FR-004), plus the user lookups used by the evaluator picker (FR-011).
import bcrypt from "bcryptjs";
import { Prisma, type Role } from "@prisma/client";
import { prisma } from "../lib/prisma.js";
import { AppError } from "../lib/errors.js";
import { audit } from "../lib/audit.js";
import { checkUserChange, idsForRole, type Involvement, type UserChange } from "../domain/user.js";

// Challenges that are still running: taking part in one ties a user to their role.
const RUNNING = ["DRAFT", "PUBLISHED", "REGISTRATION_CLOSED", "UNDER_EVALUATION"] as const;

export function listUsers(role?: Role) {
  return prisma.user.findMany({
    where: { role, isActive: true },
    select: { id: true, name: true, email: true, role: true },
    orderBy: { name: "asc" },
  });
}

// Every account, active or not, with what it is taking part in (UI: Users and roles).
export async function listAllUsers() {
  const users = await prisma.user.findMany({
    select: { id: true, name: true, email: true, role: true, studentId: true, staffId: true, isActive: true, createdAt: true },
    orderBy: [{ isActive: "desc" }, { name: "asc" }],
  });
  const involvement = await involvementOf(users.map((u) => u.id));
  return users.map((u) => ({ ...u, ...(involvement.get(u.id) ?? { activeRegistrations: 0, activeAssignments: 0 }) }));
}

async function involvementOf(userIds: number[]) {
  const [registrations, assignments] = await Promise.all([
    prisma.registration.groupBy({
      by: ["participantId"],
      where: { participantId: { in: userIds }, status: "ACTIVE", challenge: { status: { in: [...RUNNING] } } },
      _count: true,
    }),
    prisma.evaluationAssignment.groupBy({
      by: ["evaluatorId"],
      where: { evaluatorId: { in: userIds }, status: "ACTIVE", challenge: { status: { in: [...RUNNING] } } },
      _count: true,
    }),
  ]);
  const map = new Map<number, Involvement>();
  const entry = (id: number) => map.get(id) ?? map.set(id, { activeRegistrations: 0, activeAssignments: 0 }).get(id)!;
  for (const r of registrations) entry(r.participantId).activeRegistrations = r._count;
  for (const a of assignments) entry(a.evaluatorId).activeAssignments = a._count;
  return map;
}

export interface NewUser {
  name: string;
  email: string;
  role: Role;
  password: string;
  studentId?: string | null;
  staffId?: string | null;
}

export async function createUser(actorId: number, input: NewUser) {
  const passwordHash = await bcrypt.hash(input.password, 10);
  try {
    return await prisma.$transaction(async (tx) => {
      const user = await tx.user.create({
        data: {
          name: input.name.trim(),
          email: input.email.trim().toLowerCase(),
          role: input.role,
          passwordHash,
          ...idsForRole(input.role, input),
        },
        select: { id: true, name: true, email: true, role: true, studentId: true, staffId: true, isActive: true, createdAt: true },
      });
      await audit(tx, actorId, "USER_CREATED", "User", user.id, { role: user.role });
      return user;
    });
  } catch (e) {
    if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002") throw new AppError("EMAIL_TAKEN");
    throw e;
  }
}

// FR-004: assign a role, and deactivate or reactivate an account.
export async function updateUser(actorId: number, userId: number, change: UserChange) {
  const target = await prisma.user.findUnique({ where: { id: userId }, select: { id: true, role: true, isActive: true } });
  if (!target) throw new AppError("NOT_FOUND");
  const involvement = (await involvementOf([userId])).get(userId) ?? { activeRegistrations: 0, activeAssignments: 0 };
  const refusal = checkUserChange(actorId, target, change, involvement);
  if (refusal) throw new AppError(refusal.code, refusal.message);

  return prisma.$transaction(async (tx) => {
    const updated = await tx.user.update({
      where: { id: userId },
      data: { role: change.role, isActive: change.isActive },
      select: { id: true, name: true, email: true, role: true, studentId: true, staffId: true, isActive: true, createdAt: true },
    });
    if (change.role !== undefined && change.role !== target.role) {
      await audit(tx, actorId, "USER_ROLE_CHANGED", "User", userId, { from: target.role, to: change.role });
    }
    if (change.isActive !== undefined && change.isActive !== target.isActive) {
      await audit(tx, actorId, change.isActive ? "USER_REACTIVATED" : "USER_DEACTIVATED", "User", userId);
    }
    return { ...updated, ...involvement };
  });
}

// Used by the RBAC filter on every request, so a role change or deactivation applies at once.
export function sessionUser(id: number) {
  return prisma.user.findUnique({ where: { id }, select: { id: true, role: true, isActive: true } });
}
