// UC-004 Publish Challenge and the other lifecycle moves (FR-010, FR-013, FR-015).
// Confirmation is shown inside the page: some embedded browsers block window.confirm/prompt.
import { useState } from "react";
import { errorLines, send, type ChallengeAction, type ChallengeDetails } from "../../api";
import { button, ErrorBox, inputClass, Section, StatusBadge } from "../ui";

const ACTIONS: Record<ChallengeAction, { path: string; label: string; style: string; confirm: string }> = {
  publish: {
    path: "publish",
    label: "Publish",
    style: button.primary,
    confirm: "Publish this challenge? Participants will be able to see it and register.",
  },
  closeRegistration: {
    path: "close-registration",
    label: "Close registration",
    style: button.secondary,
    confirm: "Close registration now? No new participants will be able to register.",
  },
  startEvaluation: {
    path: "start-evaluation",
    label: "Start evaluation",
    style: button.secondary,
    confirm: "Start evaluation? The rubric and dates will be locked.",
  },
  complete: {
    path: "complete",
    label: "Mark completed",
    style: button.secondary,
    confirm: "Mark this challenge as completed? It moves to the historical record.",
  },
  cancel: {
    path: "cancel",
    label: "Cancel challenge",
    style: button.danger,
    confirm: "Cancel this challenge? This cannot be undone.",
  },
};

export function ChallengeActions({ challenge, onChange }: { challenge: ChallengeDetails; onChange: (c: ChallengeDetails) => void }) {
  const [errors, setErrors] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [pending, setPending] = useState<ChallengeAction | null>(null);
  const [reason, setReason] = useState("");

  const ask = (action: ChallengeAction) => {
    setErrors([]);
    setReason("");
    setPending(action);
  };

  const run = async (action: ChallengeAction) => {
    setBusy(true);
    setErrors([]);
    try {
      const body = action === "cancel" ? { reason } : undefined;
      onChange(await send<ChallengeDetails>("POST", `/challenges/${challenge.id}/${ACTIONS[action].path}`, body));
      setPending(null);
    } catch (err) {
      setErrors(errorLines(err));
      setPending(null);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Section title="Status" aside={<StatusBadge status={challenge.status} />}>
      {challenge.status === "CANCELLED" && challenge.cancellationReason && (
        <p className="text-sm text-gray-600">Reason: {challenge.cancellationReason}</p>
      )}
      <ErrorBox lines={errors} />
      {pending ? (
        <div role="alertdialog" aria-label="Confirm action" className="space-y-3 rounded border border-amber-300 bg-amber-50 p-3">
          <p className="text-sm">{ACTIONS[pending].confirm}</p>
          {pending === "cancel" && (
            <label className="block text-sm">
              Reason (shown to participants)
              <input autoFocus value={reason} onChange={(e) => setReason(e.target.value)} className={inputClass} />
            </label>
          )}
          <div className="flex flex-wrap gap-2">
            <button disabled={busy} onClick={() => run(pending)} className={ACTIONS[pending].style}>
              {busy ? "Working…" : `Yes, ${ACTIONS[pending].label.toLowerCase()}`}
            </button>
            <button disabled={busy} onClick={() => setPending(null)} className={button.secondary}>
              Go back
            </button>
          </div>
        </div>
      ) : challenge.availableActions.length === 0 ? (
        <p className="text-sm text-gray-500">No further actions available.</p>
      ) : (
        <div className="flex flex-wrap gap-2">
          {challenge.availableActions.map((a) => (
            <button key={a} disabled={busy} onClick={() => ask(a)} className={ACTIONS[a].style}>
              {ACTIONS[a].label}
            </button>
          ))}
        </div>
      )}
    </Section>
  );
}
