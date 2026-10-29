// Demo data matching the A7 wireframes ("Campus Ideas", Team Alpha...).
// Test accounts only - every seeded user has the password below. Do not reuse it anywhere real.
import bcrypt from "bcryptjs";
import { PrismaClient } from "@prisma/client";

const prisma = new PrismaClient();
const DEMO_PASSWORD = "demo1234";

async function main() {
  const passwordHash = await bcrypt.hash(DEMO_PASSWORD, 10);
  const user = (name: string, email: string, role: "PARTICIPANT" | "EVALUATOR" | "ADMINISTRATOR" | "MANAGEMENT", extra = {}) =>
    prisma.user.upsert({
      where: { email },
      update: {},
      create: { name, email, role, passwordHash, ...extra },
    });

  const admin = await user("Challenge Admin", "admin@demo.test", "ADMINISTRATOR", { staffId: "A01" });
  await user("Institute Management", "management@demo.test", "MANAGEMENT");
  const judges = await Promise.all([
    user("Prof Mehta", "judge1@demo.test", "EVALUATOR", { staffId: "F12" }),
    user("Prof Rao", "judge2@demo.test", "EVALUATOR", { staffId: "F13" }),
  ]);
  const students = await Promise.all(
    [1, 2, 3, 4].map((i) => user(`Student ${i}`, `student${i}@demo.test`, "PARTICIPANT", { studentId: `24UCS10${i}` })),
  );

  const now = Date.now();
  const day = 24 * 60 * 60 * 1000;
  const challenge = await prisma.challenge.create({
    data: {
      title: "Campus Ideas",
      description: "Propose a technology solution to a problem on campus.",
      category: "Sustainability",
      startDate: new Date(now - day),
      endDate: new Date(now + 30 * day),
      registrationDeadline: new Date(now + 7 * day),
      submissionDeadline: new Date(now + 14 * day),
      minTeamSize: 2,
      maxTeamSize: 4,
      eligibilityCriteria: "Open to all undergraduate students.",
      submissionRequirements: "Proposal document link required; slides and code optional.",
      status: "PUBLISHED",
      createdById: admin.id,
      rubric: {
        create: {
          title: "Initial review",
          status: "ACTIVE",
          criteria: {
            create: [
              { label: "Innovation", weight: 30, maxScore: 10 },
              { label: "Feasibility", weight: 25, maxScore: 10 },
              { label: "Technical depth", weight: 25, maxScore: 10 },
              { label: "Presentation", weight: 20, maxScore: 10 },
            ],
          },
        },
      },
      assignments: { create: judges.map((j) => ({ evaluatorId: j.id })) },
      registrations: { create: students.map((s) => ({ participantId: s.id })) },
    },
  });

  await prisma.team.create({
    data: {
      name: "Team Alpha",
      challengeId: challenge.id,
      leaderId: students[0].id,
      memberships: {
        create: [
          { userId: students[0].id, membershipRole: "LEADER" },
          { userId: students[1].id },
        ],
      },
      submission: {
        create: {
          challengeId: challenge.id,
          projectTitle: "Smart Hostel Energy Monitor",
          proposedSolution: "Sensor nodes report room-wise consumption to a dashboard.",
        },
      },
    },
  });

  console.log(`Seeded. Log in as admin@demo.test / judge1@demo.test / student1@demo.test with password "${DEMO_PASSWORD}".`);
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
