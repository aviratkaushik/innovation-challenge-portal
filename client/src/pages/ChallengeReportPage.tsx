// Challenge report for administrators and management (increment I7b):
// FR-055 participation, FR-056 submissions, FR-057 evaluation and scoring. Each section downloads as CSV.
import { useEffect, useState } from "react";
import { Link, useParams, useSearchParams } from "react-router-dom";
import { api, errorLines, type ChallengeReport, type SubmissionStatus } from "../api";
import { CsvLink, Meter, num, StatTile, Table, td } from "../components/report";
import { ErrorBox, formatDateTime, Section, StatusBadge } from "../components/ui";

const TABS = [
  { key: "participation", label: "Participation" },
  { key: "submissions", label: "Submissions" },
  { key: "evaluation", label: "Evaluation" },
] as const;
type Tab = (typeof TABS)[number]["key"];

const SUBMISSION_LABEL: Record<SubmissionStatus, string> = {
  DRAFT: "Draft",
  SUBMITTED: "Submitted",
  UNDER_EVALUATION: "Under evaluation",
  EVALUATED: "Evaluated",
};
const submissionLabel = (s: SubmissionStatus | null) => (s ? SUBMISSION_LABEL[s] : "Not started");

export function ChallengeReportPage() {
  const { id } = useParams();
  const [params, setParams] = useSearchParams();
  const tab = (TABS.find((t) => t.key === params.get("tab"))?.key ?? "participation") as Tab;
  const round = params.get("round");
  const [report, setReport] = useState<ChallengeReport | null>(null);
  const [errors, setErrors] = useState<string[]>([]);

  useEffect(() => {
    api<ChallengeReport>(`/reports/challenges/${id}${round ? `?round=${round}` : ""}`)
      .then(setReport)
      .catch((e) => setErrors(errorLines(e)));
  }, [id, round]);

  const set = (next: Record<string, string | null>) => {
    const p = new URLSearchParams(params);
    for (const [k, v] of Object.entries(next)) (v === null ? p.delete(k) : p.set(k, v));
    setParams(p, { replace: true });
  };

  if (!report) return errors.length ? <ErrorBox lines={errors} /> : <p className="text-gray-500">Loading…</p>;
  const { challenge } = report;

  return (
    <div className="space-y-5">
      <nav className="text-sm text-gray-500">
        <Link to="/reports" className="hover:underline">Reports</Link> › {challenge.title}
      </nav>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold">{challenge.title}</h1>
          <p className="mt-1 flex flex-wrap items-center gap-2 text-sm text-gray-600">
            <StatusBadge status={challenge.status} />
            {challenge.category && <span>{challenge.category}</span>}
            {challenge.currentRound > 1 && <span>· Round {challenge.currentRound}</span>}
            <span>· Generated {formatDateTime(report.generatedAt)}</span>
          </p>
        </div>
        <div className="flex flex-wrap gap-2 text-sm">
          <Link to={`/challenges/${challenge.id}`} className="rounded border bg-white px-3 py-1.5 hover:bg-gray-50">Challenge page</Link>
          {challenge.status !== "DRAFT" && (
            <Link to={`/admin/challenges/${challenge.id}/leaderboard`} className="rounded border bg-white px-3 py-1.5 hover:bg-gray-50">Leaderboard</Link>
          )}
        </div>
      </div>

      <div role="tablist" className="flex gap-1 border-b">
        {TABS.map((t) => (
          <button
            key={t.key}
            role="tab"
            aria-selected={tab === t.key}
            onClick={() => set({ tab: t.key })}
            className={`-mb-px border-b-2 px-3 py-2 text-sm ${tab === t.key ? "border-blue-600 font-medium text-blue-700" : "border-transparent text-gray-600 hover:text-gray-900"}`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {tab === "participation" && <Participation report={report} />}
      {tab === "submissions" && <Submissions report={report} />}
      {tab === "evaluation" && <Evaluation report={report} onRound={(r) => set({ round: String(r) })} />}
    </div>
  );
}

// ---------- FR-055 ----------

function Participation({ report }: { report: ChallengeReport }) {
  const p = report.participation;
  const { minTeamSize: min, maxTeamSize: max, id } = report.challenge;
  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <StatTile label="Registered" value={p.registrations.active} hint={p.registrations.cancelled ? `${p.registrations.cancelled} cancelled` : undefined} />
        <StatTile label="In a team" value={p.participantsInTeams} />
        <StatTile label="Without a team" value={p.participantsWithoutTeam} />
        <StatTile label="Teams" value={p.teams.total} hint={min && max ? `${p.teams.withinSizeRule} within ${min}–${max} members` : undefined} />
      </div>

      <Section title="Teams" aside={<CsvLink href={`/reports/challenges/${id}/participation.csv`} label="Download participants (CSV)" />}>
        <Table head={["Team", "Leader", "Members", "Size", "Proposal"]} empty={p.teamRows.length ? undefined : "No teams yet."}>
          {p.teamRows.map((t) => (
            <tr key={t.name}>
              <td className={`${td} font-medium`}>{t.name}</td>
              <td className={td}>{t.leader ?? "–"}</td>
              <td className={td}>{t.members.join(", ")}</td>
              <td className={td}>
                <span className={t.sizeOk ? "" : "font-medium text-amber-700"} title={t.sizeOk ? undefined : "Outside the team-size rule"}>
                  {t.size}
                  {!t.sizeOk && " ⚠"}
                </span>
              </td>
              <td className={td}>{submissionLabel(t.submissionStatus)}</td>
            </tr>
          ))}
        </Table>
        {p.teamSizes.length > 0 && (
          <p className="text-xs text-gray-500">
            Team sizes: {p.teamSizes.map((s) => `${s.teams} team${s.teams === 1 ? "" : "s"} of ${s.size}`).join(" · ")}
          </p>
        )}
      </Section>

      <Section title="Registered participants">
        <Table head={["Name", "Student ID", "Email", "Registered", "Team"]} empty={p.participants.length ? undefined : "Nobody has registered yet."}>
          {p.participants.map((r) => (
            <tr key={r.email}>
              <td className={td}>{r.name}</td>
              <td className={`${td} tabular-nums`}>{r.studentId ?? "–"}</td>
              <td className={`${td} text-gray-600`}>{r.email}</td>
              <td className={`${td} whitespace-nowrap`}>{formatDateTime(r.registeredAt)}</td>
              <td className={td}>{r.team ?? <span className="text-amber-700">No team</span>}</td>
            </tr>
          ))}
        </Table>
      </Section>
    </div>
  );
}

// ---------- FR-056 ----------

function Submissions({ report }: { report: ChallengeReport }) {
  const s = report.submissions;
  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <StatTile label="Submitted" value={s.submitted} hint={`of ${s.teams} team${s.teams === 1 ? "" : "s"}`} />
        <StatTile label="Drafts" value={s.byStatus.DRAFT} />
        <StatTile label="Not started" value={s.notStarted} />
        {s.shortlisted !== null ? (
          <StatTile label="In current round" value={s.shortlisted} hint="shortlisted" />
        ) : (
          <StatTile label="Evaluated" value={s.byStatus.EVALUATED} />
        )}
      </div>
      <div className="max-w-md">
        <div className="mb-1 text-sm text-gray-600">Submission rate</div>
        <Meter value={s.submissionRate} />
      </div>

      <Section title="Proposals" aside={<CsvLink href={`/reports/challenges/${report.challenge.id}/submissions.csv`} />}>
        <Table head={["Team", "Project", "Status", "Submitted", "Links"]} empty={s.rows.length ? undefined : "No teams yet."}>
          {s.rows.map((r) => (
            <tr key={r.teamName}>
              <td className={`${td} font-medium`}>{r.teamName}</td>
              <td className={td}>
                {r.submissionId && r.status !== "DRAFT" ? (
                  <Link to={`/submissions/${r.submissionId}`} className="text-blue-700 hover:underline">{r.projectTitle || "Untitled"}</Link>
                ) : (
                  r.projectTitle || <span className="text-gray-400">–</span>
                )}
                {r.round !== null && r.round > 1 && <span className="ml-1 text-xs text-purple-700">round {r.round}</span>}
              </td>
              <td className={td}>{submissionLabel(r.status)}</td>
              <td className={`${td} whitespace-nowrap`}>{r.submittedAt ? formatDateTime(r.submittedAt) : "–"}</td>
              <td className={`${td} text-xs text-gray-600`}>
                {[r.links.proposal && "Proposal", r.links.presentation && "Slides", r.links.sourceCode && "Code"].filter(Boolean).join(" · ") || "–"}
              </td>
            </tr>
          ))}
        </Table>
      </Section>
    </div>
  );
}

// ---------- FR-057 ----------

function Evaluation({ report, onRound }: { report: ChallengeReport; onRound: (r: number) => void }) {
  const e = report.evaluation;
  return (
    <div className="space-y-4">
      {e.rounds.length > 1 && (
        <div className="flex items-center gap-2 text-sm">
          <span className="text-gray-600">Round</span>
          {e.rounds.map((r) => (
            <button
              key={r}
              onClick={() => onRound(r)}
              className={`rounded border px-3 py-1 ${r === e.round ? "border-blue-600 bg-blue-50 font-medium text-blue-700" : "bg-white hover:bg-gray-50"}`}
            >
              {r}
            </button>
          ))}
        </div>
      )}
      {!e.rubric && <ErrorBox lines={["This challenge has no rubric, so it cannot be evaluated."]} />}
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <StatTile label="Evaluations saved" value={`${e.saved} / ${e.required}`} hint={e.pending ? `${e.pending} pending` : e.required ? "complete" : undefined} />
        <StatTile label="Evaluators" value={e.evaluatorsAssigned} />
        <StatTile label="Proposals" value={e.submissions} hint={`in round ${e.round}`} />
        <StatTile label="Average total" value={num(e.scores.average)} hint={e.scores.count ? `range ${num(e.scores.min)} – ${num(e.scores.max)}` : "no scores yet"} />
      </div>
      <div className="max-w-md">
        <div className="mb-1 text-sm text-gray-600">Completion</div>
        <Meter value={e.completion} />
      </div>

      <Section title="By evaluator">
        <Table head={["Evaluator", "Saved", "Pending", "Average given", "Lowest", "Highest"]} empty={e.byEvaluator.length ? undefined : "No evaluators assigned."}>
          {e.byEvaluator.map((r) => (
            <tr key={r.name}>
              <td className={td}>{r.name}</td>
              <td className={`${td} tabular-nums`}>{r.saved}</td>
              <td className={`${td} tabular-nums ${r.pending ? "text-amber-700" : ""}`}>{r.pending}</td>
              <td className={`${td} tabular-nums`}>{num(r.average)}</td>
              <td className={`${td} tabular-nums`}>{num(r.min)}</td>
              <td className={`${td} tabular-nums`}>{num(r.max)}</td>
            </tr>
          ))}
        </Table>
      </Section>

      <Section title="By proposal" aside={<CsvLink href={`/reports/challenges/${report.challenge.id}/evaluation.csv?round=${e.round}`} />}>
        <Table head={["Team", "Project", "Evaluations", "Average", "Lowest", "Highest"]} empty={e.bySubmission.length ? undefined : "No submitted proposals in this round."}>
          {e.bySubmission.map((r) => (
            <tr key={r.teamName}>
              <td className={`${td} font-medium`}>{r.teamName}</td>
              <td className={td}>{r.projectTitle}</td>
              <td className={`${td} tabular-nums ${r.saved < r.required ? "text-amber-700" : ""}`}>{r.saved} / {r.required}</td>
              <td className={`${td} tabular-nums`}>{num(r.average)}</td>
              <td className={`${td} tabular-nums`}>{num(r.min)}</td>
              <td className={`${td} tabular-nums`}>{num(r.max)}</td>
            </tr>
          ))}
        </Table>
        <p className="text-xs text-gray-500">Totals are weighted rubric scores out of 100. Only saved evaluations by assigned evaluators count, as on the leaderboard.</p>
      </Section>

      {e.byCriterion.length > 0 && (
        <Section title="By criterion">
          <Table head={["Criterion", "Weight", "Average score", "Share of maximum"]}>
            {e.byCriterion.map((c) => (
              <tr key={c.label}>
                <td className={td}>{c.label}</td>
                <td className={`${td} tabular-nums`}>{c.weight}</td>
                <td className={`${td} tabular-nums`}>{c.average === null ? "–" : `${num(c.average)} / ${c.maxScore}`}</td>
                <td className={`${td} w-1/3`}><Meter value={c.averagePercent} /></td>
              </tr>
            ))}
          </Table>
        </Section>
      )}
    </div>
  );
}
