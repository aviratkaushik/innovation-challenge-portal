// Reporting Module (increment I7b): FR-055 to FR-059.
// Read-only: builds reports from the same tables the other modules write. Rules (percentages, the
// dashboard's "needs attention" step, CSV escaping) live in domain/report.ts.
import type { ChallengeStatus, SubmissionStatus } from "@prisma/client";
import { prisma } from "../lib/prisma.js";
import { AppError } from "../lib/errors.js";
import { weightedTotal } from "../domain/scoring.js";
import { teamSizeAllowed } from "../domain/challenge.js";
import { attentionFor, countBy, describeAction, monthKey, percent, recentMonths, summarize, toCsv, upcomingDeadline } from "../domain/report.js";

const CHALLENGE_STATUSES: ChallengeStatus[] = ["DRAFT", "PUBLISHED", "REGISTRATION_CLOSED", "UNDER_EVALUATION", "RESULTS_PUBLISHED", "COMPLETED", "CANCELLED"];
const SUBMISSION_STATUSES: SubmissionStatus[] = ["DRAFT", "SUBMITTED", "UNDER_EVALUATION", "EVALUATED"];
const SUBMITTED: SubmissionStatus[] = ["SUBMITTED", "UNDER_EVALUATION", "EVALUATED"];
const FINAL_BOARD = ["PUBLISHED", "ARCHIVED"] as const;
const LIST_ORDER: ChallengeStatus[] = ["UNDER_EVALUATION", "REGISTRATION_CLOSED", "PUBLISHED", "RESULTS_PUBLISHED", "COMPLETED", "CANCELLED"];

// ---------- One challenge: FR-055 participation, FR-056 submissions, FR-057 evaluation ----------

async function loadChallenge(challengeId: number) {
  const challenge = await prisma.challenge.findUnique({
    where: { id: challengeId },
    select: {
      id: true,
      title: true,
      category: true,
      status: true,
      currentRound: true,
      minTeamSize: true,
      maxTeamSize: true,
      registrationDeadline: true,
      submissionDeadline: true,
    },
  });
  if (!challenge) throw new AppError("NOT_FOUND");
  return challenge;
}

type ChallengeRow = Awaited<ReturnType<typeof loadChallenge>>;

async function participation(ch: ChallengeRow) {
  const [registrations, teams] = await Promise.all([
    prisma.registration.findMany({
      where: { challengeId: ch.id },
      orderBy: { registeredAt: "asc" },
      select: { status: true, registeredAt: true, participant: { select: { id: true, name: true, email: true, studentId: true } } },
    }),
    prisma.team.findMany({
      where: { challengeId: ch.id, status: "ACTIVE" },
      orderBy: { createdAt: "asc" },
      select: {
        name: true,
        createdAt: true,
        leaderId: true,
        submission: { select: { status: true } },
        memberships: { where: { status: "ACTIVE" }, orderBy: { joinedAt: "asc" }, select: { user: { select: { id: true, name: true } } } },
      },
    }),
  ]);
  const active = registrations.filter((r) => r.status === "ACTIVE");
  const teamOf = new Map(teams.flatMap((t) => t.memberships.map((m) => [m.user.id, t.name] as const)));
  const teamRows = teams.map((t) => {
    const size = t.memberships.length;
    return {
      name: t.name,
      leader: t.memberships.find((m) => m.user.id === t.leaderId)?.user.name ?? null,
      members: t.memberships.map((m) => m.user.name),
      size,
      sizeOk: teamSizeAllowed(ch, size),
      submissionStatus: t.submission?.status ?? null,
      createdAt: t.createdAt,
    };
  });
  const sizes = countBy(teamRows, (t) => String(t.size));
  return {
    registrations: { active: active.length, cancelled: registrations.length - active.length },
    participantsInTeams: active.filter((r) => teamOf.has(r.participant.id)).length,
    participantsWithoutTeam: active.filter((r) => !teamOf.has(r.participant.id)).length,
    teams: { total: teamRows.length, withinSizeRule: teamRows.filter((t) => t.sizeOk).length },
    teamSizes: Object.entries(sizes)
      .map(([size, teams]) => ({ size: Number(size), teams }))
      .sort((a, b) => a.size - b.size),
    teamRows,
    participants: active.map((r) => ({
      name: r.participant.name,
      email: r.participant.email,
      studentId: r.participant.studentId,
      registeredAt: r.registeredAt,
      team: teamOf.get(r.participant.id) ?? null,
    })),
  };
}

