# Innovation Challenge Management Portal

A role-based web platform for running campus innovation challenges end to end: announcing a challenge, registration and team formation, proposal submission, rubric-based judging over multiple rounds, leaderboards, results and reports.

Built by a team of 4 for CS314 (Software Development Lab) at LNMIIT Jaipur.

![Administrator dashboard](docs/report-update/admin-dashboard.jpg)

## Features

- **Four roles** with role-based access: administrator, judge, participant and management
- **Challenge lifecycle:** draft, publish, registration, submission, evaluation, results, archive, with edit rules for each stage
- **Teams:** create a team, join by invite code, leave, hand over leadership, with team-size limits that stay correct under concurrent requests
- **Proposals:** save drafts and submit once, with validation on every rule
- **Judging:** rubric scoring with a live weighted total, judge assignment, and multi-round shortlisting (top N, ties at the cut-off included)
- **Leaderboards and results** with tie rules, provisional rankings and anonymous feedback to teams
- **In-app notifications** and deadline reminders
- **Reports:** administrator dashboard, per-challenge reports and an activity report for management, each downloadable as CSV
- **Audit log** of administrative actions

## Tech stack

React 18 · Vite · Tailwind CSS · Express · TypeScript · Zod · Prisma · PostgreSQL · JWT (httpOnly cookie) · bcrypt · Vitest · Supertest · GitHub Actions

## Screenshots

| Challenge report | Users and roles |
|---|---|
| ![Challenge report](docs/report-update/challenge-report.jpg) | ![Users and roles](docs/report-update/users-and-roles.jpg) |

## My role

I was the **requirements and project lead** for the team:

- Wrote the Software Requirements Specification: 59 functional requirements and 10 business rules, extended to 65 and 12 through a change request for multi-round shortlisting
- Maintained traceability from requirements to design to tests, including the traceability matrix behind 25 test cases at 100% requirement coverage
- Coordinated test execution, the fixes for both defects found, and the team's GitHub submissions; all 205 automated tests pass

## Getting started

Requires Node 20+ and a PostgreSQL database. The easiest free option is [Neon](https://neon.tech): create a project and copy its connection string.

```bash
npm install
cp server/.env.example server/.env      # then paste DATABASE_URL and set JWT_SECRET
npm run db:migrate -w server -- --name init
npm run db:seed -w server               # demo users + "Campus Ideas" challenge
```

Start everything with one command (checks PostgreSQL, then runs the API and the website; Ctrl+C stops both):

```bash
npm run dev           # open http://localhost:5173
```

Or run the two parts in separate terminals: `npm run dev:server` (API, port 4000) and `npm run dev:client` (website, port 5173).

### Demo data

`npm run db:seed -w server` **wipes the database** and loads seven demo challenges, one in each lifecycle state:

| Challenge | State | Shows |
|---|---|---|
| Green Campus Challenge 2026 | Results published | Two rounds: top 3 shortlisted from round 1, AquaLoop wins round 2 |
| Smart Mobility Hackathon | Under evaluation | Provisional leaderboard; judge2 still has two proposals to score |
| AI for Campus Services | Published | Registration open; one complete team, one needing a member, a draft proposal |
| Healthcare Innovation Sprint | Registration closed | Submissions open: two submitted, one draft |
| Digital Library Ideathon | Draft | Being prepared by the administrator |
| Fintech for Students | Cancelled | Cancellation reason shown |
| Campus Safety Challenge 2025 | Completed | Archived results (historical record) |

Accounts (password in `server/prisma/seed.ts`): `admin@demo.test`, `management@demo.test`, `judge1@demo.test`–`judge3@demo.test`, `student1@demo.test`–`student14@demo.test`.

Database tests use a separate database whose name must end in `_test` (they wipe it). Create it once:

```bash
createdb icmp_test
cd server && DATABASE_URL="postgresql://$USER@localhost:5432/icmp_test" npx prisma migrate deploy
```

then set `TEST_DATABASE_URL` in `server/.env`. Without it those tests are skipped.

Checks (also run by GitHub Actions on every push / PR):

```bash
npm run typecheck && npm test && npm run build
```

## Folder map

```
server/
  prisma/schema.prisma   tables from A6 Section 56.4 + status enums
  prisma/seed.ts         demo data matching the A7 wireframes
  src/routes/            REST endpoints (A7 Section 58.6)
  src/middleware/        auth + role checks, error handler
  src/services/          Portal Services modules
  src/domain/            business rules + unit tests
  src/lib/errors.ts      error codes -> HTTP status (A7 Section 58.6)
client/src/
  pages/                 UI-01 … UI-07 (A7 Section 58.1)
docs/                    keep the existing assignment docs here (uml/, design/)
```

## More detail

The full increment-by-increment status, the reports API and the project's conventions are in [docs/DEVELOPMENT.md](docs/DEVELOPMENT.md). Requirements, design and testing documents are under [`docs/`](docs/).
