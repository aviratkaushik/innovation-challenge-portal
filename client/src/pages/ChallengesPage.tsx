// Challenge listing with search and filters (FR-016 to FR-018).
import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { api, type ChallengeStatus, type ChallengeSummary } from "../api";
import { useAuth } from "../auth";
import { button, formatDateTime, StatusBadge, statusLabel } from "../components/ui";

const STATUSES: ChallengeStatus[] = [
  "DRAFT",
  "PUBLISHED",
  "REGISTRATION_CLOSED",
  "UNDER_EVALUATION",
  "RESULTS_PUBLISHED",
  "COMPLETED",
  "CANCELLED",
];

export function ChallengesPage() {
  const { user } = useAuth();
  const isAdmin = user?.role === "ADMINISTRATOR";
  const [q, setQ] = useState("");
  const [status, setStatus] = useState("");
  const [category, setCategory] = useState("");
  const [categories, setCategories] = useState<string[]>([]);
  const [challenges, setChallenges] = useState<ChallengeSummary[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    api<string[]>("/challenges/categories").then(setCategories).catch(() => setCategories([]));
  }, []);

  useEffect(() => {
    const params = new URLSearchParams();
    if (q) params.set("q", q);
    if (status) params.set("status", status);
    if (category) params.set("category", category);
    const timer = setTimeout(() => {
      api<ChallengeSummary[]>(`/challenges?${params}`)
        .then(setChallenges)
        .catch((e) => setError(e.message));
    }, 250);
    return () => clearTimeout(timer);
  }, [q, status, category]);

  const visibleStatuses = isAdmin || user?.role === "MANAGEMENT" ? STATUSES : STATUSES.filter((s) => s !== "DRAFT");

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-semibold">Innovation challenges</h1>
        {isAdmin && (
          <Link to="/admin/challenges/new" className={button.primary}>
            New challenge
          </Link>
        )}
      </div>
      <div className="grid gap-2 sm:grid-cols-[1fr_auto_auto]">
        <input
          placeholder="Search challenges…"
          aria-label="Search challenges"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          className="w-full rounded border px-3 py-2"
        />
        <select aria-label="Filter by status" value={status} onChange={(e) => setStatus(e.target.value)} className="rounded border px-3 py-2">
          <option value="">All statuses</option>
          {visibleStatuses.map((s) => (
            <option key={s} value={s}>
              {statusLabel(s)}
            </option>
          ))}
        </select>
        <select aria-label="Filter by category" value={category} onChange={(e) => setCategory(e.target.value)} className="rounded border px-3 py-2">
          <option value="">All categories</option>
          {categories.map((c) => (
            <option key={c} value={c}>
              {c}
            </option>
          ))}
        </select>
      </div>
      {error && <p className="text-red-700">{error}</p>}
      {challenges?.length === 0 && <p className="text-gray-500">No challenges found.</p>}
      <ul className="space-y-3">
        {challenges?.map((c) => (
          <li key={c.id}>
            <Link to={`/challenges/${c.id}`} className="block rounded-lg border bg-white p-4 hover:border-blue-500">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-medium">{c.title}</span>
                <StatusBadge status={c.status} />
              </div>
              <p className="mt-1 text-sm text-gray-600">
                {[
                  c.category,
                  c.minTeamSize && c.maxTeamSize ? `Team size ${c.minTeamSize}–${c.maxTeamSize}` : null,
                  c.submissionDeadline ? `Submit by ${formatDateTime(c.submissionDeadline)}` : null,
                ]
                  .filter(Boolean)
                  .join(" · ") || "Not configured yet"}
              </p>
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}