async function submissions(ch: ChallengeRow) {
  const teams = await prisma.team.findMany({
    where: { challengeId: ch.id, status: "ACTIVE" },
    orderBy: { createdAt: "asc" },
    select: {
      name: true,
      submission: {
        select: {
          id: true,
          projectTitle: true,
          status: true,
          round: true,
          submittedAt: true,
          updatedAt: true,
          proposalLink: true,
          presentationLink: true,
          sourceCodeLink: true,
        },
      },
    },
  });
  const withSubmission = teams.flatMap((t) => (t.submission ? [t.submission] : []));
  const submitted = withSubmission.filter((s) => SUBMITTED.includes(s.status));
  return {
    teams: teams.length,
    notStarted: teams.length - withSubmission.length,
    byStatus: countBy(withSubmission, (s) => s.status, SUBMISSION_STATUSES),
    submitted: submitted.length,
    submissionRate: percent(submitted.length, teams.length),
    shortlisted: ch.currentRound > 1 ? submitted.filter((s) => s.round >= ch.currentRound).length : null,
    rows: teams.map((t) => ({
      teamName: t.name,
      submissionId: t.submission?.id ?? null,
      projectTitle: t.submission?.projectTitle || null,
      status: t.submission?.status ?? null,
      round: t.submission?.round ?? null,
      submittedAt: t.submission?.submittedAt ?? null,
      lastUpdated: t.submission?.updatedAt ?? null,
      links: {
        proposal: Boolean(t.submission?.proposalLink),
        presentation: Boolean(t.submission?.presentationLink),
        sourceCode: Boolean(t.submission?.sourceCodeLink),
      },
    })),
  };
}

// FR-057: one round's evaluation progress and scores. Counts only saved evaluations by evaluators who
// are still assigned, for proposals that reached the round - the same rule the leaderboard uses (CS-03).
async function evaluation(ch: ChallengeRow, requestedRound?: number) {
  const round = requestedRound && requestedRound >= 1 && requestedRound <= ch.currentRound ? requestedRound : ch.currentRound;
  const [rubric, assignments, subs] = await Promise.all([
    prisma.rubric.findUnique({ where: { challengeId: ch.id }, include: { criteria: { orderBy: { id: "asc" } } } }),
    prisma.evaluationAssignment.findMany({
      where: { challengeId: ch.id, status: "ACTIVE" },
      orderBy: { assignedAt: "asc" },
      select: { evaluator: { select: { id: true, name: true } } },
    }),
    prisma.submission.findMany({
      where: { challengeId: ch.id, status: { in: SUBMITTED }, round: { gte: round } },
      orderBy: { submittedAt: "asc" },
      select: {
        id: true,
        projectTitle: true,
        team: { select: { name: true } },
        evaluations: { where: { status: "SAVED", round }, select: { evaluatorId: true, scores: true } },
      },
    }),
  ]);
  const criteria = rubric?.criteria ?? [];
  const evaluators = assignments.map((a) => a.evaluator);
  const assigned = new Set(evaluators.map((e) => e.id));

  const scored = subs.map((s) => {
    const valid = s.evaluations.filter((e) => assigned.has(e.evaluatorId));
    return {
      ...s,
      valid: valid.map((e) => {
        const byCriterion = new Map(e.scores.map((sc) => [sc.criterionId, sc.score]));
        return { evaluatorId: e.evaluatorId, byCriterion, total: weightedTotal(criteria, byCriterion) };
      }),
    };
  });
  const all = scored.flatMap((s) => s.valid);
  const required = subs.length * evaluators.length;

  return {
    round,
    rounds: Array.from({ length: ch.currentRound }, (_, i) => i + 1),
    rubric: rubric ? { title: rubric.title, status: rubric.status } : null,
    evaluatorsAssigned: evaluators.length,
    submissions: subs.length,
    required,
    saved: all.length,
    pending: Math.max(0, required - all.length),
    completion: percent(all.length, required),
    scores: summarize(all.map((e) => e.total)),
    byEvaluator: evaluators.map((ev) => {
      const mine = all.filter((e) => e.evaluatorId === ev.id);
      return { name: ev.name, saved: mine.length, pending: subs.length - mine.length, ...pick(summarize(mine.map((e) => e.total))) };
    }),
    bySubmission: scored.map((s) => ({
      teamName: s.team.name,
      projectTitle: s.projectTitle,
      saved: s.valid.length,
      required: evaluators.length,
      ...summarize(s.valid.map((e) => e.total)),
    })),
    byCriterion: criteria.map((c) => {
      const values = all.flatMap((e) => (e.byCriterion.has(c.id) ? [e.byCriterion.get(c.id)!] : []));
      const avg = summarize(values).average;
      return { label: c.label, weight: c.weight, maxScore: c.maxScore, average: avg, averagePercent: avg === null ? null : percent(avg, c.maxScore) };
    }),
  };
}

