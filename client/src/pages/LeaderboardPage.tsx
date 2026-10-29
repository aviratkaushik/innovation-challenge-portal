// UI-07 Leaderboard and Results (UC-010 Generate Leaderboard, UC-011 Publish Results) for administrators.
import { useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { api, ApiError, errorLines, send, type Leaderboard } from "../api";
import { LeaderboardTable } from "../components/LeaderboardTable";
import { button, ConfirmButton, ErrorBox, StatusBadge } from "../components/ui";

const BADGE: Record<Leaderboard["status"], string> = {
  NOT_GENERATED: "bg-gray-100 text-gray-700",
  GENERATED: "bg-gray-100 text-gray-700",
  RANKED: "bg-blue-100 text-blue-800",
  PUBLISHED: "bg-green-100 text-green-800",
  ARCHIVED: "bg-slate-200 text-slate-700",
};

export function LeaderboardPage() {
  const { id } = useParams();
  const [lb, setLb] = useState<Leaderboard | null>(null);
  const [errors, setErrors] = useState<string[]>([]);
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    api<Leaderboard>(`/challenges/${id}/leaderboard`).then(setLb).catch((e) => setErrors(errorLines(e)));
  }, [id]);

  const run = async (path: "leaderboard" | "results", success: string) => {
    setBusy(true);
    setErrors([]);
    setNotice(null);
    try {
      setLb(await send<Leaderboard>("POST", `/challenges/${id}/${path}`));
      setNotice(success || null); // publishing shows the "Results are published" banner instead
    } catch (err) {
      setErrors(err instanceof ApiError ? [err.message] : errorLines(err));
      // Refresh so the page reflects the latest state (e.g. a stale or provisional ranking).
      api<Leaderboard>(`/challenges/${id}/leaderboard`).then(setLb).catch(() => undefined);
    } finally {
      setBusy(false);
    }
  };

  if (!lb) return errors.length ? <ErrorBox lines={errors} /> : <p className="text-gray-500">Loading…</p>;

  const published = lb.status === "PUBLISHED" || lb.status === "ARCHIVED";
  const pending = lb.pendingEvaluations ?? 0;

  return (
    <div className="space-y-4">
      <Link to={`/challenges/${lb.challenge.id}`} className="text-sm text-blue-700 hover:underline">
        ← {lb.challenge.title}
      </Link>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <h1 className="text-2xl font-semibold">Leaderboard – {lb.challenge.title}</h1>
          <span className={`rounded px-2 py-0.5 text-xs font-medium ${BADGE[lb.status]}`}>{lb.status.replace("_", " ")}</span>
          {lb.status === "RANKED" && lb.provisional && (
            <span className="rounded bg-amber-100 px-2 py-0.5 text-xs font-medium text-amber-800">PROVISIONAL</span>
          )}
        </div>
        <StatusBadge status={lb.challenge.status} />
      </div>

      {!published && (
        <div className="flex flex-wrap gap-2">
          <button disabled={busy || !lb.canGenerate} onClick={() => run("leaderboard", "Leaderboard generated.")} className={button.secondary}>
            {lb.status === "NOT_GENERATED" ? "Generate Leaderboard" : "Generate / Refresh Leaderboard"}
          </button>
          <ConfirmButton
            label="Publish Results"
            confirmLabel="Yes, publish results to everyone"
            disabled={busy || !lb.canPublish}
            onConfirm={() => run("results", "")}
            className={button.primary}
          />
        </div>
      )}

      {!lb.canGenerate && !published && (
        <p className="text-sm text-gray-600">
          The leaderboard can be generated once the challenge is under evaluation (use “Start evaluation” on the challenge page).
        </p>
      )}
      {lb.status === "RANKED" && pending > 0 ? (
        // MSG-10
        <p className="rounded border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900">
          Provisional: {pending} of {lb.requiredEvaluations} required evaluation{lb.requiredEvaluations === 1 ? "" : "s"}{" "}
          {pending === 1 ? "is" : "are"} pending. Publish Results is disabled until all required evaluations are complete.
        </p>
      ) : (
        lb.status === "RANKED" &&
        (lb.stale || lb.provisional) && (
          <p className="rounded border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900">
            Evaluations have changed since this leaderboard was generated. Generate it again before publishing.
          </p>
        )
      )}
      {published && (
        <p className="rounded border border-green-300 bg-green-50 p-3 text-sm text-green-900">
          Results are published. Participants can see this leaderboard and their evaluator feedback.
          {lb.status === "ARCHIVED" && " The challenge is completed and kept as a historical record."}
        </p>
      )}

      <ErrorBox lines={errors} />
      {notice && <p role="status" className="rounded bg-green-50 p-2 text-sm text-green-800">{notice}</p>}

      {lb.entries.length > 0 ? (
        <LeaderboardTable lb={lb} staff />
      ) : (
        lb.status === "NOT_GENERATED" && <p className="text-sm text-gray-500">No leaderboard has been generated yet.</p>
      )}
    </div>
  );
}
