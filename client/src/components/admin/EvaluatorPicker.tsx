// FR-011 Assign Evaluators to a challenge.
import { useEffect, useState } from "react";
import { api, errorLines, send, type ChallengeDetails, type User } from "../../api";
import { button, ErrorBox, Section } from "../ui";

const EDITABLE = ["DRAFT", "PUBLISHED", "REGISTRATION_CLOSED", "UNDER_EVALUATION"];

export function EvaluatorPicker({ challenge, onChange }: { challenge: ChallengeDetails; onChange: (c: ChallengeDetails) => void }) {
  const assigned = challenge.assignments?.map((a) => a.evaluator) ?? [];
  const [evaluators, setEvaluators] = useState<User[] | null>(null);
  const [selected, setSelected] = useState<Set<number>>(new Set());
  const [editing, setEditing] = useState(false);
  const [errors, setErrors] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const canEdit = EDITABLE.includes(challenge.status);

  useEffect(() => {
    if (editing && !evaluators) {
      api<User[]>("/users?role=EVALUATOR").then(setEvaluators).catch((e) => setErrors(errorLines(e)));
    }
  }, [editing, evaluators]);

  const startEditing = () => {
    setSelected(new Set(assigned.map((e) => e.id)));
    setErrors([]);
    setEditing(true);
  };

  const toggle = (id: number) => {
    const next = new Set(selected);
    if (next.has(id)) next.delete(id);
    else next.add(id);
    setSelected(next);
  };

  const save = async () => {
    setBusy(true);
    setErrors([]);
    try {
      onChange(await send<ChallengeDetails>("PUT", `/challenges/${challenge.id}/evaluators`, { evaluatorIds: [...selected] }));
      setEditing(false);
    } catch (err) {
      setErrors(errorLines(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Section
      title={`Evaluators (${assigned.length})`}
      aside={canEdit && !editing && <button onClick={startEditing} className={button.secondary}>Assign evaluators</button>}
    >
      <ErrorBox lines={errors} />
      {!editing ? (
        assigned.length === 0 ? (
          <p className="text-sm text-gray-500">No evaluators assigned. At least one is needed before evaluation starts.</p>
        ) : (
          <ul className="space-y-1 text-sm">
            {assigned.map((e) => (
              <li key={e.id}>
                {e.name} <span className="text-gray-500">· {e.email}</span>
              </li>
            ))}
          </ul>
        )
      ) : (
        <>
          {!evaluators ? (
            <p className="text-sm text-gray-500">Loading evaluators…</p>
          ) : evaluators.length === 0 ? (
            <p className="text-sm text-gray-500">There are no evaluator accounts yet.</p>
          ) : (
            <ul className="space-y-1">
              {evaluators.map((e) => (
                <li key={e.id}>
                  <label className="flex items-center gap-2 text-sm">
                    <input type="checkbox" checked={selected.has(e.id)} onChange={() => toggle(e.id)} />
                    {e.name} <span className="text-gray-500">· {e.email}</span>
                  </label>
                </li>
              ))}
            </ul>
          )}
          <div className="flex flex-wrap gap-2">
            <button disabled={busy || !evaluators} onClick={save} className={button.primary}>
              {busy ? "Saving…" : "Save"}
            </button>
            <button onClick={() => setEditing(false)} className={button.secondary}>
              Cancel
            </button>
          </div>
        </>
      )}
    </Section>
  );
}
