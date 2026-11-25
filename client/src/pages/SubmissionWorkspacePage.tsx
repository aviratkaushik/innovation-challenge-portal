// UI-03 Submission Workspace and UI-04 Submission Confirmation (UC-007, FR-031 to FR-038).
import { useEffect, useState, type ReactNode } from "react";
import { Link, useParams } from "react-router-dom";
import { api, ApiError, errorLines, send, type SubmissionFields, type Workspace } from "../api";
import { button, ConfirmButton, ErrorBox, formatDateTime, inputClass } from "../components/ui";

type Form = Record<keyof SubmissionFields, string>;

const FIELDS: { key: keyof SubmissionFields; label: string; required: boolean; kind: "text" | "area" | "link"; rows?: number }[] = [
  { key: "projectTitle", label: "Project title", required: true, kind: "text" },
  { key: "problemStatement", label: "Problem statement", required: true, kind: "area", rows: 3 },
  { key: "proposedSolution", label: "Proposed solution and technical approach", required: true, kind: "area", rows: 6 },
  { key: "proposalLink", label: "Proposal link", required: true, kind: "link" },
  { key: "presentationLink", label: "Presentation link", required: false, kind: "link" },
  { key: "sourceCodeLink", label: "Source code link", required: false, kind: "link" },
];

const EMPTY: Form = { projectTitle: "", problemStatement: "", proposedSolution: "", proposalLink: "", presentationLink: "", sourceCodeLink: "" };

const toForm = (ws: Workspace): Form =>
  ws.submission ? (Object.fromEntries(FIELDS.map((f) => [f.key, ws.submission![f.key] ?? ""])) as Form) : EMPTY;

// Messages from the server are already worded for the user (MSG-01 to MSG-05).
const messages = (err: unknown) => (err instanceof ApiError ? [err.message] : errorLines(err));

const linkFields = (err: unknown) =>
  err instanceof ApiError && err.code === "INVALID_LINKS" && Array.isArray(err.details) ? err.details.map(String) : [];

