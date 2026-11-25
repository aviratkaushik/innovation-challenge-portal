// FR-058 Innovation activity report: aggregated activity across all challenges for management
// (administrators see it too). Each challenge links to its own report (FR-055 to FR-057).
import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { api, errorLines, type ActivityReport } from "../api";
import { CsvLink, Meter, num, StatTile, Table, td } from "../components/report";
import { ErrorBox, formatDateTime, Section, StatusBadge } from "../components/ui";

const monthLabel = (key: string) => {
  const [y, m] = key.split("-").map(Number);
  return new Date(y, m - 1, 1).toLocaleDateString(undefined, { month: "short", year: "2-digit" });
};

export function ReportsPage() {
  const [report, setReport] = useState<ActivityReport | null>(null);
  const [errors, setErrors] = useState<string[]>([]);

  useEffect(() => {
    api<ActivityReport>("/reports/activity").then(setReport).catch((e) => setErrors(errorLines(e)));
  }, []);

  if (!report) return errors.length ? <ErrorBox lines={errors} /> : <p className="text-gray-500">Loading…</p>;
  const t = report.totals;
  const peak = Math.max(1, ...report.monthly.flatMap((m) => [m.registrations, m.submissions]));
  const winners = report.challenges.filter((c) => c.winners.length > 0);

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold">Innovation activity</h1>
          <p className="text-sm text-gray-600">All challenges · generated {formatDateTime(report.generatedAt)}</p>
        </div>
        <CsvLink href="/reports/activity.csv" />
      </div>

      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <StatTile label="Challenges" value={t.challenges} hint={`${t.running} running · ${t.finished} finished${t.cancelled ? ` · ${t.cancelled} cancelled` : ""}`} />
        <StatTile label="Students taking part" value={t.participants} hint={`${t.registrations} registrations`} />
        <StatTile label="Teams" value={t.teams} />
        <StatTile label="Proposals submitted" value={t.submitted} hint={t.submissionRate === null ? undefined : `${t.submissionRate}% of teams`} />
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <Section title="Last six months">
          <div className="flex h-40 items-end gap-3" role="img" aria-label="Registrations and submissions per month">
            {report.monthly.map((m) => (
              <div key={m.month} className="flex h-full flex-1 flex-col items-center justify-end gap-1">
                <div className="flex h-full w-full items-end justify-center gap-0.5">
                  <span className="w-3 rounded-t bg-blue-600" style={{ height: `${(m.registrations / peak) * 100}%` }} title={`${m.registrations} registrations`} />
                  <span className="w-3 rounded-t bg-emerald-500" style={{ height: `${(m.submissions / peak) * 100}%` }} title={`${m.submissions} submissions`} />
                </div>
                <span className="text-xs text-gray-500">{monthLabel(m.month)}</span>
              </div>
            ))}
          </div>
          <div className="flex gap-4 text-xs text-gray-600">
            <span className="flex items-center gap-1"><span className="h-2.5 w-2.5 rounded-sm bg-blue-600" />Registrations</span>
            <span className="flex items-center gap-1"><span className="h-2.5 w-2.5 rounded-sm bg-emerald-500" />Proposals submitted</span>
          </div>
        </Section>

        <Section title="By category">
          <Table head={["Category", "Challenges", "Registrations", "Submitted"]}>
            {report.byCategory.map((c) => (
              <tr key={c.category}>
                <td className={td}>{c.category}</td>
                <td className={`${td} tabular-nums`}>{c.challenges}</td>
                <td className={`${td} tabular-nums`}>{c.registrations}</td>
                <td className={`${td} tabular-nums`}>{c.submitted}</td>
              </tr>
            ))}
          </Table>
        </Section>
      </div>

      <Section title="Challenges">
        <Table head={["Challenge", "Status", "Registered", "Teams", "Submitted", "Submission rate"]}>
          {report.challenges.map((c) => (
            <tr key={c.id}>
              <td className={td}>
                <Link to={`/reports/challenges/${c.id}`} className="font-medium text-blue-700 hover:underline">{c.title}</Link>
                <div className="text-xs text-gray-500">{c.category}{c.rounds > 1 ? ` · ${c.rounds} rounds` : ""}</div>
              </td>
              <td className={td}><StatusBadge status={c.status} /></td>
              <td className={`${td} tabular-nums`}>{c.registrations}</td>
              <td className={`${td} tabular-nums`}>{c.teams}</td>
              <td className={`${td} tabular-nums`}>{c.submitted}</td>
              <td className={`${td} w-48`}><Meter value={c.submissionRate} /></td>
            </tr>
          ))}
        </Table>
        {t.drafts > 0 && <p className="text-xs text-gray-500">{t.drafts} draft challenge{t.drafts === 1 ? " is" : "s are"} not listed until published.</p>}
      </Section>

      <Section title="Winning projects">
        {winners.length === 0 ? (
          <p className="text-sm text-gray-500">No results have been published yet.</p>
        ) : (
          <Table head={["Challenge", "Winner", "Project", "Score"]}>
            {winners.map((c) =>
              c.winners.map((w) => (
                <tr key={`${c.id}-${w.team}`}>
                  <td className={td}>{c.title}</td>
                  <td className={`${td} font-medium`}>{w.team}</td>
                  <td className={td}>{w.project}</td>
                  <td className={`${td} tabular-nums`}>{num(w.score)}</td>
                </tr>
              )),
            )}
          </Table>
        )}
      </Section>
    </div>
  );
}
