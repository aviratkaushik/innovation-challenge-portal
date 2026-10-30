// Read-only view of one submission for administrators and management, with its evaluations (FR-041, FR-044).
import { useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { api, type EvaluationList, type SubmissionView } from "../api";
import { useAuth } from "../auth";
import { formatDateTime, Section } from "../components/ui";
import { ReadOnly } from "./SubmissionWorkspacePage";

export function SubmissionViewPage() {
  const { id } = useParams();
  const { user } = useAuth();
  const [s, setS] = useState<SubmissionView | null>(null);
  const [evals, setEvals] = useState<EvaluationList | null>(null);
  const [error, setError] = useState<string | null>(null);
  const isStaff = user?.role === "ADMINISTRATOR" || user?.role === "MANAGEMENT";

  useEffect(() => {
    api<SubmissionView>(`/submissions/${id}`).then(setS).catch((e) => setError(e.message));
    if (isStaff) api<EvaluationList>(`/submissions/${id}/evaluations`).then(setEvals).catch(() => setEvals(null));
  }, [id, isStaff]);

  if (error) return <p className="text-red-700">{error}</p>;
  if (!s) return <p className="text-gray-500">Loading…</p>;

  return (
    <div className="space-y-4">
      <Link to={`/challenges/${s.challenge.id}`} className="text-sm text-blue-700 hover:underline">
        ← {s.challenge.title}
      </Link>
      <div>
        <h1 className="text-2xl font-semibold">{s.projectTitle || "Untitled proposal"}</h1>
        <p className="mt-1 text-sm text-gray-600">
          {s.team.name} · {s.team.members.map((m) => m.name).join(", ")}
        </p>
        <p className="text-sm text-gray-600">
          Status: {s.status.replace("_", " ")}
          {s.submittedAt ? ` · submitted ${formatDateTime(s.submittedAt)}` : ` · last saved ${formatDateTime(s.updatedAt)}`}
        </p>
      </div>
      <ReadOnly fields={s} />

      {evals && s.status !== "DRAFT" && (
        <Section title={`Evaluations (${evals.evaluations.length} of ${evals.assigned} evaluators)`}>
          {evals.evaluations.length === 0 ? (
            <p className="text-sm text-gray-500">No evaluations saved yet.</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="text-left text-gray-500">
                  <tr>
                    {evals.roundReached > 1 && <th className="py-1 pr-3 font-normal">Round</th>}
                    <th className="py-1 pr-3 font-normal">Evaluator</th>
                    {evals.criteria.map((c) => (
                      <th key={c.id} className="py-1 pr-3 font-normal">
                        {c.label} <span className="text-xs">/{c.maxScore}</span>
                      </th>
                    ))}
                    <th className="py-1 pr-3 font-normal">Total</th>
                    <th className="py-1 font-normal">Comments</th>
                  </tr>
                </thead>
                <tbody>
                  {evals.evaluations.map((e) => (
                    <tr key={`${e.round}-${e.evaluator.id}`} className="border-t align-top">
                      {evals.roundReached > 1 && <td className="py-2 pr-3">{e.round}</td>}
                      <td className="py-2 pr-3">
                        {e.evaluator.name}
                        <div className="text-xs text-gray-500">{formatDateTime(e.recordedAt)}</div>
                      </td>
                      {evals.criteria.map((c) => (
                        <td key={c.id} className="py-2 pr-3">{e.scores[c.id] ?? "–"}</td>
                      ))}
                      <td className="py-2 pr-3 font-medium">{e.total.toFixed(2)}</td>
                      <td className="py-2 whitespace-pre-line text-gray-700">{e.comments || "–"}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Section>
      )}
    </div>
  );
}