const pick = (s: ReturnType<typeof summarize>) => ({ average: s.average, min: s.min, max: s.max });

export async function challengeReport(challengeId: number, round?: number) {
  const ch = await loadChallenge(challengeId);
  const [p, s, e] = await Promise.all([participation(ch), submissions(ch), evaluation(ch, round)]);
  return {
    challenge: { id: ch.id, title: ch.title, category: ch.category, status: ch.status, currentRound: ch.currentRound, minTeamSize: ch.minTeamSize, maxTeamSize: ch.maxTeamSize },
    generatedAt: new Date(),
    participation: p,
    submissions: s,
    evaluation: e,
  };
}

export type ReportSection = "participation" | "submissions" | "evaluation";

/** CSV download of one section of the challenge report (opens in Excel / Sheets). */
export async function challengeReportCsv(challengeId: number, section: ReportSection, round?: number) {
  const ch = await loadChallenge(challengeId);
  if (section === "participation") {
    const p = await participation(ch);
    return toCsv(
      ["Participant", "Email", "Student ID", "Registered at", "Team"],
      p.participants.map((r) => [r.name, r.email, r.studentId, r.registeredAt, r.team]),
    );
  }
  if (section === "submissions") {
    const s = await submissions(ch);
    return toCsv(
      ["Team", "Project title", "Status", "Round reached", "Submitted at", "Proposal link", "Presentation link", "Source code link"],
      s.rows.map((r) => [
        r.teamName,
        r.projectTitle,
        r.status ?? "NOT_STARTED",
        r.round,
        r.submittedAt,
        r.links.proposal ? "yes" : "no",
        r.links.presentation ? "yes" : "no",
        r.links.sourceCode ? "yes" : "no",
      ]),
    );
  }
  const e = await evaluation(ch, round);
  return toCsv(
    ["Round", "Team", "Project title", "Evaluations saved", "Evaluations required", "Average total", "Lowest", "Highest"],
    e.bySubmission.map((r) => [e.round, r.teamName, r.projectTitle, r.saved, r.required, r.average, r.min, r.max]),
  );
}

// ---------- FR-058 Innovation activity report (management) ----------

