// Demo data for presenting the portal: seven challenges covering every lifecycle state (draft, open,
// registration closed, under evaluation, two-round shortlisting with published results, completed, cancelled).
// Run with `npm run db:seed -w server`. It WIPES the database first so the demo always starts clean.
// Test accounts only - every seeded user has the password below. Do not reuse it anywhere real.
import bcrypt from "bcryptjs";
import { PrismaClient, type ChallengeStatus, type LeaderboardStatus, type NotificationType, type Role, type SubmissionStatus } from "@prisma/client";
import { average, rankEntries, shortlistCut, weightedTotal } from "../src/domain/scoring.js";

const prisma = new PrismaClient();
const DEMO_PASSWORD = "demo1234";

const HOUR = 60 * 60 * 1000;
const DAY = 24 * HOUR;
const NOW = Date.now();
const at = (days: number, hours = 0) => new Date(NOW + days * DAY + hours * HOUR);

// The four-criterion rubric from the A7 UI-06 wireframe.
const STANDARD_RUBRIC = [
  { label: "Innovation", weight: 30, maxScore: 10 },
  { label: "Feasibility", weight: 25, maxScore: 10 },
  { label: "Technical depth", weight: 25, maxScore: 10 },
  { label: "Presentation", weight: 20, maxScore: 10 },
];

async function resetDatabase() {
  if (process.env.NODE_ENV === "production") throw new Error("Refusing to wipe a production database.");
  const tables = await prisma.$queryRaw<{ tablename: string }[]>`
    SELECT tablename FROM pg_tables WHERE schemaname = 'public' AND tablename <> '_prisma_migrations'`;
  await prisma.$executeRawUnsafe(`TRUNCATE TABLE ${tables.map((t) => `"${t.tablename}"`).join(", ")} RESTART IDENTITY CASCADE`);
}

async function createUsers() {
  const passwordHash = await bcrypt.hash(DEMO_PASSWORD, 10);
  const make = (name: string, email: string, role: Role, extra: object = {}) =>
    prisma.user.create({ data: { name, email, role, passwordHash, ...extra } });

  const admin = await make("Dr. Kavita Menon (Innovation Cell)", "admin@demo.test", "ADMINISTRATOR", { staffId: "IC-01" });
  await make("Prof. Rajesh Iyer (Dean, R&D)", "management@demo.test", "MANAGEMENT", { staffId: "DN-02" });
  const judges = [
    await make("Prof. Arjun Mehta", "judge1@demo.test", "EVALUATOR", { staffId: "F12" }),
    await make("Dr. Sneha Rao", "judge2@demo.test", "EVALUATOR", { staffId: "F13" }),
    await make("Mr. Vikram Nair (Industry Mentor)", "judge3@demo.test", "EVALUATOR", { staffId: "EXT-07" }),
  ];
  const names = [
    "Aarav Sharma", "Diya Patel", "Rohan Gupta", "Ananya Singh", "Kabir Verma", "Ishita Joshi", "Vihaan Reddy",
    "Meera Nair", "Arjun Kapoor", "Saanvi Iyer", "Aditya Rao", "Kavya Menon", "Nikhil Jain", "Tara Bhatt",
  ];
  const students: number[] = [];
  for (const [i, name] of names.entries()) {
    const u = await make(name, `student${i + 1}@demo.test`, "PARTICIPANT", { studentId: `24UCS${String(201 + i)}` });
    students.push(u.id);
  }
  // s(1) is student1@demo.test, and so on.
  const s = (n: number) => students[n - 1];
  return { admin: admin.id, judges: judges.map((j) => j.id), s };
}

interface ChallengeSpec {
  title: string;
  description: string;
  category: string;
  status: ChallengeStatus;
  dates: { start: Date; registration: Date; submission: Date; end: Date };
  team: [number, number];
  eligibility?: string;
  requirements?: string;
  instructions?: string;
  judges?: number[];
  registrations?: number[];
  currentRound?: number;
  cancellationReason?: string;
}

