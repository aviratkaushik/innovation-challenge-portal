// FR-012 Configure Evaluation Rubric: criteria, weights and maximum scores.
import { useState } from "react";
import { errorLines, send, type ChallengeDetails } from "../../api";
import { button, ErrorBox, inputClass, Section } from "../ui";

interface Row {
  label: string;
  weight: string;
  maxScore: string;
}

const EDITABLE = ["DRAFT", "PUBLISHED", "REGISTRATION_CLOSED"];

export function RubricEditor({ challenge, onChange }: { challenge: ChallengeDetails; onChange: (c: ChallengeDetails) => void }) {
  const initial = (): Row[] =>
    challenge.rubric?.criteria.map((c) => ({ label: c.label, weight: String(c.weight), maxScore: String(c.maxScore) })) ?? [
      { label: "", weight: "", maxScore: "10" },
    ];
  const [title, setTitle] = useState(challenge.rubric?.title ?? "Evaluation rubric");
  const [rows, setRows] = useState<Row[]>(initial);
  const [editing, setEditing] = useState(false);
  const [errors, setErrors] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const canEdit = EDITABLE.includes(challenge.status);
  const totalWeight = rows.reduce((s, r) => s + (Number(r.weight) || 0), 0);

  const update = (i: number, key: keyof Row, value: string) => setRows(rows.map((r, j) => (j === i ? { ...r, [key]: value } : r)));

  const save = async () => {
    setBusy(true);
    setErrors([]);
    try {
      const criteria = rows.map((r) => ({ label: r.label, weight: Number(r.weight), maxScore: Number(r.maxScore) }));
      onChange(await send<ChallengeDetails>("PUT", `/challenges/${challenge.id}/rubric`, { title, criteria }));
      setEditing(false);
    } catch (err) {
      setErrors(errorLines(err));
    } finally {
      setBusy(false);
    }
  };

  const criteria = challenge.rubric?.criteria ?? [];

  if (!editing) {
    return (
      <Section
        title={`Rubric${challenge.rubric ? `: ${challenge.rubric.title}` : ""}`}
        aside={
          canEdit && (
            <button onClick={() => { setRows(initial()); setEditing(true); }} className={button.secondary}>
              {criteria.length ? "Edit rubric" : "Add rubric"}
            </button>
          )
        }
      >
        {criteria.length === 0 ? (
          <p className="text-sm text-gray-500">No criteria yet. A rubric is required before publishing.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="text-left text-gray-500">
                <tr>
                  <th className="py-1 pr-4 font-normal">Criterion</th>
                  <th className="py-1 pr-4 font-normal">Weight</th>
                  <th className="py-1 font-normal">Max score</th>
                </tr>
              </thead>
              <tbody>
                {criteria.map((c) => (
                  <tr key={c.id} className="border-t">
                    <td className="py-1.5 pr-4">{c.label}</td>
                    <td className="py-1.5 pr-4">{c.weight}</td>
                    <td className="py-1.5">{c.maxScore}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        {!canEdit && <p className="text-xs text-gray-500">The rubric is locked once evaluation starts.</p>}
      </Section>
    );
  }

  return (
    <Section title="Edit rubric">
      <ErrorBox lines={errors} />
      <label className="block text-sm">
        Rubric title
        <input value={title} onChange={(e) => setTitle(e.target.value)} className={inputClass} />
      </label>
      <div className="space-y-2">
        <div className="hidden grid-cols-[1fr_6rem_6rem_2.5rem] gap-2 text-xs text-gray-500 sm:grid">
          <span>Criterion</span>
          <span>Weight</span>
          <span>Max score</span>
        </div>
        {rows.map((r, i) => (
          <div key={i} className="grid grid-cols-[1fr_5rem_5rem_2.5rem] gap-2 sm:grid-cols-[1fr_6rem_6rem_2.5rem]">
            <input aria-label="Criterion name" placeholder="e.g. Innovation" value={r.label} onChange={(e) => update(i, "label", e.target.value)} className="rounded border px-2 py-1.5" />
            <input aria-label="Weight" type="number" min={0} step="any" value={r.weight} onChange={(e) => update(i, "weight", e.target.value)} className="rounded border px-2 py-1.5" />
            <input aria-label="Maximum score" type="number" min={1} max={100} value={r.maxScore} onChange={(e) => update(i, "maxScore", e.target.value)} className="rounded border px-2 py-1.5" />
            <button
              type="button"
              aria-label="Remove criterion"
              onClick={() => setRows(rows.filter((_, j) => j !== i))}
              className="rounded border text-gray-500 hover:bg-gray-50"
            >
              ×
            </button>
          </div>
        ))}
      </div>
      <p className="text-xs text-gray-500">
        Weights are relative (total now {totalWeight}); each evaluation is scaled to 0–100 using them.
      </p>
      <div className="flex flex-wrap gap-2">
        <button type="button" onClick={() => setRows([...rows, { label: "", weight: "", maxScore: "10" }])} className={button.secondary}>
          Add criterion
        </button>
        <button type="button" disabled={busy} onClick={save} className={button.primary}>
          {busy ? "Saving…" : "Save rubric"}
        </button>
        <button type="button" onClick={() => { setErrors([]); setEditing(false); }} className={button.secondary}>
          Cancel
        </button>
      </div>
    </Section>
  );
}