export async function activityReport(now = new Date()) {
  const months = recentMonths(now, 6);
  const since = new Date(now.getTime() - 200 * 86_400_000); // safely covers the six months above
  const [challenges, registrations, submittedRecent, recentRegs, evaluationsSaved, boards] = await Promise.all([
    prisma.challenge.findMany({
      orderBy: { createdAt: "desc" },
      select: {
        id: true,
        title: true,
        category: true,
        status: true,
        currentRound: true,
        _count: { select: { registrations: { where: { status: "ACTIVE" } }, teams: { where: { status: "ACTIVE" } } } },
        submissions: { select: { status: true } },
      },
    }),
    prisma.registration.findMany({ where: { status: "ACTIVE" }, select: { participantId: true } }),
    prisma.submission.findMany({ where: { submittedAt: { gte: since } }, select: { submittedAt: true } }),
    prisma.registration.findMany({ where: { registeredAt: { gte: since } }, select: { registeredAt: true } }),
    prisma.evaluation.count({ where: { status: "SAVED" } }),
    // FR-049 historical records: the winner of each challenge comes from its published final leaderboard.
    prisma.leaderboard.findMany({
      where: { status: { in: [...FINAL_BOARD] } },
      orderBy: { round: "desc" },
      select: {
        challengeId: true,
        entries: {
          where: { rank: 1 },
          select: { aggregateScore: true, submission: { select: { projectTitle: true, team: { select: { name: true } } } } },
        },
      },
    }),
  ]);

  const winners = new Map<number, { team: string; project: string; score: number }[]>();
  for (const b of boards) {
    if (winners.has(b.challengeId)) continue; // highest round first
    winners.set(
      b.challengeId,
      b.entries.map((e) => ({ team: e.submission.team.name, project: e.submission.projectTitle, score: e.aggregateScore })),
    );
  }

  // Drafts are the administrator's work in progress: counted, but not listed. Running challenges come first.
  const visible = challenges
    .filter((c) => c.status !== "DRAFT")
    .sort((a, b) => LIST_ORDER.indexOf(a.status) - LIST_ORDER.indexOf(b.status));
  const rows = visible.map((c) => {
    const submitted = c.submissions.filter((s) => SUBMITTED.includes(s.status)).length;
    return {
      id: c.id,
      title: c.title,
      category: c.category ?? "Uncategorised",
      status: c.status,
      registrations: c._count.registrations,
      teams: c._count.teams,
      submitted,
      submissionRate: percent(submitted, c._count.teams),
      rounds: c.currentRound,
      winners: winners.get(c.id) ?? [],
    };
  });

  const categories = new Map<string, { category: string; challenges: number; registrations: number; teams: number; submitted: number }>();
  for (const r of rows) {
    const cat = categories.get(r.category) ?? { category: r.category, challenges: 0, registrations: 0, teams: 0, submitted: 0 };
    cat.challenges += 1;
    cat.registrations += r.registrations;
    cat.teams += r.teams;
    cat.submitted += r.submitted;
    categories.set(r.category, cat);
  }

  const regsByMonth = countBy(recentRegs, (r) => monthKey(r.registeredAt), months);
  const subsByMonth = countBy(submittedRecent, (s) => monthKey(s.submittedAt!), months);
  const byStatus = countBy(challenges, (c) => c.status, CHALLENGE_STATUSES);
  const totalTeams = rows.reduce((n, r) => n + r.teams, 0);
  const totalSubmitted = rows.reduce((n, r) => n + r.submitted, 0);

  return {
    generatedAt: now,
    totals: {
      challenges: visible.length,
      drafts: byStatus.DRAFT,
      running: byStatus.PUBLISHED + byStatus.REGISTRATION_CLOSED + byStatus.UNDER_EVALUATION,
      finished: byStatus.RESULTS_PUBLISHED + byStatus.COMPLETED,
      cancelled: byStatus.CANCELLED,
      participants: new Set(registrations.map((r) => r.participantId)).size,
      registrations: registrations.length,
      teams: totalTeams,
      submitted: totalSubmitted,
      submissionRate: percent(totalSubmitted, totalTeams),
      evaluationsSaved,
    },
    byStatus,
    byCategory: [...categories.values()].sort((a, b) => b.registrations - a.registrations || a.category.localeCompare(b.category)),
    monthly: months.map((m) => ({ month: m, registrations: regsByMonth[m] ?? 0, submissions: subsByMonth[m] ?? 0 })),
    challenges: rows,
  };
}

export async function activityReportCsv() {
  const r = await activityReport();
  return toCsv(
    ["Challenge", "Category", "Status", "Registrations", "Teams", "Proposals submitted", "Submission rate %", "Rounds", "Winner", "Winning project", "Winning score"],
    r.challenges.map((c) => [
      c.title,
      c.category,
      c.status,
      c.registrations,
      c.teams,
      c.submitted,
      c.submissionRate,
      c.rounds,
      c.winners.map((w) => w.team).join(" / "),
      c.winners.map((w) => w.project).join(" / "),
      c.winners[0]?.score ?? null,
    ]),
  );
}

// ---------- FR-059 Administrative dashboard ----------

