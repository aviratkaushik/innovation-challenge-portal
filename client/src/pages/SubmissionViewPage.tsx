// Read-only view of one submission for administrators, management and (from I4) assigned evaluators.
import { useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { api, type SubmissionView } from "../api";
import { formatDateTime } from "../components/ui";
import { ReadOnly } from "./SubmissionWorkspacePage";

export function SubmissionViewPage() {
  const { id } = useParams();
  const [s, setS] = useState<SubmissionView | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    api<SubmissionView>(`/submissions/${id}`).then(setS).catch((e) => setError(e.message));
  }, [id]);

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
    </div>
  );
}