async function createChallenge(adminId: number, spec: ChallengeSpec) {
  const ch = await prisma.challenge.create({
    data: {
      title: spec.title,
      description: spec.description,
      category: spec.category,
      startDate: spec.dates.start,
      registrationDeadline: spec.dates.registration,
      submissionDeadline: spec.dates.submission,
      endDate: spec.dates.end,
      minTeamSize: spec.team[0],
      maxTeamSize: spec.team[1],
      eligibilityCriteria: spec.eligibility ?? "Open to all B.Tech and M.Tech students of LNMIIT.",
      submissionRequirements: spec.requirements ?? "Proposal document link (required); presentation and source code links (optional).",
      instructions: spec.instructions,
      status: spec.status,
      currentRound: spec.currentRound ?? 1,
      cancellationReason: spec.cancellationReason,
      createdById: adminId,
      rubric: {
        create: {
          title: "Panel review",
          status: spec.status === "DRAFT" ? "DRAFT" : "ACTIVE",
          criteria: { create: STANDARD_RUBRIC },
        },
      },
      assignments: { create: (spec.judges ?? []).map((evaluatorId) => ({ evaluatorId })) },
      registrations: { create: (spec.registrations ?? []).map((participantId) => ({ participantId, registeredAt: spec.dates.start })) },
    },
    include: { rubric: { include: { criteria: { orderBy: { id: "asc" } } } } },
  });
  return { id: ch.id, criteria: ch.rubric!.criteria.map((c) => c.id) };
}

interface TeamSpec {
  name: string;
  members: number[]; // first member is the leader
  joinedAt: Date;
  submission?: {
    title: string;
    problem?: string;
    solution?: string;
    proposal?: string;
    slides?: string;
    code?: string;
    status: SubmissionStatus;
    submittedAt?: Date;
    round?: number;
  };
}

async function createTeam(challengeId: number, spec: TeamSpec) {
  const team = await prisma.team.create({
    data: {
      challengeId,
      name: spec.name,
      leaderId: spec.members[0],
      createdAt: spec.joinedAt,
      memberships: {
        create: spec.members.map((userId, i) => ({ userId, membershipRole: i === 0 ? "LEADER" : "MEMBER", joinedAt: new Date(spec.joinedAt.getTime() + i * HOUR) })),
      },
    },
  });
  if (!spec.submission) return { teamId: team.id, submissionId: null };
  const sub = spec.submission;
  const created = await prisma.submission.create({
    data: {
      teamId: team.id,
      challengeId,
      projectTitle: sub.title,
      problemStatement: sub.problem ?? null,
      proposedSolution: sub.solution ?? null,
      proposalLink: sub.proposal ?? null,
      presentationLink: sub.slides ?? null,
      sourceCodeLink: sub.code ?? null,
      status: sub.status,
      submittedAt: sub.submittedAt ?? null,
      round: sub.round ?? 1,
    },
  });
  return { teamId: team.id, submissionId: created.id };
}

async function evaluate(submissionId: number, evaluatorId: number, criteria: number[], scores: number[], comments: string, recordedAt: Date, round = 1) {
  await prisma.evaluation.create({
    data: {
      submissionId,
      evaluatorId,
      round,
      comments,
      status: "SAVED",
      recordedAt,
      scores: { create: criteria.map((criterionId, i) => ({ criterionId, score: scores[i] })) },
    },
  });
}

// Builds a round's leaderboard with the same rules as CS-03 (average weighted total, BR-009 tie rule).
async function buildLeaderboard(challengeId: number, round: number, status: LeaderboardStatus, generatedAt: Date) {
  const criteria = await prisma.criterion.findMany({ where: { rubric: { challengeId } } });
  const assignees = await prisma.evaluationAssignment.count({ where: { challengeId, status: "ACTIVE" } });
  const subs = await prisma.submission.findMany({
    where: { challengeId, round: { gte: round }, status: { in: ["SUBMITTED", "UNDER_EVALUATION", "EVALUATED"] } },
    include: { evaluations: { where: { round, status: "SAVED" }, include: { scores: true } } },
  });
  const evaluated = subs.filter((s) => s.evaluations.length > 0);
  const ranked = rankEntries(
    evaluated.map((s) => ({
      submissionId: s.id,
      submittedAt: s.submittedAt!,
      aggregateScore:
        Math.round(average(s.evaluations.map((e) => weightedTotal(criteria, new Map(e.scores.map((x) => [x.criterionId, x.score]))))) * 100) / 100,
    })),
  );
  const pending = subs.length * assignees - subs.reduce((n, s) => n + s.evaluations.length, 0);
  await prisma.leaderboard.create({
    data: {
      challengeId,
      round,
      status,
      provisional: pending > 0,
      generatedAt,
      entries: { create: ranked.map((e) => ({ submissionId: e.submissionId, rank: e.rank, aggregateScore: e.aggregateScore })) },
    },
  });
  return ranked;
}

