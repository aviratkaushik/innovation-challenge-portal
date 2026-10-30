// UI-07 Leaderboard and Results (UC-010 Generate Leaderboard, UC-011 Publish Results) for administrators.
// CR-001: one leaderboard per round; the current round can be shortlisted into the next one or published.
import { useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { api, ApiError, errorLines, send, type Leaderboard, type LeaderboardStatus } from "../api";
import { LeaderboardTable } from "../components/LeaderboardTable";
import { button, ConfirmButton, ErrorBox, StatusBadge } from "../components/ui";

const BADGE: Record<LeaderboardStatus, string> = {
  NOT_GENERATED: "bg-gray-100 text-gray-700",
  GENERATED: "bg-gray-100 text-gray-700",
  RANKED: "bg-blue-100 text-blue-800",
  SHORTLISTED: "bg-purple-100 text-purple-800",
  PUBLISHED: "bg-green-100 text-green-800",
  ARCHIVED: "bg-slate-200 text-slate-700",
};

export function LeaderboardPage() {
  const { id } = useParams();
  const [lb, setLb] = useState<Leaderboard | null>(null);
  const [viewRound, setViewRound] = useState<number | null>(null); // null = current round
  const [count, setCount] = useState("");
  const [errors, setErrors] = useState<string[]>([]);
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const load = (round: number | null) =>
    api<Leaderboard>(`/challenges/${id}/leaderboard${round ? `?round=${round}` : ""}`).then(setLb).catch((e) => setErrors(errorLines(e)));

  useEffect(() => {
    load(viewRound);
  }, [id, viewRound]); // eslint-disable-line react-hooks/exhaustive-deps

  const run = async (path: "leaderboard" | "results", success: string) => {
    setBusy(true);
    setErrors([]);
    setNotice(null);
    try {
      setLb(await send<Leaderboard>("POST", `/challenges/${id}/${path}`));
      setNotice(success || null); // publishing shows the "Results are published" banner instead
    } catch (err) {
      setErrors(err instanceof ApiError ? [err.message] : errorLines(err));
      load(viewRound); // reflect the latest state, e.g. a stale or provisional ranking
    } finally {
      setBusy(false);
    }
  };

  const shortlist = async () => {
    setBusy(true);
    setErrors([]);
    setNotice(null);
    try {
      const res = await send<{ shortlistedCount: number; fromRound: number; leaderboard: Leaderboard }>("POST", `/challenges/${id}/shortlist`, {
        count: Number(count),
      });
      setViewRound(null);
      setLb(res.leaderboard);
      setCount("");
      setNotice(
        `${res.shortlistedCount} proposal${res.shortlistedCount === 1 ? "" : "s"} shortlisted into round ${res.fromRound + 1}. ` +
          "Judges can now score them; teams can see whether they went through.",
      );
    } catch (err) {
      setErrors(err instanceof ApiError ? [err.message] : errorLines(err));
    } finally {
      setBusy(false);
    }
  };

  if (!lb) return errors.length ? <ErrorBox lines={errors} /> : <p className="text-gray-500">Loading…</p>;

  const published = lb.status === "PUBLISHED" || lb.status === "ARCHIVED";
  const isCurrent = lb.round === lb.currentRound;
  const pending = lb.pendingEvaluations ?? 0;
  const advanced = lb.entries.filter((e) => e.advanced).length;
  const countValid = Number.isInteger(Number(count)) && Number(count) >= 1 && Number(count) < lb.entries.length;

  return (
    <div className="space-y-4">
      <Link to={`/challenges/${lb.challenge.id}`} className="text-sm text-blue-700 hover:underline">
        ← {lb.challenge.title}
      </Link>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <h1 className="text-2xl font-semibold">
            Leaderboard – {lb.challenge.title}
            {lb.currentRound > 1 && <span className="text-gray-500"> · Round {lb.round}</span>}
          </h1>
          <span className={`rounded px-2 py-0.5 text-xs font-medium ${BADGE[lb.status]}`}>{lb.status.replace("_", " ")}</span>
          {lb.status === "RANKED" && lb.provisional && (
            <span className="rounded bg-amber-100 px-2 py-0.5 text-xs font-medium text-amber-800">PROVISIONAL</span>
          )}
        </div>
        <StatusBadge status={lb.challenge.status} />
      </div>

      {lb.rounds && lb.rounds.length > 1 && (
        <div role="tablist" aria-label="Evaluation rounds" className="flex flex-wrap gap-2">
          {lb.rounds.map((r) => (
            <button
              key={r.round}
              role="tab"
              aria-selected={r.round === lb.round}
              onClick={() => {
                setNotice(null);
                setErrors([]);
                setViewRound(r.round === lb.currentRound ? null : r.round);
              }}
              className={`rounded border px-3 py-1 text-sm ${r.round === lb.round ? "border-blue-600 bg-blue-50 text-blue-800" : "bg-white hover:bg-gray-50"}`}
            >
              Round {r.round}
              {r.round === lb.currentRound ? " (current)" : ""}
            </button>
          ))}
        </div>
      )}

      {isCurrent && !published && (
        <div className="flex flex-wrap items-center gap-2">
          <button disabled={busy || !lb.canGenerate} onClick={() => run("leaderboard", "Leaderboard generated.")} className={button.secondary}>
            {lb.status === "NOT_GENERATED" ? "Generate Leaderboard" : "Generate / Refresh Leaderboard"}
          </button>
          <ConfirmButton
            label="Publish Results"
            confirmLabel={`Yes, publish round ${lb.round} as the final results`}
            disabled={busy || !lb.canPublish}
            onConfirm={() => run("results", "")}
            className={button.primary}
          />
        </div>
      )}

      {/* CR-001 FR-061: shortlist the top N into the next round */}
      {isCurrent && lb.canShortlist && (
        <div className="flex flex-wrap items-end gap-2 rounded-lg border bg-white p-3">
          <label className="text-sm">
            Shortlist the top
            <input
              id="shortlist-count"
              type="number"
              min={1}
              max={lb.entries.length - 1}
              value={count}
              onChange={(e) => setCount(e.target.value)}
              className="mx-2 w-20 rounded border px-2 py-1"
            />
            of {lb.entries.length} into round {lb.round + 1}
          </label>
          <ConfirmButton
            label="Shortlist"
            confirmLabel={`Yes, start round ${lb.round + 1} with the top ${count}`}
            disabled={busy || !countValid}
            onConfirm={shortlist}
            className={button.secondary}
          />
          <p className="w-full text-xs text-gray-500">
            Proposals tied with the last place you choose go through too. Teams are told straight away whether they were shortlisted;
            scores stay hidden until final results.
          </p>
        </div>
      )}

      {isCurrent && !lb.canGenerate && !published && (
        <p className="text-sm text-gray-600">
          The leaderboard can be generated once the challenge is under evaluation (use “Start evaluation” on the challenge page).
        </p>
      )}
      {lb.status === "RANKED" && pending > 0 ? (
        // MSG-10
        <p className="rounded border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900">
          Provisional: {pending} of {lb.requiredEvaluations} required evaluation{lb.requiredEvaluations === 1 ? "" : "s"}{" "}
          {pending === 1 ? "is" : "are"} pending. Publishing and shortlisting are disabled until all required evaluations are complete.
        </p>
      ) : (
        lb.status === "RANKED" &&
        (lb.stale || lb.provisional) && (
          <p className="rounded border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900">
            Evaluations have changed since this leaderboard was generated. Generate it again before publishing or shortlisting.
          </p>
        )
      )}
      {lb.status === "SHORTLISTED" && (
        <p className="rounded border border-purple-300 bg-purple-50 p-3 text-sm text-purple-900">
          {advanced} of {lb.entries.length} proposals were shortlisted from this round into round {lb.round + 1}.
        </p>
      )}
      {published && (
        <p className="rounded border border-green-300 bg-green-50 p-3 text-sm text-green-900">
          Results are published{lb.currentRound > 1 ? ` from round ${lb.round}` : ""}. Participants can see this leaderboard and their
          evaluator feedback.
          {lb.status === "ARCHIVED" && " The challenge is completed and kept as a historical record."}
        </p>
      )}
      {isCurrent && lb.round > 1 && lb.status === "NOT_GENERATED" && (
        <p className="text-sm text-gray-600">
          Round {lb.round} is under way. Generate this round’s leaderboard once judges have scored the shortlisted proposals.
        </p>
      )}

      <ErrorBox lines={errors} />
      {notice && <p role="status" className="rounded bg-green-50 p-2 text-sm text-green-800">{notice}</p>}

      {lb.entries.length > 0 ? (
        <LeaderboardTable lb={lb} staff />
      ) : (
        lb.status === "NOT_GENERATED" && lb.round === 1 && <p className="text-sm text-gray-500">No leaderboard has been generated yet.</p>
      )}
    </div>
  );
}
