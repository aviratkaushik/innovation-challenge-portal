// UI-05 Assigned Submissions (FR-039, FR-044).
import { useEffect, useState } from "react";
import { Link, useLocation } from "react-router-dom";
import { api, type AssignedChallenge } from "../api";
import { button, formatDateTime, StatusBadge } from "../components/ui";

export function AssignedSubmissionsPage() {
  const [data, setData] = useState<AssignedChallenge[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const notice = (useLocation().state as { notice?: string } | null)?.notice;

  useEffect(() => {
    api<AssignedChallenge[]>("/evaluator/submissions").then(setData).catch((e) => setError(e.message));
  }, []);

  if (error) return <p className="text-red-700">{error}</p>;
  if (!data) return <p className="text-gray-500">Loading…</p>;

  return (
    <div className="space-y-5">
      <h1 className="text-2xl font-semibold">Assigned submissions</h1>
      {notice && <p role="status" className="rounded bg-green-50 p-2 text-sm text-green-800">{notice}</p>}
      {data.length === 0 && <p className="text-gray-500">You have not been assigned to any challenges yet.</p>}

      {data.map(({ challenge, submissions }) => {
        const done = submissions.filter((s) => s.myEvaluation).length;
        return (
          <section key={challenge.id} className="space-y-3 rounded-lg border bg-white p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="font-semibold">
                <Link to={`/challenges/${challenge.id}`} className="hover:underline">{challenge.title}</Link>
                {challenge.currentRound > 1 && <span className="ml-2 text-sm font-normal text-purple-800">Round {challenge.currentRound} · shortlisted proposals</span>}
              </h2>
              <span className="flex items-center gap-2 text-sm text-gray-600">
                {submissions.length > 0 && `${done} of ${submissions.length} evaluated`}
                <StatusBadge status={challenge.status} />
              </span>
            </div>
            {!challenge.evaluationOpen && (
              <p className="text-sm text-gray-600">
                {challenge.status === "PUBLISHED" || challenge.status === "REGISTRATION_CLOSED"
                  ? "Scoring opens when the administrator starts evaluation. You can read submitted proposals now."
                  : "Evaluation for this challenge is closed."}
              </p>
            )}
            {submissions.length === 0 ? (
              <p className="text-sm text-gray-500">No proposals have been submitted yet.</p>
            ) : (
              <ul className="divide-y text-sm">
                {submissions.map((s) => (
                  <li key={s.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
                    <span>
                      <span className="font-medium">{s.projectTitle}</span>
                      <span className="text-gray-600"> · {s.teamName}</span>
                      <br />
                      <span className="text-xs text-gray-500">Submitted {formatDateTime(s.submittedAt)}</span>
                    </span>
                    <span className="flex items-center gap-3">
                      {s.myEvaluation ? (
                        <span className="text-green-700">Saved · {s.myEvaluation.total.toFixed(2)} / 100</span>
                      ) : (
                        <span className="text-amber-700">Not evaluated</span>
                      )}
                      <Link
                        to={`/evaluator/submissions/${s.id}/evaluate`}
                        className={challenge.evaluationOpen && !s.myEvaluation ? button.primary : button.secondary}
                      >
                        {!challenge.evaluationOpen ? "View" : s.myEvaluation ? "Update" : "Evaluate"}
                      </Link>
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </section>
        );
      })}
    </div>
  );
}
