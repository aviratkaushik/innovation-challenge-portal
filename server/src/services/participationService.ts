// Challenge & Team Module, participant side (A5 component).
// UC-005 Register for Challenge (FR-021 to FR-025) and UC-006 Form or Join Team (FR-026 to FR-030).
// Every change locks the participant's registration row (and the team row) so concurrent requests
// cannot put someone in two teams or push a team over its maximum size.
import { Prisma } from "@prisma/client";
import { prisma } from "../lib/prisma.js";
import { audit } from "../lib/audit.js";
import { AppError } from "../lib/errors.js";
import { formatDateTime } from "../lib/format.js";
import { notifyUsers } from "./notificationService.js";
import { isRegistrationOpen, teamSizeAllowed } from "../domain/challenge.js";
import { isMembershipLocked, isTeamFormationOpen, nextLeader, normalizeInviteCode, teamSizeStatus } from "../domain/team.js";

type Tx = Prisma.TransactionClient;

async function findLiveChallenge(challengeId: number) {
  const challenge = await prisma.challenge.findUnique({ where: { id: challengeId } });
  if (!challenge || challenge.status === "DRAFT") throw new AppError("NOT_FOUND");
  return challenge;
}

async function lockRegistration(tx: Tx, challengeId: number, userId: number) {
  const rows = await tx.$queryRaw<{ id: number; status: string }[]>`
    SELECT id, status FROM registrations WHERE "challengeId" = ${challengeId} AND "participantId" = ${userId} FOR UPDATE`;
  if (rows[0]?.status !== "ACTIVE") throw new AppError("NOT_REGISTERED");
}

async function lockTeam(tx: Tx, teamId: number) {
  await tx.$queryRaw`SELECT id FROM teams WHERE id = ${teamId} FOR UPDATE`;
  const team = await tx.team.findUnique({
    where: { id: teamId },
    include: {
      challenge: true,
      submission: { select: { status: true } },
      memberships: { where: { status: "ACTIVE" }, orderBy: { joinedAt: "asc" } },
    },
  });
  if (!team || team.status !== "ACTIVE") throw new AppError("NOT_FOUND", "That team no longer exists.");
  return team;
}

function activeTeamOf(tx: Tx, userId: number, challengeId: number) {
  return tx.teamMembership.findFirst({
    where: { userId, status: "ACTIVE", team: { challengeId, status: "ACTIVE" } },
  });
}

const isUniqueViolation = (e: unknown) => e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002";

// ---------- What the participant sees on UI-02 (FR-020, FR-024, FR-030) ----------

export async function getMyStatus(userId: number, challengeId: number) {
  const challenge = await findLiveChallenge(challengeId);
  const now = new Date();
  const registration = await prisma.registration.findUnique({
    where: { challengeId_participantId: { challengeId, participantId: userId } },
    select: { status: true, registeredAt: true },
  });
  const membership = await prisma.teamMembership.findFirst({
    where: { userId, status: "ACTIVE", team: { challengeId, status: "ACTIVE" } },
    include: {
      team: {
        include: {
          submission: { select: { status: true } },
          memberships: {
            where: { status: "ACTIVE" },
            orderBy: { joinedAt: "asc" },
            include: { user: { select: { id: true, name: true, email: true } } },
          },
        },
      },
    },
  });

  const team = membership?.team;
  return {
    registration: registration?.status === "ACTIVE" ? registration : null,
    registrationOpen: isRegistrationOpen(challenge, now),
    teamFormationOpen: isTeamFormationOpen(challenge, now),
    team: team
      ? {
          id: team.id,
          name: team.name,
          inviteCode: team.inviteCode,
          isLeader: team.leaderId === userId,
          leaderId: team.leaderId,
          members: team.memberships.map((m) => ({ ...m.user, role: m.membershipRole, joinedAt: m.joinedAt })),
          size: teamSizeStatus(team.memberships.length, challenge),
          locked: isMembershipLocked(team.submission?.status),
          submissionStatus: team.submission?.status ?? null,
        }
      : null,
  };
}

// ---------- UC-005 Register / cancel (FR-021 to FR-025) ----------

export async function register(userId: number, challengeId: number) {
  const challenge = await findLiveChallenge(challengeId);
  if (!isRegistrationOpen(challenge, new Date())) throw new AppError("REGISTRATION_CLOSED"); // BR-002, BR-003

  try {
    await prisma.$transaction(async (tx) => {
      const existing = await tx.registration.findUnique({
        where: { challengeId_participantId: { challengeId, participantId: userId } },
      });
      if (existing?.status === "ACTIVE") throw new AppError("ALREADY_REGISTERED"); // BR-004, FR-023
      if (existing) {
        await tx.registration.update({ where: { id: existing.id }, data: { status: "ACTIVE", registeredAt: new Date() } });
      } else {
        await tx.registration.create({ data: { challengeId, participantId: userId } });
      }
      await audit(tx, userId, "REGISTERED", "Challenge", challengeId);
      // FR-050 registration notification
      await notifyUsers(tx, [userId], {
        type: "REGISTRATION_CONFIRMED",
        title: `Registered for ${challenge.title}`,
        body: `You are registered. Next, create or join a team of ${challenge.minTeamSize}–${challenge.maxTeamSize} and submit before ${formatDateTime(challenge.submissionDeadline)}.`,
        link: `/challenges/${challengeId}`,
        challengeId,
      });
    });
  } catch (e) {
    if (isUniqueViolation(e)) throw new AppError("ALREADY_REGISTERED");
    throw e;
  }
  return getMyStatus(userId, challengeId); // FR-024 confirmation
}

