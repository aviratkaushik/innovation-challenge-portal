// UI-02 Challenge Details (FR-019, FR-020).
// TODO(I2): show the participant's registration and team status here.
import { useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { api, type ChallengeDetails } from "../api";
import { useAuth } from "../auth";

export function ChallengeDetailsPage() {
  const { id } = useParams();
  const { user } = useAuth();
  const [challenge, setChallenge] = useState<ChallengeDetails | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    api<ChallengeDetails>(`/challenges/${id}`)
      .then(setChallenge)
      .catch((e) => setError(e.message));
  }, [id]);

  if (error) return <p className="text-red-700">{error}</p>;
  if (!challenge) return <p className="text-gray-500">Loading…</p>;

  const rows: [string, string | null][] = [
    ["Category", challenge.category],
    ["Status", challenge.status],
    ["Registration deadline", new Date(challenge.registrationDeadline).toLocaleString()],
    ["Submission deadline", new Date(challenge.submissionDeadline).toLocaleString()],
    ["Team size", `${challenge.minTeamSize}–${challenge.maxTeamSize} members`],
    ["Eligibility", challenge.eligibilityCriteria],
    ["Submission requirements", challenge.submissionRequirements],
  ];

  return (
    <div className="space-y-4">
      <h1 className="text-2xl font-semibold">{challenge.title}</h1>
      <p className="text-gray-700">{challenge.description}</p>
      <dl className="grid gap-x-6 gap-y-2 rounded-lg border bg-white p-4 sm:grid-cols-[max-content_1fr]">
        {rows
          .filter(([, value]) => value)
          .map(([label, value]) => (
            <div key={label} className="contents">
              <dt className="text-sm text-gray-500">{label}</dt>
              <dd>{value}</dd>
            </div>
          ))}
      </dl>
      {user?.role === "PARTICIPANT" && (
        <Link to={`/challenges/${challenge.id}/submission`} className="inline-block rounded bg-blue-600 px-4 py-2 text-white">
          Open Submission Workspace
        </Link>
      )}
      {user?.role === "ADMINISTRATOR" && (
        <Link to={`/admin/challenges/${challenge.id}/leaderboard`} className="inline-block rounded bg-blue-600 px-4 py-2 text-white">
          Leaderboard and Results
        </Link>
      )}
    </div>
  );
}
