# Innovation Challenge Management Portal

Team T087 · CS314 Software Development Laboratory · LNMIIT Jaipur

A role-based web portal for campus innovation challenges: announcement, registration, team formation, proposal submission, rubric-based evaluation, leaderboard and results. Requirements and design live in SRS v1.0 and Assignments 3–7.

## Stack

| Layer (A6 Section 57) | Technology |
|---|---|
| Client – Web Portal UI | React 18 + Vite + Tailwind CSS (`client/`) |
| Presentation / API | Express + TypeScript, Zod request validation (`server/src/routes`) |
| Auth / RBAC filter | bcrypt password hashes, JWT in an httpOnly cookie (`server/src/middleware/auth.ts`) |
| Business Services | `server/src/services` – one module per A5 component |
| Domain Model | `server/src/domain` – pure rule functions (deadlines, team size, scoring, ranking) |
| Data Access + DB | Prisma + PostgreSQL (`server/prisma/schema.prisma`) |
| Tests | Vitest + Supertest |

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

## Status by increment

| Increment | Scope | Status |
|---|---|---|
| I0 Foundation | Schema, login/logout, RBAC, error format, CI | ✅ Done |
| I1 Challenges | FR-006 – FR-020 (except FR-014, see I5) | ✅ Done: drafts, edit rules by status, publish / close registration / start evaluation / complete / cancel, rubric editor, judge assignment, search + filters, audit log |
| I2 Registration & teams | FR-021 – FR-030 | ✅ Done: register / cancel, create team, join by invite code, leave, remove member, hand over leadership, size limits (race-safe), "My challenges", admin participants view, `checkEligibility()` for CS-01 |
| I3 Submission (UC-007) | FR-031 – FR-038, CS-01 | ✅ Done: UI-03 workspace (draft, save, edit, submit), UI-04 confirmation, every CS-01 check with MSG-01 to MSG-05, one-submit-only under concurrency, admin submission summary + read-only view, evaluator access only to submitted proposals of assigned challenges |
| I4 Evaluation (UC-008) | FR-039 – FR-044, CS-02 | ✅ Done: UI-05 assigned list, UI-06 rubric scoring form with live weighted-total preview, every CS-02 check with MSG-06 to MSG-09, update until results, Submitted → Under Evaluation → Evaluated (race-safe), admin evaluation table, anonymous feedback to teams after results |
| I5 Leaderboard & results (UC-010/011) | FR-014, FR-045 – FR-049, CS-03 | ✅ Done: UI-07 generate / refresh / publish, average weighted totals + tie rule, provisional (MSG-10), no evaluations (MSG-11), already published (MSG-12), stale-ranking guard, results + "your team" for participants, anonymous feedback, archive on completion |
| I6 Shortlisting / rounds | CR-001: FR-060 – FR-065, BR-011, BR-012 | ✅ Done: multi-round evaluation, shortlist top N (ties at the cut-off included), per-round leaderboards, round-scoped judging, shortlisted / not shortlisted banner, final results from the last round, feedback by round. See `docs/change-requests/CR-001-shortlisting.md` |
| I7 Notifications | FR-050 – FR-054 | ✅ Done: in-app notifications (bell in the header) for challenge announcements, registration, changes, submission, scoring open, shortlisting, results and cancellation; deadline reminders every 15 minutes, sent once each; administrator alert when a rubric is missing (fixes DEF-01) |
| I7b Reports and dashboard | FR-055 – FR-059 | ✅ Done: administrative dashboard on the home page (status counts, what needs attention next, deadlines in the next 14 days, evaluation progress, recent activity from the audit log); challenge report with Participation, Submissions and Evaluation tabs (per judge, per proposal, per criterion, per round); innovation activity report for management (totals, six-month trend, categories, winning projects); CSV download of every report |
| I7c Users and roles (UC-002) | FR-004 | ✅ Done: Users and roles page for administrators: add accounts with an initial password, assign roles, deactivate / reactivate; a change applies on the user's next request (the RBAC filter reads role and active flag from the database); refused for the administrator's own account and for users taking part in a running challenge; every change is audited |

All five "Must Have" increments (I0–I5) are complete, plus I6 shortlisting (CR-001), I7 notifications, I7b reports and I7c user and role management, so every functional requirement in SRS v1.0 is implemented: the full flow from creating a challenge through shortlisting rounds to publishing results and reporting on it works end to end.

### Reports (I7b)

| Who | Where | Requirement |
|---|---|---|
| Administrator | Home page: attention list, deadlines, active challenges, recent activity | FR-059 |
| Administrator, management | **Reports** (`/reports`): innovation activity across all challenges, CSV | FR-058, FR-049 |
| Administrator, management | **Challenge report** (`/reports/challenges/:id`): Participation, Submissions, Evaluation tabs, CSV per tab | FR-055, FR-056, FR-057 |

API: `GET /api/reports/dashboard`, `/api/reports/activity[.csv]`, `/api/reports/challenges/:id`, `/api/reports/challenges/:id/{participation|submissions|evaluation}.csv[?round=N]`. Reports only read data; the rules (percentages, what needs attention, CSV escaping against spreadsheet formula injection) are in `server/src/domain/report.ts`. Winners appear only from published results, and draft challenges are not listed for management.

## Conventions

- One GitHub issue per FR / increment; reference FR, BR and UC IDs in commits and code comments so the traceability matrix stays current.
- Business rules go in `src/domain` as pure functions with a unit test; services orchestrate, routes only parse input and call services.
- API errors are always `{ code, message, details }` using the codes in `src/lib/errors.ts`.