// Notification history for the demo (increment I7). Anything older than a week is already read.
async function note(userIds: number[], type: NotificationType, title: string, body: string, link: string, challengeId: number, when: Date) {
  const read = NOW - when.getTime() > 7 * DAY ? when : null;
  await prisma.notification.createMany({
    data: userIds.map((userId) => ({ userId, type, title, body, link, challengeId, createdAt: when, readAt: read })),
  });
}

// Audit trail entries (NFR-020) so the administrator's dashboard shows recent activity (FR-059).
async function log(actorId: number, action: string, entity: string, entityId: number, when: Date, details?: object) {
  await prisma.auditLog.create({ data: { actorId, action, entity, entityId, createdAt: when, details } });
}

const link = (slug: string) => ({
  proposal: `https://drive.google.com/demo/${slug}-proposal`,
  slides: `https://drive.google.com/demo/${slug}-slides`,
  code: `https://github.com/lnmiit-demo/${slug}`,
});

async function main() {
  await resetDatabase();
  const { admin, judges, s } = await createUsers();
  const [j1, j2, j3] = judges;

  // ---------------------------------------------------------------------------------------------------
  // 1. Green Campus Challenge 2026 — two rounds with shortlisting, results published (the full flow).
  // ---------------------------------------------------------------------------------------------------
  const green = await createChallenge(admin, {
    title: "Green Campus Challenge 2026",
    description:
      "Propose practical ideas that cut energy, water or waste on the LNMIIT campus. Round 1 screens every proposal; the top three teams pitch an improved version in Round 2.",
    category: "Sustainability",
    status: "RESULTS_PUBLISHED",
    dates: { start: at(-40), registration: at(-30), submission: at(-20), end: at(-2) },
    team: [2, 4],
    instructions: "Shortlisted teams will present a 5-minute pitch to the panel in Round 2.",
    judges: [j1, j2],
    registrations: [s(1), s(2), s(3), s(4), s(5), s(6), s(7), s(8), s(9), s(10), s(11), s(12)],
    currentRound: 2,
  });
  const greenTeams = {
    solar: await createTeam(green.id, {
      name: "Solar Sprouts", members: [s(1), s(2), s(3)], joinedAt: at(-38),
      submission: { title: "Solar Bench Network", problem: "Students have few places outdoors to charge phones and laptops, and campus lighting runs on grid power all night.", solution: "Solar-powered benches with USB-C charging and night lighting, monitored through a small dashboard showing energy generated.", ...link("solar-bench"), status: "EVALUATED", submittedAt: at(-21, 3), round: 2 },
    }),
    aqua: await createTeam(green.id, {
      name: "AquaLoop", members: [s(4), s(5)], joinedAt: at(-37),
      submission: { title: "Rainwater Hostel Loop", problem: "Hostels draw groundwater for flushing while monsoon rainwater from rooftops runs off unused.", solution: "Rooftop rainwater harvesting with filtration feeding hostel flushing tanks, with level sensors and a usage dashboard.", ...link("rainwater-loop"), status: "EVALUATED", submittedAt: at(-21, 5), round: 2 },
    }),
    waste: await createTeam(green.id, {
      name: "ZeroWaste Crew", members: [s(6), s(7), s(8)], joinedAt: at(-36),
      submission: { title: "Canteen Waste Tracker", problem: "The canteen discards a large amount of cooked food daily with no data on which items are over-prepared.", solution: "Weigh-station logging of leftover food by dish, with weekly reports suggesting portion and menu changes.", ...link("waste-tracker"), status: "EVALUATED", submittedAt: at(-22), round: 2 },
    }),
    bright: await createTeam(green.id, {
      name: "BrightPath", members: [s(9), s(10)], joinedAt: at(-35),
      submission: { title: "Smart Corridor Lighting", problem: "Academic block corridors stay fully lit overnight even when empty.", solution: "Motion-aware LED dimming with a schedule override for exam weeks.", ...link("corridor-lights"), status: "EVALUATED", submittedAt: at(-21, 8) },
    }),
    ecobyte: await createTeam(green.id, {
      name: "EcoByte", members: [s(11), s(12)], joinedAt: at(-34),
      submission: { title: "E-waste Collection App", problem: "Old electronics end up in general waste because students do not know where to drop them.", solution: "An app listing e-waste drop points with pickup drives and a points system.", ...link("ewaste-app"), status: "EVALUATED", submittedAt: at(-20, -2) },
    }),
  };
  // Round 1: both judges score every proposal (Innovation, Feasibility, Technical depth, Presentation).
  const r1: [keyof typeof greenTeams, number[], number[], string, string][] = [
    ["solar", [9, 8, 8, 8], [8, 8, 7, 9], "Strong, visible idea. Add a cost estimate per bench.", "Good dashboard concept; check panel output in winter."],
    ["aqua", [8, 9, 8, 7], [8, 8, 8, 8], "Very feasible and high impact for hostels.", "Clear plan. Mention maintenance of filters."],
    ["waste", [7, 8, 7, 8], [8, 7, 7, 7], "Useful data-driven approach.", "Talk to the canteen vendor early."],
    ["bright", [6, 7, 6, 6], [6, 6, 7, 6], "Sensible but similar systems already exist.", "Quantify the expected savings."],
    ["ecobyte", [6, 6, 5, 7], [5, 6, 6, 6], "Good awareness angle; feasibility of pickups is unclear.", "Partner with the city e-waste programme."],
  ];
  for (const [team, a, b, ca, cb] of r1) {
    await evaluate(greenTeams[team].submissionId!, j1, green.criteria, a, ca, at(-15));
    await evaluate(greenTeams[team].submissionId!, j2, green.criteria, b, cb, at(-14));
  }
  const greenR1 = await buildLeaderboard(green.id, 1, "SHORTLISTED", at(-13));
  const shortlisted = new Set(shortlistCut(greenR1, 3).map((e) => e.submissionId)); // Solar Sprouts, AquaLoop, ZeroWaste Crew
  // Round 2: the three shortlisted teams pitch again.
  const r2: [keyof typeof greenTeams, number[], number[], string, string][] = [
    ["aqua", [9, 9, 9, 9], [9, 9, 8, 9], "Excellent pitch with a pilot plan for Hostel B. Winner.", "Convincing numbers on water saved."],
    ["solar", [8, 8, 8, 9], [8, 7, 8, 8], "Polished, but costs are still high.", "Great demo of the dashboard."],
    ["waste", [8, 8, 7, 7], [7, 8, 7, 7], "Good improvement since Round 1.", "Vendor buy-in is now clearer."],
  ];
  for (const [team, a, b, ca, cb] of r2) {
    const id = greenTeams[team].submissionId!;
    if (!shortlisted.has(id)) throw new Error(`Seed data mismatch: ${team} was not shortlisted.`);
    await evaluate(id, j1, green.criteria, a, ca, at(-6), 2);
    await evaluate(id, j2, green.criteria, b, cb, at(-5), 2);
  }
  await buildLeaderboard(green.id, 2, "PUBLISHED", at(-4));

  // ---------------------------------------------------------------------------------------------------
  // 2. Smart Mobility Hackathon — under evaluation, Judge 2 still has scoring to do (provisional ranking).
  // ---------------------------------------------------------------------------------------------------
  const mobility = await createChallenge(admin, {
    title: "Smart Mobility Hackathon",
    description: "Make getting to, from and around campus easier, cheaper and greener — shuttles, cycles, carpooling or parking.",
    category: "Transport",
    status: "UNDER_EVALUATION",
    dates: { start: at(-25), registration: at(-15), submission: at(-5), end: at(15) },
    team: [2, 3],
    judges: [j1, j2],
    registrations: [s(1), s(2), s(3), s(4), s(5), s(6), s(7), s(9), s(10), s(13)],
  });
  const mob = {
    ride: await createTeam(mobility.id, { name: "RideMates", members: [s(1), s(4)], joinedAt: at(-22), submission: { title: "Campus Ride Share", problem: "Students travelling to Jaipur city pay for separate cabs on the same route.", solution: "A ride-matching app for verified LNMIIT students with fare splitting.", ...link("ride-share"), status: "EVALUATED", submittedAt: at(-6) } }),
    pedal: await createTeam(mobility.id, { name: "PedalPower", members: [s(2), s(6), s(9)], joinedAt: at(-21), submission: { title: "E-cycle Docking Stations", problem: "Walking between hostels and the academic block takes 15 minutes in the heat.", solution: "Shared e-cycles with solar docking stations and QR unlock.", ...link("ecycle-docks"), status: "EVALUATED", submittedAt: at(-6, 4) } }),
    shuttle: await createTeam(mobility.id, { name: "ShuttleSense", members: [s(3), s(7)], joinedAt: at(-20), submission: { title: "Live Shuttle Tracker", problem: "Students miss the campus shuttle because its timing is unpredictable.", solution: "GPS tracking with arrival predictions and crowding estimates.", ...link("shuttle-tracker"), status: "UNDER_EVALUATION", submittedAt: at(-5, -3) } }),
    park: await createTeam(mobility.id, { name: "ParkSmart", members: [s(5), s(10), s(13)], joinedAt: at(-19), submission: { title: "Smart Parking Finder", problem: "Faculty and visitors circle the parking lots looking for space.", solution: "Camera-based slot detection shown on a live map at the gate.", ...link("parking-finder"), status: "UNDER_EVALUATION", submittedAt: at(-5, -1) } }),
  };
  await evaluate(mob.ride.submissionId!, j1, mobility.criteria, [8, 9, 7, 8], "Solves a real problem; add safety verification details.", at(-3));
  await evaluate(mob.pedal.submissionId!, j1, mobility.criteria, [9, 6, 8, 8], "Ambitious. Budget for cycles is the main risk.", at(-3, 1));
  await evaluate(mob.shuttle.submissionId!, j1, mobility.criteria, [7, 9, 8, 7], "Very practical; consider the existing transport app.", at(-3, 2));
  await evaluate(mob.park.submissionId!, j1, mobility.criteria, [7, 7, 8, 6], "Good technical depth; privacy of camera feeds needs thought.", at(-3, 3));
  await evaluate(mob.ride.submissionId!, j2, mobility.criteria, [8, 8, 7, 9], "Clear presentation and user flow.", at(-2));
  await evaluate(mob.pedal.submissionId!, j2, mobility.criteria, [8, 7, 8, 7], "Interesting; partner with the sports department?", at(-2, 1));
  // Judge 2 has not yet scored ShuttleSense and ParkSmart, so the leaderboard is provisional.
  await buildLeaderboard(mobility.id, 1, "RANKED", at(-1));

  // ---------------------------------------------------------------------------------------------------
  // 3. AI for Campus Services — published, registration open, teams forming, drafts in progress.
  // ---------------------------------------------------------------------------------------------------
  const ai = await createChallenge(admin, {
    title: "AI for Campus Services",
    description: "Use AI to improve a campus service — academics, hostels, library, mess or administration. Prototypes welcome but not required.",
    category: "Artificial Intelligence",
    status: "PUBLISHED",
    dates: { start: at(-5), registration: at(20), submission: at(35), end: at(50) },
    team: [2, 4],
    instructions: "Proposals must explain how student data would be kept private.",
    judges: [j1, j3],
    registrations: [s(1), s(2), s(3), s(4), s(5)],
  });
  const byte = await createTeam(ai.id, { name: "Byte Brigade", members: [s(1), s(2)], joinedAt: at(-3), submission: { title: "AI Timetable Assistant", problem: "Students juggle clashing electives, labs and club meetings across several portals.", solution: "A chat assistant that answers timetable questions and flags clashes.", status: "DRAFT" } });
  const neural = await createTeam(ai.id, { name: "NeuralNest", members: [s(3)], joinedAt: at(-2) }); // needs one more member
  // student4 and student5 are registered but not yet in a team; student6 has not registered.

  // ---------------------------------------------------------------------------------------------------
  // 4. Healthcare Innovation Sprint — registration closed, submissions still open.
  // ---------------------------------------------------------------------------------------------------
  const health = await createChallenge(admin, {
    title: "Healthcare Innovation Sprint",
    description: "Ideas that improve student health and wellbeing: the health centre, mental health support, fitness or nutrition.",
    category: "Healthcare",
    status: "REGISTRATION_CLOSED",
    dates: { start: at(-12), registration: at(-2), submission: at(10), end: at(25) },
    team: [2, 3],
    judges: [j2, j3],
    registrations: [s(7), s(8), s(9), s(11), s(12), s(13), s(14)],
  });
  const care = await createTeam(health.id, { name: "CareConnect", members: [s(7), s(8)], joinedAt: at(-10), submission: { title: "Clinic Queue Booking", problem: "Students wait up to an hour at the health centre without knowing their turn.", solution: "Token booking with live queue position and SMS alerts.", ...link("clinic-queue"), status: "SUBMITTED", submittedAt: at(-1) } });
  const vital = await createTeam(health.id, { name: "VitalSigns", members: [s(13), s(9)], joinedAt: at(-9), submission: { title: "Exam-Stress Check-in", problem: "Stress peaks during exams and students rarely reach out for help.", solution: "Anonymous weekly mood check-ins that point students to counselling slots.", ...link("stress-checkin"), status: "SUBMITTED", submittedAt: at(-1, 5) } });
  await createTeam(health.id, { name: "MediTrack", members: [s(11), s(12), s(14)], joinedAt: at(-8), submission: { title: "Medicine Reminder Bot", problem: "Students on short courses of medicine forget doses.", status: "DRAFT" } });

  // ---------------------------------------------------------------------------------------------------
  // 5. Digital Library Ideathon — draft being prepared by the administrator.
  // ---------------------------------------------------------------------------------------------------
  const library = await prisma.challenge.create({
    data: {
      title: "Digital Library Ideathon",
      description: "Rethink how students discover and borrow books, papers and study spaces.",
      category: "Education",
      status: "DRAFT",
      minTeamSize: 2,
      maxTeamSize: 4,
      createdById: admin,
      rubric: { create: { title: "Panel review", status: "DRAFT", criteria: { create: STANDARD_RUBRIC } } },
    },
  });

  // ---------------------------------------------------------------------------------------------------
  // 6. Fintech for Students — cancelled.
  // ---------------------------------------------------------------------------------------------------
  const fintech = await createChallenge(admin, {
    title: "Fintech for Students",
    description: "Tools that help students budget, split expenses and save.",
    category: "Finance",
    status: "CANCELLED",
    cancellationReason: "The industry sponsor withdrew this semester. The challenge will return next semester.",
    dates: { start: at(-10), registration: at(5), submission: at(20), end: at(30) },
    team: [1, 3],
    registrations: [s(1), s(2), s(14)],
  });

  // ---------------------------------------------------------------------------------------------------
  // 7. Campus Safety Challenge 2025 — completed last year, kept as a historical record (FR-049).
  // ---------------------------------------------------------------------------------------------------
  const safety = await createChallenge(admin, {
    title: "Campus Safety Challenge 2025",
    description: "Last year's challenge on making campus safer at night and during emergencies.",
    category: "Safety",
    status: "COMPLETED",
    dates: { start: at(-300), registration: at(-290), submission: at(-280), end: at(-260) },
    team: [2, 3],
    judges: [j1, j2],
    registrations: [s(5), s(6), s(7), s(9), s(10), s(11)],
  });
  const saf = [
    await createTeam(safety.id, { name: "SafeSteps", members: [s(5), s(6)], joinedAt: at(-295), submission: { title: "Night Escort App", problem: "Students walking back late from labs feel unsafe on poorly lit paths.", solution: "Request a volunteer escort or share a live walk with friends.", ...link("night-escort"), status: "EVALUATED", submittedAt: at(-281) } }),
    await createTeam(safety.id, { name: "AlertNet", members: [s(7), s(9)], joinedAt: at(-294), submission: { title: "Emergency Alert Mesh", problem: "Mobile signal drops in some campus buildings during emergencies.", solution: "Bluetooth mesh alerts that relay SOS messages to security.", ...link("alert-mesh"), status: "EVALUATED", submittedAt: at(-281, 6) } }),
    await createTeam(safety.id, { name: "LightWay", members: [s(10), s(11)], joinedAt: at(-293), submission: { title: "Well-lit Route Planner", problem: "Shortest routes at night often pass through dark areas.", solution: "A map that prefers well-lit, CCTV-covered paths.", ...link("lit-routes"), status: "EVALUATED", submittedAt: at(-280, -2) } }),
  ];
  const safScores: [number[], number[], string][] = [
    [[9, 8, 7, 8], [8, 9, 7, 8], "Simple and immediately useful."],
    [[9, 6, 9, 7], [8, 6, 9, 7], "Technically impressive; deployment is hard."],
    [[7, 8, 6, 7], [7, 7, 7, 8], "Good use of existing campus data."],
  ];
  for (const [i, [a, b, comment]] of safScores.entries()) {
    await evaluate(saf[i].submissionId!, j1, safety.criteria, a, comment, at(-275));
    await evaluate(saf[i].submissionId!, j2, safety.criteria, b, comment, at(-274));
  }
  await buildLeaderboard(safety.id, 1, "ARCHIVED", at(-272));


  // ---------------------------------------------------------------------------------------------------
  // Notifications (I7): what each user would have received so far.
  // ---------------------------------------------------------------------------------------------------
  const everyone = Array.from({ length: 14 }, (_, i) => s(i + 1));
  const at4 = `/challenges/${green.id}`;
  await note([s(1), s(2), s(3), s(4), s(5), s(6), s(7), s(8)], "SHORTLIST_RESULT", "Your team is shortlisted for round 2", "Your proposal for Green Campus Challenge 2026 goes through to round 2. The judges will evaluate it again.", `${at4}/submission`, green.id, at(-13));
  await note([s(9), s(10), s(11), s(12)], "SHORTLIST_RESULT", "Your team was not shortlisted", "Your proposal for Green Campus Challenge 2026 did not go beyond round 1. Thank you for taking part — feedback will be shared when results are published.", `${at4}/submission`, green.id, at(-13));
  await note([j1, j2], "EVALUATION_OPEN", "Round 2 scoring is open for Green Campus Challenge 2026", "3 shortlisted proposals are waiting for your evaluation.", "/evaluator/submissions", green.id, at(-13));
  const greenResults: [number[], string][] = [
    [[s(4), s(5)], "AquaLoop ranked #1 of 3 with 88.75 / 100. Evaluator feedback is in your Submission Workspace."],
    [[s(1), s(2), s(3)], "Solar Sprouts ranked #2 of 3 with 79.75 / 100. Evaluator feedback is in your Submission Workspace."],
    [[s(6), s(7), s(8)], "ZeroWaste Crew ranked #3 of 3 with 74.00 / 100. Evaluator feedback is in your Submission Workspace."],
    [[s(9), s(10), s(11), s(12)], "Your team reached round 1. See the final ranking and your evaluator feedback."],
  ];
  for (const [ids, body] of greenResults) await note(ids, "RESULTS_PUBLISHED", "Results are out for Green Campus Challenge 2026", body, at4, green.id, at(-4));

  await note(everyone, "CHALLENGE_ANNOUNCED", "New challenge: Smart Mobility Hackathon", "Transport · Registration is open until the deadline shown on the challenge page.", `/challenges/${mobility.id}`, mobility.id, at(-25));
  await note([s(1), s(4), s(2), s(6), s(9), s(3), s(7), s(5), s(10), s(13)], "SUBMISSION_CONFIRMED", "Proposal submitted for Smart Mobility Hackathon", "Your team's proposal was submitted. Editing is now locked.", `/challenges/${mobility.id}/submission`, mobility.id, at(-5));
  await note([j1, j2], "EVALUATION_OPEN", "Scoring is open for Smart Mobility Hackathon", "Submitted proposals are waiting for your evaluation.", "/evaluator/submissions", mobility.id, at(-4));

  await note(everyone, "CHALLENGE_ANNOUNCED", "New challenge: Healthcare Innovation Sprint", "Healthcare · Registration is open until the deadline shown on the challenge page.", `/challenges/${health.id}`, health.id, at(-12));
  await note([s(7), s(8), s(13), s(9)], "SUBMISSION_CONFIRMED", "Proposal submitted for Healthcare Innovation Sprint", "Your team's proposal was submitted. Editing is now locked.", `/challenges/${health.id}/submission`, health.id, at(-1));

  await note(everyone, "CHALLENGE_ANNOUNCED", "New challenge: AI for Campus Services", "Artificial Intelligence · Registration is open for the next 20 days.", `/challenges/${ai.id}`, ai.id, at(-5));
  await note([s(1), s(2), s(3), s(4), s(5)], "REGISTRATION_CONFIRMED", "Registered for AI for Campus Services", "You are registered. Next, create or join a team of 2–4 and submit before the deadline.", `/challenges/${ai.id}`, ai.id, at(-4));
  await note([s(1), s(2), s(3), s(4), s(5)], "CHALLENGE_UPDATED", "AI for Campus Services was updated", "Changed: Instructions.", `/challenges/${ai.id}`, ai.id, at(-2));

  await note([s(1), s(2), s(14)], "CHALLENGE_CANCELLED", "Fintech for Students has been cancelled", "Reason: The industry sponsor withdrew this semester. The challenge will return next semester.", `/challenges/${fintech.id}`, fintech.id, at(-3));

  // ---------------------------------------------------------------------------------------------------
  // Audit trail (recent activity on the administrator's dashboard).
  // ---------------------------------------------------------------------------------------------------
  await log(admin, "RESULTS_PUBLISHED", "Challenge", green.id, at(-4), { round: 2 });
  await log(j1, "EVALUATION_SAVED", "Submission", mob.ride.submissionId!, at(-3), { round: 1 });
  await log(j1, "EVALUATION_SAVED", "Submission", mob.park.submissionId!, at(-3, 3), { round: 1 });
  await log(admin, "CHALLENGE_CANCELLED", "Challenge", fintech.id, at(-3), { reason: "The industry sponsor withdrew this semester." });
  await log(s(3), "TEAM_CREATED", "Team", neural.teamId, at(-2), { challengeId: ai.id });
  await log(admin, "CHALLENGE_REGISTRATION_CLOSED", "Challenge", health.id, at(-2));
  await log(j2, "EVALUATION_SAVED", "Submission", mob.ride.submissionId!, at(-2), { round: 1 });
  await log(j2, "EVALUATION_SAVED", "Submission", mob.pedal.submissionId!, at(-2, 1), { round: 1 });
  await log(admin, "CHALLENGE_UPDATED", "Challenge", ai.id, at(-2), { fields: ["instructions"] });
  await log(s(7), "SUBMISSION_SUBMITTED", "Submission", care.submissionId!, at(-1));
  await log(s(13), "SUBMISSION_SUBMITTED", "Submission", vital.submissionId!, at(-1, 5));
  await log(admin, "LEADERBOARD_GENERATED", "Challenge", mobility.id, at(-1), { round: 1, provisional: true });
  await log(s(1), "SUBMISSION_DRAFT_SAVED", "Submission", byte.submissionId!, at(-1, 8));
  await log(admin, "CHALLENGE_CREATED", "Challenge", library.id, at(0, -3));

  console.log("Demo data loaded: 7 challenges, 14 students, 3 judges.");
  console.log(`All accounts use the password "${DEMO_PASSWORD}": admin@demo.test, management@demo.test, judge1-3@demo.test, student1-14@demo.test.`);
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
