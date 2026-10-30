// UI-06 Evaluation Form (UC-008, FR-040 to FR-043). Saving follows CS-02 on the server.
import { useEffect, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { api, ApiError, errorLines, send, type EvaluationForm } from "../api";
import { button, ErrorBox, formatDateTime, inputClass } from "../components/ui";
import { ReadOnly } from "./SubmissionWorkspacePage";

export function EvaluationFormPage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const [form, setForm] = useState<EvaluationForm | null>(null);
  const [scores, setScores] = useState<Record<number, string>>({});
  const [comments, setComments] = useState("");
  const [errors, setErrors] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [attempted, setAttempted] = useState(false); // flag blank scores only after a save attempt

  useEffect(() => {
    api<EvaluationForm>(`/submissions/${id}/evaluation`)
      .then((f) => {
        setForm(f);
        const saved = f.myEvaluation?.scores ?? {};
        setScores(Object.fromEntries((f.rubric?.criteria ?? []).map((c) => [c.id, saved[c.id]?.toString() ?? ""])));
        setComments(f.myEvaluation?.comments ?? "");
      })
      .catch((e) => setErrors(errorLines(e)));
  }, [id]);

  if (!form) return errors.length ? <ErrorBox lines={errors} /> : <p className="text-gray-500">Loading…</p>;

  const criteria = form.rubric?.criteria ?? [];
  // Client-side hints mirror Criterion.isScoreInRange(); the server re-checks everything (CS-02).
  const problem = (c: (typeof criteria)[number]) => {
    const raw = scores[c.id] ?? "";
    if (raw.trim() === "") return "Required";
    const n = Number(raw);
    return Number.isInteger(n) && n >= 0 && n <= c.maxScore ? null : `Enter 0 – ${c.maxScore}`;
  };
  const problems = criteria.map(problem).filter(Boolean).length;
  const totalWeight = criteria.reduce((s, c) => s + c.weight, 0);
  const preview =
    problems === 0 && totalWeight > 0
      ? (100 * criteria.reduce((s, c) => s + (c.weight * Number(scores[c.id])) / c.maxScore, 0)) / totalWeight
      : null;

  const save = async () => {
    setBusy(true);
    setAttempted(true);
    setErrors([]);
    try {
      const body = {
        scores: Object.fromEntries(criteria.filter((c) => scores[c.id]?.trim()).map((c) => [c.id, Number(scores[c.id])])),
        comments,
      };
      const res = await send<{ message: string }>("POST", `/submissions/${id}/evaluations`, body);
      navigate("/evaluator/submissions", { state: { notice: res.message } }); // MSG-09 on UI-05
    } catch (err) {
      // SCORE_OUT_OF_RANGE lists one MSG-08 line per criterion; other errors carry a single message.
      setErrors(
        err instanceof ApiError
          ? err.code === "SCORE_OUT_OF_RANGE" && Array.isArray(err.details)
            ? err.details.map(String)
            : [err.message]
          : errorLines(err),
      );
      window.scrollTo({ top: 0 });
    } finally {
      setBusy(false);
    }
  };

  const s = form.submission;
  return (
    <div className="space-y-4">
      <Link to="/evaluator/submissions" className="text-sm text-blue-700 hover:underline">
        ← Assigned submissions
      </Link>
      <div>
        <h1 className="text-2xl font-semibold">{s.projectTitle}</h1>
        <p className="mt-1 text-sm text-gray-600">
          {s.teamName} · {form.challenge.title} · submitted {formatDateTime(s.submittedAt)} · {s.status.replace("_", " ").toLowerCase()}
        </p>
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <section className="space-y-2">
          <h2 className="font-semibold">Proposal</h2>
          <ReadOnly fields={s} />
        </section>

        <section className="space-y-3">
          <h2 className="font-semibold">
            Evaluation{form.round > 1 ? ` – Round ${form.round}` : ""}
            {form.rubric ? ` – Rubric: ${form.rubric.title}` : ""}
          </h2>
          <ErrorBox lines={errors} />
          {form.closedReason && <p className="rounded border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900">{form.closedReason}</p>}
          {!form.rubric ? (
            <p className="text-sm text-red-700">The evaluation rubric is not available. The administrator has been notified.</p>
          ) : (
            <div className="space-y-3 rounded-lg border bg-white p-4">
              {problems > 0 && form.canEvaluate && Object.values(scores).some((v) => v !== "") && (
                <p className="text-sm text-amber-800">
                  {problems} score{problems > 1 ? "s need" : " needs"} attention.
                </p>
              )}
              <table className="w-full text-sm">
                <thead className="text-left text-gray-500">
                  <tr>
                    <th className="py-1 font-normal">Criterion</th>
                    <th className="py-1 font-normal">Weight</th>
                    <th className="py-1 font-normal">Max</th>
                    <th className="py-1 font-normal">Score</th>
                  </tr>
                </thead>
                <tbody>
                  {criteria.map((c) => {
                    const p = scores[c.id] !== "" || attempted ? problem(c) : null;
                    return (
                      <tr key={c.id} className="border-t align-top">
                        <td className="py-2 pr-2">{c.label}</td>
                        <td className="py-2 pr-2">{c.weight}</td>
                        <td className="py-2 pr-2">{c.maxScore}</td>
                        <td className="py-2">
                          <input
                            type="number"
                            min={0}
                            max={c.maxScore}
                            step={1}
                            aria-label={`Score for ${c.label}`}
                            disabled={!form.canEvaluate}
                            value={scores[c.id] ?? ""}
                            onChange={(e) => setScores({ ...scores, [c.id]: e.target.value })}
                            className={`w-20 rounded border px-2 py-1 disabled:bg-gray-100 ${p ? "border-red-400" : ""}`}
                          />
                          {p && <div className="text-xs text-red-600">{p}</div>}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
              <p className="text-sm">
                Weighted total (preview):{" "}
                {preview === null ? <span className="text-gray-500">shown after all criteria have valid scores</span> : <strong>{preview.toFixed(2)} / 100</strong>}
              </p>
              <label className="block text-sm">
                Comments / feedback (optional, shown to the team without your name after results)
                <textarea rows={4} disabled={!form.canEvaluate} value={comments} onChange={(e) => setComments(e.target.value)} className={inputClass} />
              </label>
              {form.canEvaluate && (
                <div className="flex flex-wrap gap-2">
                  <button disabled={busy} onClick={save} className={button.primary}>
                    {busy ? "Saving…" : form.myEvaluation ? "Update Evaluation" : "Save Evaluation"}
                  </button>
                  <Link to="/evaluator/submissions" className={button.secondary}>Back to List</Link>
                </div>
              )}
              <p className="text-xs text-gray-500">
                Scores are whole numbers from 0 to the criterion maximum. A saved evaluation can be updated until results are published.
                {form.myEvaluation && ` Last saved ${formatDateTime(form.myEvaluation.recordedAt)}.`}
              </p>
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
