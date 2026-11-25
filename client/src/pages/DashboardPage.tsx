// UI-01 Role Dashboard - role-specific menu, plus the participant's own challenges and,
// for administrators, the FR-059 administrative dashboard (increment I7b).
import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { api, errorLines, type AdminDashboard, type ChallengeSummary, type Role } from "../api";
import { useAuth } from "../auth";
import { StatTile, Table, td } from "../components/report";
import { ErrorBox, formatDateTime, Section, StatusBadge } from "../components/ui";

const MENU: Record<Role, { to: string; label: string }[]> = {
  PARTICIPANT: [{ to: "/challenges", label: "Browse challenges" }],
  EVALUATOR: [{ to: "/evaluator/submissions", label: "Assigned submissions" }],
  ADMINISTRATOR: [
    { to: "/challenges", label: "Manage challenges" },
    { to: "/admin/challenges/new", label: "Create a challenge" },
    { to: "/reports", label: "Reports" },
    { to: "/admin/users", label: "Users and roles" },
  ],
  MANAGEMENT: [
    { to: "/reports", label: "Innovation activity report" },
    { to: "/challenges", label: "Browse challenges" },
  ],
};

export function DashboardPage() {
  const { user } = useAuth();
  if (!user) return null;
  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-semibold">Welcome, {user.name}</h1>
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {MENU[user.role].map((item) => (
          <Link key={item.to} to={item.to} className="rounded-lg border bg-white p-4 hover:border-blue-500">
            {item.label}
          </Link>
        ))}
      </div>
      {user.role === "PARTICIPANT" && <MyChallenges />}
      {user.role === "ADMINISTRATOR" && <AdminSummary />}
    </div>
  );
}

