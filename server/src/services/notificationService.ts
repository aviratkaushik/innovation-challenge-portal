// Results / Notification Module (A5 component) - INotificationService (A7 Section 58.6). Increment I7.
// In-app notifications for FR-050 to FR-054, the shortlisting announcement (CR-001 FR-064) and the
// administrator alert of UC-008 alt. 2. Notifications are written in the same transaction as the action
// that causes them, so a notification exists exactly when its action happened.
import type { NotificationType, Prisma } from "@prisma/client";
import { prisma } from "../lib/prisma.js";
import { AppError } from "../lib/errors.js";
import { formatDateTime } from "../lib/format.js";
import { dedupeKeyFor, reminderDue } from "../domain/notification.js";

type Db = Prisma.TransactionClient;

export interface NotificationInput {
  type: NotificationType;
  title: string;
  body: string;
  link?: string;
  challengeId?: number;
  dedupe?: string; // same key + same user → only one notification, ever
}

export async function notifyUsers(db: Db, userIds: number[], n: NotificationInput) {
  const ids = [...new Set(userIds)];
  if (ids.length === 0) return 0;
  const { count } = await db.notification.createMany({
    data: ids.map((userId) => ({
      userId,
      type: n.type,
      title: n.title,
      body: n.body,
      link: n.link ?? null,
      challengeId: n.challengeId ?? null,
      dedupeKey: dedupeKeyFor(n.dedupe, userId),
    })),
    skipDuplicates: true,
  });
  return count;
}

// INotificationService.notifyAdministrator(): the administrator who created the challenge.
export async function notifyAdministrator(db: Db, challengeId: number, n: Omit<NotificationInput, "challengeId">) {
  const ch = await db.challenge.findUnique({ where: { id: challengeId }, select: { createdById: true } });
  if (!ch) return 0;
  return notifyUsers(db, [ch.createdById], { ...n, challengeId });
}

// ---------- Recipients ----------

export async function registrantsOf(db: Db, challengeId: number) {
  const rows = await db.registration.findMany({ where: { challengeId, status: "ACTIVE" }, select: { participantId: true } });
  return rows.map((r) => r.participantId);
}

export async function evaluatorsOf(db: Db, challengeId: number) {
  const rows = await db.evaluationAssignment.findMany({ where: { challengeId, status: "ACTIVE" }, select: { evaluatorId: true } });
  return rows.map((r) => r.evaluatorId);
}

export async function activeParticipants(db: Db) {
  const rows = await db.user.findMany({ where: { role: "PARTICIPANT", isActive: true }, select: { id: true } });
  return rows.map((r) => r.id);
}

// Members of every team that has submitted a proposal, with their team and submission.
export async function participatingMembers(db: Db, challengeId: number) {
  const teams = await db.team.findMany({
    where: { challengeId, status: "ACTIVE", submission: { status: { not: "DRAFT" } } },
    select: {
      name: true,
      submission: { select: { id: true, round: true } },
      memberships: { where: { status: "ACTIVE" }, select: { userId: true } },
    },
  });
  return teams.map((t) => ({ teamName: t.name, submission: t.submission!, userIds: t.memberships.map((m) => m.userId) }));
}

// ---------- FR-051 deadline reminders (run on a timer by server.ts) ----------

export async function sendDeadlineReminders(now = new Date()) {
  let sent = 0;
  const open = await prisma.challenge.findMany({ where: { status: { in: ["PUBLISHED", "REGISTRATION_CLOSED"] } } });
  for (const ch of open) {
    const link = `/challenges/${ch.id}`;
    await prisma.$transaction(async (tx) => {
      if (ch.status === "PUBLISHED" && reminderDue(ch.registrationDeadline, now)) {
        const registered = new Set(await registrantsOf(tx, ch.id));
        const notRegistered = (await activeParticipants(tx)).filter((id) => !registered.has(id));
        sent += await notifyUsers(tx, notRegistered, {
          type: "DEADLINE_REMINDER",
          title: `Registration for ${ch.title} closes soon`,
          body: `Register before ${formatDateTime(ch.registrationDeadline)} to take part.`,
          link,
          challengeId: ch.id,
          dedupe: `reminder:registration:${ch.id}`,
        });
        const inTeam = new Set(
          (await tx.teamMembership.findMany({ where: { status: "ACTIVE", team: { challengeId: ch.id, status: "ACTIVE" } }, select: { userId: true } })).map(
            (m) => m.userId,
          ),
        );
        sent += await notifyUsers(tx, [...registered].filter((id) => !inTeam.has(id)), {
          type: "DEADLINE_REMINDER",
          title: `You are not in a team for ${ch.title} yet`,
          body: `Create or join a team — registration closes ${formatDateTime(ch.registrationDeadline)}.`,
          link,
          challengeId: ch.id,
          dedupe: `reminder:team:${ch.id}`,
        });
      }
      if (reminderDue(ch.submissionDeadline, now)) {
        // Teams that have not submitted yet (no proposal, or still a draft).
        const teams = await tx.team.findMany({
          where: { challengeId: ch.id, status: "ACTIVE", OR: [{ submission: null }, { submission: { status: "DRAFT" } }] },
          select: { memberships: { where: { status: "ACTIVE" }, select: { userId: true } } },
        });
        sent += await notifyUsers(tx, teams.flatMap((t) => t.memberships.map((m) => m.userId)), {
          type: "DEADLINE_REMINDER",
          title: `Submit your proposal for ${ch.title}`,
          body: `Your team has not submitted yet. The deadline is ${formatDateTime(ch.submissionDeadline)}.`,
          link: `/challenges/${ch.id}/submission`,
          challengeId: ch.id,
          dedupe: `reminder:submission:${ch.id}`,
        });
      }
    });
  }
  return sent;
}

// ---------- Reading notifications (any signed-in user, own notifications only) ----------

export async function listForUser(userId: number, limit = 30) {
  const [items, unreadCount] = await Promise.all([
    prisma.notification.findMany({
      where: { userId },
      orderBy: { createdAt: "desc" },
      take: limit,
      select: { id: true, type: true, title: true, body: true, link: true, readAt: true, createdAt: true },
    }),
    prisma.notification.count({ where: { userId, readAt: null } }),
  ]);
  return { items, unreadCount };
}

export async function markRead(userId: number, id: number) {
  const { count } = await prisma.notification.updateMany({ where: { id, userId, readAt: null }, data: { readAt: new Date() } });
  if (count === 0 && !(await prisma.notification.findFirst({ where: { id, userId } }))) throw new AppError("NOT_FOUND");
  return listForUser(userId);
}

export async function markAllRead(userId: number) {
  await prisma.notification.updateMany({ where: { userId, readAt: null }, data: { readAt: new Date() } });
  return listForUser(userId);
}
