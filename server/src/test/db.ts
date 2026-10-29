// Helpers for integration tests that use the real (test) database.
import type { Role } from "@prisma/client";
import { prisma } from "../lib/prisma.js";
import { SESSION_COOKIE, signSession } from "../middleware/auth.js";

export async function resetDatabase() {
  const tables = await prisma.$queryRaw<{ tablename: string }[]>`
    SELECT tablename FROM pg_tables WHERE schemaname = 'public' AND tablename <> '_prisma_migrations'`;
  const list = tables.map((t) => `"${t.tablename}"`).join(", ");
  await prisma.$executeRawUnsafe(`TRUNCATE TABLE ${list} RESTART IDENTITY CASCADE`);
}

export async function createUser(role: Role, name = role.toLowerCase()) {
  const user = await prisma.user.create({
    data: { name, email: `${name}@test.local`, role, passwordHash: "not-used-in-tests" },
  });
  return { user, cookie: `${SESSION_COOKIE}=${signSession({ id: user.id, role })}` };
}