function MyChallenges() {
  const [challenges, setChallenges] = useState<ChallengeSummary[] | null>(null);

  useEffect(() => {
    api<ChallengeSummary[]>("/challenges?mine=true").then(setChallenges).catch(() => setChallenges([]));
  }, []);

  return (
    <section className="space-y-3">
      <h2 className="text-lg font-semibold">My challenges</h2>
      {challenges === null ? (
        <p className="text-sm text-gray-500">Loading…</p>
      ) : challenges.length === 0 ? (
        <p className="text-sm text-gray-500">You haven't registered for any challenges yet.</p>
      ) : (
        <ul className="space-y-2">
          {challenges.map((c) => (
            <li key={c.id}>
              <Link to={`/challenges/${c.id}`} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border bg-white p-3 hover:border-blue-500">
                <span>
                  <span className="font-medium">{c.title}</span>
                  {c.submissionDeadline && (
                    <span className="text-sm text-gray-600"> · submit by {formatDateTime(c.submissionDeadline)}</span>
                  )}
                </span>
                <StatusBadge status={c.status} />
              </Link>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

// ---------- FR-059 Administrative dashboard ----------

const timeAgo = (iso: string) => {
  const minutes = Math.round((Date.now() - new Date(iso).getTime()) / 60_000);
  if (minutes < 60) return minutes < 1 ? "just now" : `${minutes} min ago`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return `${hours} h ago`;
  const days = Math.round(hours / 24);
  return `${days} day${days === 1 ? "" : "s"} ago`;
};

const daysLeft = (iso: string) => {
  const d = Math.ceil((new Date(iso).getTime() - Date.now()) / 86_400_000);
  return d <= 1 ? "within a day" : `in ${d} days`;
};

function AdminSummary() {
  const [data, setData] = useState<AdminDashboard | null>(null);
  const [errors, setErrors] = useState<string[]>([]);

  useEffect(() => {
    api<AdminDashboard>("/reports/dashboard").then(setData).catch((e) => setErrors(errorLines(e)));
  }, []);

  if (!data) return errors.length ? <ErrorBox lines={errors} /> : <p className="text-sm text-gray-500">Loading summary…</p>;
  const c = data.counts;
  const running = c.PUBLISHED + c.REGISTRATION_CLOSED + c.UNDER_EVALUATION;

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <StatTile label="Running" value={running} hint={`${c.PUBLISHED} open · ${c.REGISTRATION_CLOSED} closed · ${c.UNDER_EVALUATION} judging`} />
        <StatTile label="Drafts" value={c.DRAFT} />
        <StatTile label="Results published" value={c.RESULTS_PUBLISHED} hint={c.COMPLETED ? `${c.COMPLETED} archived` : undefined} />
        <StatTile label="Cancelled" value={c.CANCELLED} />
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <Section title="Needs your attention">
          {data.attention.length === 0 ? (
            <p className="text-sm text-gray-500">Nothing is waiting on you.</p>
          ) : (
            <ul className="space-y-2">
              {data.attention.map((a) => (
                <li key={a.challengeId}>
                  <Link
                    to={`/challenges/${a.challengeId}`}
                    className={`block rounded border-l-4 bg-gray-50 px-3 py-2 text-sm hover:bg-gray-100 ${a.level === "action" ? "border-amber-500" : "border-gray-300"}`}
                  >
                    <span className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-medium">{a.title}</span>
                      <StatusBadge status={a.status} />
                    </span>
                    <span className="text-gray-600">{a.message}</span>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </Section>

        <Section title="Deadlines in the next 14 days">
          {data.deadlines.length === 0 ? (
            <p className="text-sm text-gray-500">No deadlines coming up.</p>
          ) : (
            <ul className="divide-y text-sm">
              {data.deadlines.map((d) => (
                <li key={`${d.challengeId}-${d.kind}`} className="flex flex-wrap items-baseline justify-between gap-2 py-2">
                  <Link to={`/challenges/${d.challengeId}`} className="font-medium text-blue-700 hover:underline">{d.title}</Link>
                  <span className="text-gray-600">
                    {d.kind === "registration" ? "Registration closes" : "Submissions close"} {daysLeft(d.at)}
                    <span className="block text-right text-xs text-gray-400">{formatDateTime(d.at)}</span>
                  </span>
                </li>
              ))}
            </ul>
          )}
        </Section>
      </div>

      <Section title="Active challenges" aside={<Link to="/reports" className="text-sm text-blue-700 hover:underline">All reports</Link>}>
        <Table head={["Challenge", "Status", "Registered", "Teams", "Submitted", "Evaluations"]} empty={data.active.length ? undefined : "No published challenges."}>
          {data.active.map((r) => (
            <tr key={r.id}>
              <td className={td}><Link to={`/reports/challenges/${r.id}`} className="font-medium text-blue-700 hover:underline">{r.title}</Link></td>
              <td className={td}><StatusBadge status={r.status} /></td>
              <td className={`${td} tabular-nums`}>{r.registrations}</td>
              <td className={`${td} tabular-nums`}>{r.teams}</td>
              <td className={`${td} tabular-nums`}>{r.submitted}</td>
              <td className={`${td} tabular-nums`}>
                {r.evaluation ? `${r.evaluation.saved} / ${r.evaluation.required}${r.evaluation.round > 1 ? ` (round ${r.evaluation.round})` : ""}` : "–"}
              </td>
            </tr>
          ))}
        </Table>
      </Section>

      <Section title="Recent activity">
        {data.recentActivity.length === 0 ? (
          <p className="text-sm text-gray-500">No activity recorded yet.</p>
        ) : (
          <ul className="divide-y text-sm">
            {data.recentActivity.map((a) => (
              <li key={a.id} className="flex flex-wrap items-baseline justify-between gap-2 py-2">
                <span>
                  <span className="font-medium">{a.who}</span> {a.what}
                  {a.challenge && (
                    <>
                      {" · "}
                      <Link to={`/challenges/${a.challenge.id}`} className="text-blue-700 hover:underline">{a.challenge.title}</Link>
                    </>
                  )}
                </span>
                <span className="text-xs text-gray-400" title={formatDateTime(a.at)}>{timeAgo(a.at)}</span>
              </li>
            ))}
          </ul>
        )}
      </Section>
    </div>
  );
}
