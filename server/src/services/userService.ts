// User lookups for administrators. TODO(UC-002): full user and role management (FR-004).
import type { Role } from "@prisma/client";
import { prisma } from "../lib/prisma.js";

export function listUsers(role?: Role) {
  return prisma.user.findMany({
    where: { role, isActive: true },
    select: { id: true, name: true, email: true, role: true },
    orderBy: { name: "asc" },
  });
}
