// FR-056 Submission summary for a challenge (administrator).
import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { api, errorLines, type ChallengeDetails, type SubmissionStatus } from "../../api";
import { ErrorBox, formatDateTime, Section } from "../ui";

interface Row {
  teamId: number;
  teamName: string;
  submission: {
    id: number;
    projectTitle: string;
    status: SubmissionStatus;
    round: number;
    submittedAt: string | null;
    updatedAt: string;
    evaluationsSaved: number;
    evaluatorsAssigned: number;
  } | null;
}

const STATUS_STYLE: Record<SubmissionStatus | "NONE", string> = {
  NONE: "bg-gray-100 text-gray-600",
  DRAFT: "bg-amber-100 text-amber-800",
  SUBMITTED: "bg-green-100 text-green-800",
  UNDER_EVALUATION: "bg-blue-100 text-blue-800",
  EVALUATED: "bg-purple-100 text-purple-800",
};

export function SubmissionsPanel({ challenge }: { challenge: ChallengeDetails }) {
  const [rows, setRows] = useState<Row[] | null>(null);
  const [errors, setErrors] = useState<string[]>([]);

  useEffect(() => {
    api<Row[]>(`/challenges/${challenge.id}/submissions`).then(setRows).catch((e) => setErrors(errorLines(e)));
  }, [challenge.id]);

  if (!rows) return <Section title="Submissions">{errors.length ? <ErrorBox lines={errors} /> : <p className="text-sm text-gray-500">Loading…</p>}</Section>;

  const submitted = rows.filter((r) => r.submission && r.submission.status !== "DRAFT").length;

  return (
    <Section title={`Submissions (${submitted} of ${rows.length} teams submitted)`}>
      {rows.length === 0 ? (
        <p className="text-sm text-gray-500">No teams yet.</p>
      ) : (
        <ul className="divide-y text-sm">
          {rows.map((r) => {
            const status = r.submission?.status ?? "NONE";
            return (
              <li key={r.teamId} className="flex flex-wrap items-center justify-between gap-2 py-2">
                <span>
                  <span className="font-medium">{r.teamName}</span>
                  {r.submission?.projectTitle && <span className="text-gray-600"> · {r.submission.projectTitle}</span>}
                  <br />
                  <span className="text-xs text-gray-500">
                    {r.submission?.submittedAt
                      ? `Submitted ${formatDateTime(r.submission.submittedAt)} · ${r.submission.evaluationsSaved} of ${r.submission.evaluatorsAssigned} evaluations`
                      : r.submission
                        ? `Draft last saved ${formatDateTime(r.submission.updatedAt)}`
                        : "Not started"}
                  </span>
                </span>
                <span className="flex items-center gap-2">
                  {r.submission && r.submission.round > 1 && (
                    <span className="rounded bg-purple-100 px-2 py-0.5 text-xs font-medium text-purple-800">Round {r.submission.round}</span>
                  )}
                  <span className={`rounded px-2 py-0.5 text-xs font-medium ${STATUS_STYLE[status]}`}>
                    {status === "NONE" ? "Not started" : status.replace("_", " ").toLowerCase()}
                  </span>
                  {r.submission && (
                    <Link to={`/submissions/${r.submission.id}`} className="text-blue-700 hover:underline">
                      View
                    </Link>
                  )}
                </span>
              </li>
            );
          })}
        </ul>
      )}
    </Section>
  );
}
