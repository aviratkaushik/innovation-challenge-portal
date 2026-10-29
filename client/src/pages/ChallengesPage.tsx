// Challenge listing with search and filter (FR-016 to FR-018).
import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { api, type ChallengeSummary } from "../api";

const formatDate = (iso: string) => new Date(iso).toLocaleString();

export function ChallengesPage() {
  const [q, setQ] = useState("");
  const [challenges, setChallenges] = useState<ChallengeSummary[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const params = new URLSearchParams(q ? { q } : {});
    const timer = setTimeout(() => {
      api<ChallengeSummary[]>(`/challenges?${params}`)
        .then(setChallenges)
        .catch((e) => setError(e.message));
    }, 250);
    return () => clearTimeout(timer);
  }, [q]);

  return (
    <div className="space-y-4">
      <h1 className="text-2xl font-semibold">Innovation challenges</h1>
      <input
        placeholder="Search challenges…"
        value={q}
        onChange={(e) => setQ(e.target.value)}
        className="w-full rounded border px-3 py-2"
      />
      {error && <p className="text-red-700">{error}</p>}
      {challenges?.length === 0 && <p className="text-gray-500">No challenges found.</p>}
      <ul className="space-y-3">
        {challenges?.map((c) => (
          <li key={c.id}>
            <Link to={`/challenges/${c.id}`} className="block rounded-lg border bg-white p-4 hover:border-blue-500">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-medium">{c.title}</span>
                <span className="rounded bg-gray-100 px-2 py-0.5 text-xs">{c.status}</span>
              </div>
              <p className="mt-1 text-sm text-gray-600">
                {c.category} · Team size {c.minTeamSize}–{c.maxTeamSize} · Submit by {formatDate(c.submissionDeadline)}
              </p>
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}