// FR-025: allowed while registration is open; leaves the participant's team first.
export async function cancelRegistration(userId: number, challengeId: number) {
  const challenge = await findLiveChallenge(challengeId);
  if (!isRegistrationOpen(challenge, new Date())) {
    throw new AppError("REGISTRATION_CLOSED", "Registration has closed, so it can no longer be cancelled.");
  }
  await prisma.$transaction(async (tx) => {
    await lockRegistration(tx, challengeId, userId);
    const membership = await activeTeamOf(tx, userId, challengeId);
    if (membership) await leaveInTx(tx, userId, membership.teamId);
    await tx.registration.update({
      where: { challengeId_participantId: { challengeId, participantId: userId } },
      data: { status: "CANCELLED" },
    });
    await audit(tx, userId, "REGISTRATION_CANCELLED", "Challenge", challengeId);
  });
  return getMyStatus(userId, challengeId);
}

// ---------- UC-006 Form or join a team (FR-026 to FR-030) ----------

export async function createTeam(userId: number, challengeId: number, name: string) {
  const challenge = await findLiveChallenge(challengeId);
  if (!isTeamFormationOpen(challenge, new Date())) throw new AppError("TEAM_FORMATION_CLOSED");

  try {
    await prisma.$transaction(async (tx) => {
      await lockRegistration(tx, challengeId, userId);
      if (await activeTeamOf(tx, userId, challengeId)) throw new AppError("ALREADY_IN_TEAM");
      const team = await tx.team.create({
        data: {
          challengeId,
          name,
          leaderId: userId,
          memberships: { create: { userId, membershipRole: "LEADER" } },
        },
      });
      await audit(tx, userId, "TEAM_CREATED", "Team", team.id, { challengeId });
    });
  } catch (e) {
    if (isUniqueViolation(e)) throw new AppError("TEAM_NAME_TAKEN");
    throw e;
  }
  return getMyStatus(userId, challengeId);
}

export async function joinTeam(userId: number, challengeId: number, inviteCode: string) {
  const found = await prisma.team.findUnique({ where: { inviteCode: normalizeInviteCode(inviteCode) } });
  if (!found || found.challengeId !== challengeId || found.status !== "ACTIVE") throw new AppError("INVALID_INVITE");

  await prisma.$transaction(async (tx) => {
    await lockRegistration(tx, challengeId, userId);
    const team = await lockTeam(tx, found.id);
    if (!isTeamFormationOpen(team.challenge, new Date())) throw new AppError("TEAM_FORMATION_CLOSED");
    if (await activeTeamOf(tx, userId, challengeId)) throw new AppError("ALREADY_IN_TEAM");
    if (isMembershipLocked(team.submission?.status)) throw new AppError("TEAM_LOCKED");
    if (teamSizeStatus(team.memberships.length, team.challenge).full) {
      throw new AppError("TEAM_FULL", `${team.name} already has the maximum of ${team.challenge.maxTeamSize} members.`); // BR-005
    }
    await tx.teamMembership.upsert({
      where: { teamId_userId: { teamId: team.id, userId } },
      create: { teamId: team.id, userId },
      update: { status: "ACTIVE", membershipRole: "MEMBER", joinedAt: new Date() },
    });
    await audit(tx, userId, "TEAM_JOINED", "Team", team.id);
  });
  return getMyStatus(userId, challengeId);
}

// FR-029: shared by "leave team" and "cancel registration".
async function leaveInTx(tx: Tx, userId: number, teamId: number) {
  const team = await lockTeam(tx, teamId);
  if (!team.memberships.some((m) => m.userId === userId)) throw new AppError("NOT_FOUND", "You are not in this team.");
  if (!isTeamFormationOpen(team.challenge, new Date())) throw new AppError("TEAM_FORMATION_CLOSED");
  if (isMembershipLocked(team.submission?.status)) throw new AppError("TEAM_LOCKED");

  await tx.teamMembership.update({ where: { teamId_userId: { teamId, userId } }, data: { status: "LEFT" } });
  if (team.leaderId === userId) {
    const successor = nextLeader(team.memberships, userId);
    if (successor) {
      await tx.team.update({ where: { id: teamId }, data: { leaderId: successor.userId } });
      await tx.teamMembership.update({ where: { id: successor.id }, data: { membershipRole: "LEADER" } });
    } else {
      await tx.team.update({ where: { id: teamId }, data: { status: "INACTIVE" } }); // last member left
    }
  }
  await audit(tx, userId, "TEAM_LEFT", "Team", teamId);
  return team.challengeId;
}

