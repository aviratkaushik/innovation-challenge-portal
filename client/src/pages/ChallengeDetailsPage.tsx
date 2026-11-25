// UI-02 Challenge Details (FR-019, FR-020). Participants register and form teams here (FR-021 to FR-030);
// administrators manage the challenge (FR-009 to FR-015).
import { useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { api, type ChallengeDetails } from "../api";
import { useAuth } from "../auth";
import { button, formatDateTime, StatusBadge } from "../components/ui";
import { ChallengeActions } from "../components/admin/ChallengeActions";
import { EvaluatorPicker } from "../components/admin/EvaluatorPicker";
import { RubricEditor } from "../components/admin/RubricEditor";
import { ParticipantsPanel } from "../components/admin/ParticipantsPanel";
import { SubmissionsPanel } from "../components/admin/SubmissionsPanel";
import { ParticipationPanel } from "../components/participant/ParticipationPanel";
import { ResultsPanel } from "../components/ResultsPanel";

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

  const isAdmin = user?.role === "ADMINISTRATOR";
  const editable = !["RESULTS_PUBLISHED", "COMPLETED", "CANCELLED"].includes(challenge.status);

  const rows: [string, string | null][] = [
    ["Category", challenge.category],
    ["Starts", challenge.startDate && formatDateTime(challenge.startDate)],
    ["Ends", challenge.endDate && formatDateTime(challenge.endDate)],
    ["Registration deadline", challenge.registrationDeadline && formatDateTime(challenge.registrationDeadline)],
    ["Submission deadline", challenge.submissionDeadline && formatDateTime(challenge.submissionDeadline)],
    [
      "Team size",
      challenge.minTeamSize && challenge.maxTeamSize ? `${challenge.minTeamSize}–${challenge.maxTeamSize} members` : null,
    ],
    ["Eligibility", challenge.eligibilityCriteria],
    ["Submission requirements", challenge.submissionRequirements],
    ["Instructions", challenge.instructions],
  ];

  return (
    <div className="space-y-4">
      <Link to="/challenges" className="text-sm text-blue-700 hover:underline">
        ← All challenges
      </Link>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-3">
          <h1 className="text-2xl font-semibold">{challenge.title}</h1>
          <StatusBadge status={challenge.status} />
        </div>
        {isAdmin && editable && (
          <Link to={`/admin/challenges/${challenge.id}/edit`} className={button.secondary}>
            Edit details
          </Link>
        )}
      </div>
      {challenge.status === "CANCELLED" && (
        <p className="rounded border border-red-200 bg-red-50 p-3 text-sm text-red-800">
          This challenge was cancelled.{challenge.cancellationReason ? ` Reason: ${challenge.cancellationReason}` : ""}
        </p>
      )}
      {challenge.description && <p className="whitespace-pre-line text-gray-700">{challenge.description}</p>}
      {rows.some(([, value]) => value) && (
        <dl className="grid gap-x-6 gap-y-2 rounded-lg border bg-white p-4 sm:grid-cols-[max-content_1fr]">
          {rows
            .filter(([, value]) => value)
            .map(([label, value]) => (
              <div key={label} className="contents">
                <dt className="text-sm text-gray-500">{label}</dt>
                <dd className="whitespace-pre-line">{value}</dd>
              </div>
            ))}
        </dl>
      )}

      {isAdmin ? (
        <div className="grid gap-4 lg:grid-cols-2">
          <div className="space-y-4">
            <ChallengeActions challenge={challenge} onChange={setChallenge} />
            <EvaluatorPicker challenge={challenge} onChange={setChallenge} />
          </div>
          <div className="space-y-4">
            <RubricEditor key={challenge.rubric?.id ?? "new"} challenge={challenge} onChange={setChallenge} />
            {challenge.status !== "DRAFT" && <ParticipantsPanel challenge={challenge} />}
            {challenge.status !== "DRAFT" && <SubmissionsPanel challenge={challenge} />}
          </div>
          {challenge.status !== "DRAFT" && (
            <div className="flex flex-wrap gap-2">
              <Link to={`/admin/challenges/${challenge.id}/leaderboard`} className={`${button.secondary} w-fit`}>
                Leaderboard and results
              </Link>
              <Link to={`/reports/challenges/${challenge.id}`} className={`${button.secondary} w-fit`}>
                Challenge report
              </Link>
            </div>
          )}
        </div>
      ) : (
        <>
          {user?.role === "MANAGEMENT" && challenge.status !== "DRAFT" && (
            <div className="flex flex-wrap gap-2">
              <Link to={`/reports/challenges/${challenge.id}`} className={`${button.secondary} w-fit`}>
                Challenge report
              </Link>
              <Link to={`/admin/challenges/${challenge.id}/leaderboard`} className={`${button.secondary} w-fit`}>
                Leaderboard
              </Link>
            </div>
          )}
          {challenge.rubric && challenge.rubric.criteria.length > 0 && (
            <div className="rounded-lg border bg-white p-4">
              <h2 className="mb-2 font-semibold">How submissions are judged</h2>
              <ul className="list-disc pl-5 text-sm">
                {challenge.rubric.criteria.map((c) => (
                  <li key={c.id}>
                    {c.label} <span className="text-gray-500">(weight {c.weight})</span>
                  </li>
                ))}
              </ul>
            </div>
          )}
          {(challenge.status === "RESULTS_PUBLISHED" || challenge.status === "COMPLETED") && <ResultsPanel challenge={challenge} />}
          {user?.role === "PARTICIPANT" && challenge.status !== "CANCELLED" && <ParticipationPanel challenge={challenge} />}
        </>
      )}
    </div>
  );
}
