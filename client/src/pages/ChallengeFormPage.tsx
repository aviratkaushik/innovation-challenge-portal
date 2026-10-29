// UC-003 Create Challenge / FR-009 Edit Challenge (administrator).
import { useEffect, useState, type FormEvent, type ReactNode } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { api, errorLines, send, type ChallengeDetails } from "../api";
import { button, ErrorBox, fromLocalInput, inputClass, toLocalInput } from "../components/ui";

interface FormState {
  title: string;
  description: string;
  category: string;
  eligibilityCriteria: string;
  submissionRequirements: string;
  instructions: string;
  startDate: string;
  endDate: string;
  registrationDeadline: string;
  submissionDeadline: string;
  minTeamSize: string;
  maxTeamSize: string;
}

const EMPTY: FormState = {
  title: "",
  description: "",
  category: "",
  eligibilityCriteria: "",
  submissionRequirements: "",
  instructions: "",
  startDate: "",
  endDate: "",
  registrationDeadline: "",
  submissionDeadline: "",
  minTeamSize: "",
  maxTeamSize: "",
};

function fromChallenge(c: ChallengeDetails): FormState {
  return {
    title: c.title,
    description: c.description ?? "",
    category: c.category ?? "",
    eligibilityCriteria: c.eligibilityCriteria ?? "",
    submissionRequirements: c.submissionRequirements ?? "",
    instructions: c.instructions ?? "",
    startDate: toLocalInput(c.startDate),
    endDate: toLocalInput(c.endDate),
    registrationDeadline: toLocalInput(c.registrationDeadline),
    submissionDeadline: toLocalInput(c.submissionDeadline),
    minTeamSize: c.minTeamSize?.toString() ?? "",
    maxTeamSize: c.maxTeamSize?.toString() ?? "",
  };
}

// When editing, send only the fields the admin changed: the date inputs drop seconds,
// so re-sending untouched dates would look like moving a deadline earlier.
function changedFields(f: FormState, before: FormState) {
  const all = toPayload(f);
  return Object.fromEntries(
    (Object.keys(f) as (keyof FormState)[]).filter((k) => f[k] !== before[k]).map((k) => [k, all[k]]),
  );
}

function toPayload(f: FormState) {
  const int = (s: string) => (s.trim() === "" ? null : Number(s));
  return {
    title: f.title,
    description: f.description,
    category: f.category,
    eligibilityCriteria: f.eligibilityCriteria,
    submissionRequirements: f.submissionRequirements,
    instructions: f.instructions,
    startDate: fromLocalInput(f.startDate),
    endDate: fromLocalInput(f.endDate),
    registrationDeadline: fromLocalInput(f.registrationDeadline),
    submissionDeadline: fromLocalInput(f.submissionDeadline),
    minTeamSize: int(f.minTeamSize),
    maxTeamSize: int(f.maxTeamSize),
  };
}