export async function leaveTeam(userId: number, teamId: number) {
  const challengeId = await prisma.$transaction((tx) => leaveInTx(tx, userId, teamId));
  return getMyStatus(userId, challengeId);
}

export async function removeMember(leaderId: number, teamId: number, memberId: number) {
  const challengeId = await prisma.$transaction(async (tx) => {
    const team = await lockTeam(tx, teamId);
    if (team.leaderId !== leaderId) throw new AppError("NOT_TEAM_LEADER");
    if (memberId === leaderId) throw new AppError("VALIDATION_ERROR", "Use “Leave team” to remove yourself.");
    if (!team.memberships.some((m) => m.userId === memberId)) throw new AppError("NOT_FOUND", "That person is not in this team.");
    if (!isTeamFormationOpen(team.challenge, new Date())) throw new AppError("TEAM_FORMATION_CLOSED");
    if (isMembershipLocked(team.submission?.status)) throw new AppError("TEAM_LOCKED");
    await tx.teamMembership.update({ where: { teamId_userId: { teamId, userId: memberId } }, data: { status: "LEFT" } });
    await audit(tx, leaderId, "TEAM_MEMBER_REMOVED", "Team", teamId, { memberId });
    return team.challengeId;
  });
  return getMyStatus(leaderId, challengeId);
}

export async function transferLeadership(leaderId: number, teamId: number, newLeaderId: number) {
  const challengeId = await prisma.$transaction(async (tx) => {
    const team = await lockTeam(tx, teamId);
    if (team.leaderId !== leaderId) throw new AppError("NOT_TEAM_LEADER");
    const target = team.memberships.find((m) => m.userId === newLeaderId);
    if (!target || newLeaderId === leaderId) throw new AppError("NOT_FOUND", "Choose another member of this team.");
    await tx.team.update({ where: { id: teamId }, data: { leaderId: newLeaderId } });
    await tx.teamMembership.update({ where: { teamId_userId: { teamId, userId: leaderId } }, data: { membershipRole: "MEMBER" } });
    await tx.teamMembership.update({ where: { id: target.id }, data: { membershipRole: "LEADER" } });
    await audit(tx, leaderId, "TEAM_LEADER_CHANGED", "Team", teamId, { newLeaderId });
    return team.challengeId;
  });
  return getMyStatus(leaderId, challengeId);
}

// ---------- IChallengeQuery.checkEligibility() - used by CS-01 Submit Proposal (I3) ----------

export async function checkEligibility(participantId: number, challengeId: number) {
  const challenge = await findLiveChallenge(challengeId);
  const registration = await prisma.registration.findUnique({
    where: { challengeId_participantId: { challengeId, participantId } },
  });
  const membership = await prisma.teamMembership.findFirst({
    where: { userId: participantId, status: "ACTIVE", team: { challengeId, status: "ACTIVE" } },
    include: { team: { include: { _count: { select: { memberships: { where: { status: "ACTIVE" } } } } } } },
  });
  return {
    registered: registration?.status === "ACTIVE",
    teamMember: Boolean(membership),
    teamSizeValid: membership ? teamSizeAllowed(challenge, membership.team._count.memberships) : false,
    teamId: membership?.teamId ?? null,
  };
}

// ---------- Administrator view of who is taking part (supports FR-055) ----------

export async function listParticipants(challengeId: number) {
  const challenge = await prisma.challenge.findUnique({ where: { id: challengeId } });
  if (!challenge) throw new AppError("NOT_FOUND");
  const [registrations, teams] = await Promise.all([
    prisma.registration.findMany({
      where: { challengeId, status: "ACTIVE" },
      orderBy: { registeredAt: "asc" },
      include: { participant: { select: { id: true, name: true, email: true } } },
    }),
    prisma.team.findMany({
      where: { challengeId, status: "ACTIVE" },
      orderBy: { createdAt: "asc" },
      include: {
        submission: { select: { status: true } },
        memberships: {
          where: { status: "ACTIVE" },
          orderBy: { joinedAt: "asc" },
          include: { user: { select: { id: true, name: true } } },
        },
      },
    }),
  ]);
  const inTeam = new Set(teams.flatMap((t) => t.memberships.map((m) => m.userId)));
  return {
    registrations: registrations.map((r) => ({ ...r.participant, registeredAt: r.registeredAt, inTeam: inTeam.has(r.participant.id) })),
    teams: teams.map((t) => ({
      id: t.id,
      name: t.name,
      leaderId: t.leaderId,
      members: t.memberships.map((m) => m.user),
      size: teamSizeStatus(t.memberships.length, challenge),
      submissionStatus: t.submission?.status ?? null,
    })),
  };
}
