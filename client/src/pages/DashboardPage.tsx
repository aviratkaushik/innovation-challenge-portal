// UI-01 Role Dashboard - role-specific menu, plus the participant's own challenges.
import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { api, type ChallengeSummary, type Role } from "../api";
import { useAuth } from "../auth";
import { formatDateTime, StatusBadge } from "../components/ui";

const MENU: Record<Role, { to: string; label: string }[]> = {
  PARTICIPANT: [{ to: "/challenges", label: "Browse challenges" }],
  EVALUATOR: [{ to: "/evaluator/submissions", label: "Assigned submissions" }],
  ADMINISTRATOR: [{ to: "/challenges", label: "Manage challenges" }],
  MANAGEMENT: [{ to: "/challenges", label: "Innovation activity" }],
};

export function DashboardPage() {
  const { user } = useAuth();
  if (!user) return null;
  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-semibold">Welcome, {user.name}</h1>
      <div className="grid gap-3 sm:grid-cols-2">
        {MENU[user.role].map((item) => (
          <Link key={item.to} to={item.to} className="rounded-lg border bg-white p-4 hover:border-blue-500">
            {item.label}
          </Link>
        ))}
      </div>
      {user.role === "PARTICIPANT" && <MyChallenges />}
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