export function ChallengeFormPage() {
  const { id } = useParams();
  const isEdit = id !== undefined;
  const navigate = useNavigate();
  const [form, setForm] = useState<FormState>(EMPTY);
  const [original, setOriginal] = useState<ChallengeDetails | null>(null);
  const [errors, setErrors] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!isEdit) return;
    api<ChallengeDetails>(`/challenges/${id}`)
      .then((c) => {
        setOriginal(c);
        setForm(fromChallenge(c));
      })
      .catch((e) => setErrors(errorLines(e)));
  }, [id, isEdit]);

  const status = original?.status ?? "DRAFT";
  const isDraft = status === "DRAFT";
  const datesLocked = status === "UNDER_EVALUATION";
  const locked = ["RESULTS_PUBLISHED", "COMPLETED", "CANCELLED"].includes(status);

  const set = (key: keyof FormState) => (e: { target: { value: string } }) => setForm({ ...form, [key]: e.target.value });

  const onSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setErrors([]);
    try {
      const saved = original
        ? await send<ChallengeDetails>("PATCH", `/challenges/${id}`, changedFields(form, fromChallenge(original)))
        : await send<ChallengeDetails>("POST", "/challenges", toPayload(form));
      navigate(`/challenges/${saved.id}`);
    } catch (err) {
      setErrors(errorLines(err));
    } finally {
      setBusy(false);
    }
  };

  if (isEdit && !original) return errors.length ? <ErrorBox lines={errors} /> : <p className="text-gray-500">Loading…</p>;

  return (
    <form onSubmit={onSubmit} className="space-y-5">
      <div>
        <h1 className="text-2xl font-semibold">{isEdit ? `Edit: ${original?.title}` : "New challenge"}</h1>
        <p className="mt-1 text-sm text-gray-600">
          {isDraft
            ? "Only the title is needed to save a draft. Everything else must be filled in before publishing."
            : locked
              ? "This challenge can no longer be edited."
              : "This challenge is live: deadlines can only be extended, and team size is fixed."}
        </p>
      </div>
      <ErrorBox lines={errors} />

      <fieldset disabled={locked} className="space-y-5">
        <Group title="Basics">
          <Field label="Title *">
            <input required value={form.title} onChange={set("title")} className={inputClass} />
          </Field>
          <Field label="Category / theme">
            <input value={form.category} onChange={set("category")} placeholder="e.g. Sustainability" className={inputClass} />
          </Field>
          <Field label="Description" wide>
            <textarea rows={4} value={form.description} onChange={set("description")} className={inputClass} />
          </Field>
        </Group>

        <Group title="Dates">
          <Field label="Challenge start">
            <input type="datetime-local" disabled={datesLocked} value={form.startDate} onChange={set("startDate")} className={inputClass} />
          </Field>
          <Field label="Challenge end">
            <input type="datetime-local" disabled={datesLocked} value={form.endDate} onChange={set("endDate")} className={inputClass} />
          </Field>
          <Field label="Registration deadline">
            <input
              type="datetime-local"
              disabled={datesLocked}
              value={form.registrationDeadline}
              onChange={set("registrationDeadline")}
              className={inputClass}
            />
          </Field>
          <Field label="Submission deadline">
            <input
              type="datetime-local"
              disabled={datesLocked}
              value={form.submissionDeadline}
              onChange={set("submissionDeadline")}
              className={inputClass}
            />
          </Field>
        </Group>

        <Group title="Teams">
          <Field label="Minimum team size">
            <input type="number" min={1} max={20} disabled={!isDraft} value={form.minTeamSize} onChange={set("minTeamSize")} className={inputClass} />
          </Field>
          <Field label="Maximum team size">
            <input type="number" min={1} max={20} disabled={!isDraft} value={form.maxTeamSize} onChange={set("maxTeamSize")} className={inputClass} />
          </Field>
        </Group>

        <Group title="Rules and instructions">
          <Field label="Eligibility criteria" wide>
            <textarea rows={2} value={form.eligibilityCriteria} onChange={set("eligibilityCriteria")} className={inputClass} />
          </Field>
          <Field label="Submission requirements" wide>
            <textarea rows={2} value={form.submissionRequirements} onChange={set("submissionRequirements")} className={inputClass} />
          </Field>
          <Field label="Instructions" wide>
            <textarea rows={3} value={form.instructions} onChange={set("instructions")} className={inputClass} />
          </Field>
        </Group>
      </fieldset>

      <div className="flex flex-wrap gap-2">
        {!locked && (
          <button disabled={busy} className={button.primary}>
            {busy ? "Saving…" : isDraft ? "Save draft" : "Save changes"}
          </button>
        )}
        <Link to={isEdit ? `/challenges/${id}` : "/challenges"} className={button.secondary}>
          Cancel
        </Link>
      </div>
    </form>
  );
}

function Group({ title, children }: { title: string; children: ReactNode }) {
  return (
    <fieldset className="grid gap-4 rounded-lg border bg-white p-4 sm:grid-cols-2">
      <legend className="px-1 text-sm font-semibold">{title}</legend>
      {children}
    </fieldset>
  );
}

function Field({ label, children, wide }: { label: string; children: ReactNode; wide?: boolean }) {
  return <label className={`block text-sm ${wide ? "sm:col-span-2" : ""}`}>{label}{children}</label>;
}
