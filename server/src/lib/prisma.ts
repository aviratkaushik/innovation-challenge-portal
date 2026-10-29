// Data Access layer entry point (A6 Section 57). Prisma's generated client acts as IRepository<T>.
import { PrismaClient } from "@prisma/client";

export const prisma = new PrismaClient();