export async function adminDashboard(now = new Date()) {
  const [challenges, recent] = await Promise.all([
    prisma.challenge.findMany({
      where: { status: { notIn: ["COMPLETED", "CANCELLED"] } },
      orderBy: { updatedAt: "desc" },
      select: {
        id: true,
        title: true,
        status: true,
        currentRound: true,
        registrationDeadline: true,
        submissionDeadline: true,
        rubric: { select: { status: true, _count: { select: { criteria: true } } } },
        assignments: { where: { status: "ACTIVE" }, select: { evaluatorId: true } },
        leaderboards: { orderBy: { round: "desc" }, take: 1, select: { round: true, status: true } },
        _count: { select: { registrations: { where: { status: "ACTIVE" } }, teams: { where: { status: "ACTIVE" } } } },
        submissions: {
          select: { status: true, round: true, evaluations: { where: { status: "SAVED" }, select: { evaluatorId: true, round: true } } },
        },
      },
    }),
    prisma.auditLog.findMany({
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      take: 12,
      select: { id: true, action: true, entity: true, entityId: true, createdAt: true, actor: { select: { name: true, role: true } } },
    }),
  ]);

  const rows = challenges.map((c) => {
    const assigned = new Set(c.assignments.map((a) => a.evaluatorId));
    const inRound = c.submissions.filter((s) => SUBMITTED.includes(s.status) && s.round >= c.currentRound);
    const saved = inRound.reduce(
      (n, s) => n + s.evaluations.filter((e) => e.round === c.currentRound && assigned.has(e.evaluatorId)).length,
      0,
    );
    const required = inRound.length * assigned.size;
    const board = c.leaderboards[0]?.round === c.currentRound ? c.leaderboards[0].status : null;
    const input = {
      status: c.status,
      registrationDeadline: c.registrationDeadline,
      submissionDeadline: c.submissionDeadline,
      hasActiveRubric: c.rubric?.status === "ACTIVE" && c.rubric._count.criteria > 0,
      evaluatorsAssigned: assigned.size,
      evaluationsPending: Math.max(0, required - saved),
      submissionsToEvaluate: inRound.length,
      leaderboardStatus: board,
    };
    return {
      id: c.id,
      title: c.title,
      status: c.status,
      registrations: c._count.registrations,
      teams: c._count.teams,
      submitted: c.submissions.filter((s) => SUBMITTED.includes(s.status)).length,
      evaluation: c.status === "UNDER_EVALUATION" ? { round: c.currentRound, saved, required } : null,
      attention: attentionFor(input, now),
      deadline: upcomingDeadline(input, now, 14),
    };
  });

  const counts = countBy(
    await prisma.challenge.findMany({ select: { status: true } }),
    (c) => c.status,
    CHALLENGE_STATUSES,
  );

  return {
    generatedAt: now,
    counts,
    attention: rows
      .filter((r) => r.attention)
      .sort((a, b) => (a.attention!.level === b.attention!.level ? 0 : a.attention!.level === "action" ? -1 : 1))
      .map((r) => ({ challengeId: r.id, title: r.title, status: r.status, ...r.attention! })),
    deadlines: rows
      .filter((r) => r.deadline)
      .sort((a, b) => a.deadline!.at.getTime() - b.deadline!.at.getTime())
      .map((r) => ({ challengeId: r.id, title: r.title, ...r.deadline! })),
    active: rows.filter((r) => r.status !== "DRAFT"),
    recentActivity: await withChallenges(recent),
  };
}

// Names the challenge each audit entry belongs to (entries point at a challenge, team or submission).
async function withChallenges(
  entries: { id: number; action: string; entity: string; entityId: number | null; createdAt: Date; actor: { name: string; role: string } | null }[],
) {
  const ids = (entity: string) => [...new Set(entries.filter((e) => e.entity === entity && e.entityId).map((e) => e.entityId!))];
  const [teams, subs] = await Promise.all([
    prisma.team.findMany({ where: { id: { in: ids("Team") } }, select: { id: true, challengeId: true } }),
    prisma.submission.findMany({ where: { id: { in: ids("Submission") } }, select: { id: true, challengeId: true } }),
  ]);
  const teamChallenge = new Map(teams.map((t) => [t.id, t.challengeId]));
  const subChallenge = new Map(subs.map((s) => [s.id, s.challengeId]));
  const challengeIdOf = (e: (typeof entries)[number]) =>
    e.entity === "Challenge" ? e.entityId : e.entity === "Team" ? teamChallenge.get(e.entityId!) : subChallenge.get(e.entityId!);
  const titles = new Map(
    (
      await prisma.challenge.findMany({
        where: { id: { in: entries.map(challengeIdOf).filter((id): id is number => typeof id === "number") } },
        select: { id: true, title: true },
      })
    ).map((c) => [c.id, c.title]),
  );
  return entries.map((e) => {
    const challengeId = challengeIdOf(e) ?? null;
    return {
      id: e.id,
      who: e.actor?.name ?? "System",
      role: e.actor?.role ?? null,
      what: describeAction(e.action),
      challenge: challengeId && titles.has(challengeId) ? { id: challengeId, title: titles.get(challengeId)! } : null,
      at: e.createdAt,
    };
  });
}