export function SubmissionWorkspacePage() {
  const { id } = useParams();
  const [ws, setWs] = useState<Workspace | null>(null);
  const [form, setForm] = useState<Form>(EMPTY);
  const [saved, setSaved] = useState<Form>(EMPTY);
  const [errors, setErrors] = useState<string[]>([]);
  // Links rejected by an INVALID_LINKS error (MSG-02), with the value that was rejected.
  const [badLinks, setBadLinks] = useState<Partial<Record<keyof SubmissionFields, string>>>({});
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const load = (next: Workspace) => {
    setWs(next);
    setForm(toForm(next));
    setSaved(toForm(next));
  };

  useEffect(() => {
    api<Workspace>(`/challenges/${id}/submission`).then(load).catch((e) => setErrors(messages(e)));
  }, [id]);

  const dirty = FIELDS.some((f) => form[f.key] !== saved[f.key]);

  // Creates the team's draft on first save (FR-031), then saves the fields (FR-033).
  const saveDraft = async (): Promise<Workspace> => {
    let current = ws!;
    if (!current.submission) current = await send<Workspace>("POST", `/challenges/${id}/submission`);
    const next = await send<Workspace>("PUT", `/submissions/${current.submission!.id}`, form);
    load(next);
    return next;
  };

  const onSave = async () => {
    setBusy(true);
    setErrors([]);
    setNotice(null);
    try {
      await saveDraft();
      setNotice("Draft saved.");
    } catch (err) {
      setErrors(messages(err));
      setBadLinks(Object.fromEntries(linkFields(err).map((k) => [k, form[k as keyof Form]])));
    } finally {
      setBusy(false);
    }
  };

  const onSubmit = async () => {
    setBusy(true);
    setErrors([]);
    setNotice(null);
    try {
      const current = dirty || !ws!.submission ? await saveDraft() : ws!;
      await send("POST", `/submissions/${current.submission!.id}/submit`);
      load(await api<Workspace>(`/challenges/${id}/submission`));
      window.scrollTo({ top: 0 });
    } catch (err) {
      setErrors(messages(err));
      setBadLinks(Object.fromEntries(linkFields(err).map((k) => [k, form[k as keyof Form]])));
    } finally {
      setBusy(false);
    }
  };

  if (!ws) return errors.length ? <ErrorBox lines={errors} /> : <p className="text-gray-500">Loading…</p>;

  const { challenge, team, submission } = ws;
  const submitted = submission && submission.status !== "DRAFT";
  const missing = new Set(ws.missingFields);

  return (
    <div className="space-y-4">
      <Link to={`/challenges/${challenge.id}`} className="text-sm text-blue-700 hover:underline">
        ← {challenge.title}
      </Link>
      <h1 className="text-2xl font-semibold">Submission Workspace</h1>

      {/* Challenge / team summary, as in the UI-03 wireframe */}
      <dl className="grid gap-x-6 gap-y-1 rounded-lg border bg-white p-4 text-sm sm:grid-cols-[max-content_1fr_max-content_1fr]">
        <Info label="Challenge">{challenge.title}</Info>
        <Info label="Submission deadline">{formatDateTime(challenge.submissionDeadline)}</Info>
        <Info label="Team">{team?.name ?? "No team yet"}</Info>
        <Info label="Members">
          {team ? `${team.size.memberCount} (allowed ${challenge.minTeamSize}–${challenge.maxTeamSize})` : "—"}
        </Info>
        <Info label="Eligibility">
          {!ws.eligibility.registered ? (
            <span className="text-red-700">Not registered</span>
          ) : !team ? (
            <span className="text-amber-800">No team</span>
          ) : ws.eligibility.teamSizeValid ? (
            <span className="text-green-700">Registered, eligible</span>
          ) : (
            <span className="text-amber-800">Team needs {team.size.needed} more member(s)</span>
          )}
        </Info>
        <Info label="Status">
          {submission ? submission.status.replace("_", " ") : "Not started"}
          {submission?.status === "DRAFT" && <span className="text-gray-500"> · last saved {formatDateTime(submission.updatedAt)}</span>}
        </Info>
      </dl>

      {/* UI-04 Submission Confirmation */}
      {submitted && (
        <div role="status" className="rounded-lg border border-green-300 bg-green-50 p-4">
          <p className="font-medium text-green-900">
            Proposal submitted on {new Date(submission.submittedAt!).toLocaleDateString()} at{" "}
            {new Date(submission.submittedAt!).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}. Status: Submitted.
          </p>
          <p className="mt-1 text-sm text-green-800">
            Editing is now locked.
            {ws.feedback ? " Results are published — your evaluator feedback is below." : " Your team will see feedback here once results are published."}
          </p>
        </div>
      )}

      {!team ? (
        <p className="rounded border bg-white p-4 text-sm">
          You need to be in a team before starting a proposal.{" "}
          <Link to={`/challenges/${challenge.id}`} className="text-blue-700 hover:underline">
            Create or join a team
          </Link>
          .
        </p>
      ) : !ws.canEdit && !submitted ? (
        <p className="rounded border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900">
          {ws.submissionOpen ? "This proposal can no longer be edited." : `The submission deadline (${formatDateTime(challenge.submissionDeadline)}) has passed. Submission is closed.`}
        </p>
      ) : null}

      <ErrorBox lines={errors} />
      {notice && <p role="status" className="rounded bg-green-50 p-2 text-sm text-green-800">{notice}</p>}

      {/* CR-001 FR-064 shortlisting announcement */}
      {ws.shortlist &&
        (ws.shortlist.shortlisted ? (
          <p role="status" className="rounded-lg border border-purple-300 bg-purple-50 p-3 text-sm text-purple-900">
            🎉 Your proposal has been shortlisted for round {ws.shortlist.currentRound}. Judges will evaluate it again.
          </p>
        ) : (
          <p role="status" className="rounded-lg border bg-white p-3 text-sm text-gray-700">
            Your proposal was not shortlisted beyond round {ws.shortlist.reachedRound}. Thank you for taking part.
            {ws.feedback ? " Your evaluator feedback is below." : " Feedback will appear here once results are published."}
          </p>
        ))}

      {team && (ws.canEdit ? (
        <form onSubmit={(e) => e.preventDefault()} className="space-y-4 rounded-lg border bg-white p-4">
          {challenge.submissionRequirements && (
            <p className="text-sm text-gray-600">Requirements: {challenge.submissionRequirements}</p>
          )}
          {FIELDS.map((f) => {
            const flagged = submission && f.required && missing.has(f.label) && form[f.key] === saved[f.key];
            const badLink = badLinks[f.key] !== undefined && form[f.key] === badLinks[f.key]; // until the link is changed
            const cls = `${inputClass} ${flagged || badLink ? "border-red-400" : ""}`;
            return (
              <label key={f.key} className="block text-sm">
                {f.label} {f.required && <span className="text-red-600">*</span>}
                {f.kind === "area" ? (
                  <textarea rows={f.rows} value={form[f.key]} onChange={(e) => setForm({ ...form, [f.key]: e.target.value })} className={cls} />
                ) : (
                  <input
                    type={f.kind === "link" ? "url" : "text"}
                    placeholder={f.kind === "link" ? "https://" : undefined}
                    value={form[f.key]}
                    onChange={(e) => setForm({ ...form, [f.key]: e.target.value })}
                    className={cls}
                  />
                )}
                {flagged && <span className="text-xs text-red-600">Required</span>}
                {badLink && <span className="text-xs text-red-600">Must start with https://</span>}
              </label>
            );
          })}
          <p className="text-xs text-gray-500">
            * Required. The proposal can be edited while its status is Draft and the submission deadline is open. Any team member can
            edit or submit.
          </p>
          <div className="flex flex-wrap items-center gap-2">
            <button type="button" disabled={busy || (!dirty && Boolean(submission))} onClick={onSave} className={button.secondary}>
              {busy ? "Saving…" : "Save Draft"}
            </button>
            <ConfirmButton
              label="Submit Proposal"
              confirmLabel="Yes, submit (editing will lock)"
              disabled={busy}
              onConfirm={onSubmit}
              className={button.primary}
            />
            {dirty && <span className="text-xs text-amber-700">Unsaved changes</span>}
          </div>
        </form>
      ) : submission ? (
        <ReadOnly fields={form} />
      ) : null)}

      {ws.feedback && ws.feedback.length > 0 && (
        <section className="space-y-3 rounded-lg border bg-white p-4">
          <h2 className="font-semibold">Evaluator feedback</h2>
          {ws.feedback.map((f) => (
            <div key={`${f.round}-${f.evaluator}`} className="space-y-1 border-t pt-3 text-sm first:border-t-0 first:pt-0">
              <p className="font-medium">
                {ws.feedback!.some((o) => o.round > 1) && `Round ${f.round} · `}
                {f.evaluator} · {f.total.toFixed(2)} / 100
              </p>
              <p className="text-gray-600">{f.scores.map((sc) => `${sc.label} ${sc.score ?? "–"}/${sc.maxScore}`).join(" · ")}</p>
              {f.comments && <p className="whitespace-pre-line">{f.comments}</p>}
            </div>
          ))}
        </section>
      )}

      <Link to={`/challenges/${challenge.id}`} className={button.secondary}>
        Back to Challenge
      </Link>
    </div>
  );
}

function Info({ label, children }: { label: string; children: ReactNode }) {
  return (
    <>
      <dt className="text-gray-500">{label}</dt>
      <dd>{children}</dd>
    </>
  );
}

export function ReadOnly({ fields }: { fields: Partial<Record<keyof SubmissionFields, string | null>> }) {
  return (
    <dl className="space-y-3 rounded-lg border bg-white p-4 text-sm">
      {FIELDS.map((f) => {
        const value = fields[f.key];
        return (
          <div key={f.key}>
            <dt className="text-gray-500">{f.label}</dt>
            <dd className="whitespace-pre-line">
              {!value ? (
                <span className="text-gray-400">Not provided</span>
              ) : f.kind === "link" ? (
                <a href={value} target="_blank" rel="noreferrer noopener" className="break-all text-blue-700 hover:underline">
                  {value}
                </a>
              ) : (
                value
              )}
            </dd>
          </div>
        );
      })}
    </dl>
  );
}
