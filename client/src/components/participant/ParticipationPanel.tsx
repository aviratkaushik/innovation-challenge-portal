// UC-005 Register for Challenge and UC-006 Form or Join Team, as seen by the participant on UI-02.
import { useEffect, useState, type FormEvent } from "react";
import { Link } from "react-router-dom";
import { api, errorLines, send, type ChallengeDetails, type MyParticipation } from "../../api";
import { useAuth } from "../../auth";
import { button, ConfirmButton, ErrorBox, formatDateTime, inputClass, Section, TeamSizeBadge } from "../ui";

export function ParticipationPanel({ challenge }: { challenge: ChallengeDetails }) {
  const [state, setState] = useState<MyParticipation | null>(null);
  const [errors, setErrors] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    api<MyParticipation>(`/challenges/${challenge.id}/me`).then(setState).catch((e) => setErrors(errorLines(e)));
  }, [challenge.id]);

  // Runs an action that returns the updated participation state.
  const act = async (method: "POST" | "PUT" | "DELETE", path: string, body?: unknown) => {
    setBusy(true);
    setErrors([]);
    try {
      setState(await send<MyParticipation>(method, path, body));
      return true;
    } catch (err) {
      setErrors(errorLines(err));
      return false;
    } finally {
      setBusy(false);
    }
  };

  if (!state) return <Section title="Your participation">{errors.length ? <ErrorBox lines={errors} /> : <p className="text-sm text-gray-500">Loading…</p>}</Section>;

  const { registration, team } = state;

  return (
    <Section title="Your participation">
      <ErrorBox lines={errors} />

      {!registration ? (
        state.registrationOpen ? (
          <div className="space-y-3">
            <p className="text-sm text-gray-700">Registration is open until {formatDateTime(challenge.registrationDeadline)}.</p>
            <button disabled={busy} onClick={() => act("POST", `/challenges/${challenge.id}/registrations`)} className={button.primary}>
              Register for this challenge
            </button>
          </div>
        ) : (
          <p className="text-sm text-gray-600">Registration for this challenge is closed.</p>
        )
      ) : (
        <div className="space-y-4">
          <p className="rounded bg-green-50 p-2 text-sm text-green-800">
            ✓ You are registered (since {formatDateTime(registration.registeredAt)}).
          </p>

          {team ? (
            <TeamCard challenge={challenge} team={team} formationOpen={state.teamFormationOpen} busy={busy} act={act} />
          ) : state.teamFormationOpen ? (
            <NoTeam challenge={challenge} busy={busy} act={act} />
          ) : (
            <p className="text-sm text-gray-600">Team formation has closed for this challenge.</p>
          )}

          {state.registrationOpen && !team?.locked && (
            <div className="border-t pt-3">
              <ConfirmButton
                label="Cancel registration"
                confirmLabel={team ? "Yes, cancel and leave my team" : "Yes, cancel registration"}
                disabled={busy}
                onConfirm={() => act("DELETE", `/challenges/${challenge.id}/registrations/me`)}
              />
            </div>
          )}
        </div>
      )}
    </Section>
  );
}

type Act = (method: "POST" | "PUT" | "DELETE", path: string, body?: unknown) => Promise<boolean>;

function NoTeam({ challenge, busy, act }: { challenge: ChallengeDetails; busy: boolean; act: Act }) {
  const [name, setName] = useState("");
  const [code, setCode] = useState("");

  const create = (e: FormEvent) => {
    e.preventDefault();
    act("POST", `/challenges/${challenge.id}/teams`, { name });
  };
  const join = (e: FormEvent) => {
    e.preventDefault();
    act("POST", `/challenges/${challenge.id}/teams/join`, { inviteCode: code });
  };

  return (
    <div className="space-y-3">
      <p className="text-sm text-gray-700">
        Next, form a team of {challenge.minTeamSize}–{challenge.maxTeamSize} members: create one and share its invite code, or join a
        teammate's team.
      </p>
      <div className="grid gap-3 sm:grid-cols-2">
        <form onSubmit={create} className="space-y-2 rounded border p-3">
          <h3 className="text-sm font-semibold">Create a team</h3>
          <input required minLength={2} maxLength={60} placeholder="Team name" aria-label="Team name" value={name} onChange={(e) => setName(e.target.value)} className={inputClass} />
          <button disabled={busy} className={button.primary}>Create team</button>
        </form>
        <form onSubmit={join} className="space-y-2 rounded border p-3">
          <h3 className="text-sm font-semibold">Join a team</h3>
          <input required placeholder="Invite code, e.g. 38D622B2" aria-label="Invite code" value={code} onChange={(e) => setCode(e.target.value)} className={`${inputClass} uppercase`} />
          <button disabled={busy} className={button.primary}>Join team</button>
        </form>
      </div>
    </div>
  );
}

function TeamCard({
  challenge,
  team,
  formationOpen,
  busy,
  act,
}: {
  challenge: ChallengeDetails;
  team: NonNullable<MyParticipation["team"]>;
  formationOpen: boolean;
  busy: boolean;
  act: Act;
}) {
  const { user } = useAuth();
  const [copied, setCopied] = useState(false);
  const canChange = !team.locked && formationOpen;

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(team.inviteCode);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      // Clipboard can be unavailable in embedded browsers; the code is visible to copy by hand.
    }
  };

  return (
    <div className="space-y-3 rounded border p-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="font-semibold">{team.name}</h3>
        <TeamSizeBadge size={team.size} min={challenge.minTeamSize} max={challenge.maxTeamSize} />
      </div>

      {team.size.needed > 0 && (
        <p className="text-sm text-amber-800">
          Your team needs {team.size.needed} more member{team.size.needed > 1 ? "s" : ""} before it can submit a proposal.
        </p>
      )}

      {canChange && !team.size.full && (
        <div className="flex flex-wrap items-center gap-2 text-sm">
          <span className="text-gray-600">Invite code:</span>
          <code className="rounded bg-gray-100 px-2 py-1 font-mono tracking-wider">{team.inviteCode}</code>
          <button type="button" onClick={copy} className="text-blue-700 hover:underline">
            {copied ? "Copied" : "Copy"}
          </button>
        </div>
      )}

      <ul className="divide-y text-sm">
        {team.members.map((m) => (
          <li key={m.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
            <span>
              {m.name}
              {m.id === user?.id && <span className="text-gray-500"> (you)</span>}
              {m.role === "LEADER" && <span className="ml-2 rounded bg-gray-100 px-1.5 py-0.5 text-xs">Leader</span>}
            </span>
            {team.isLeader && m.id !== user?.id && (
              <span className="flex flex-wrap gap-1">
                <button type="button" disabled={busy} onClick={() => act("PUT", `/teams/${team.id}/leader`, { userId: m.id })} className={button.secondary}>
                  Make leader
                </button>
                {canChange && (
                  <ConfirmButton label="Remove" confirmLabel={`Remove ${m.name}`} disabled={busy} onConfirm={() => act("DELETE", `/teams/${team.id}/members/${m.id}`)} />
                )}
              </span>
            )}
          </li>
        ))}
      </ul>

      {team.locked && <p className="text-xs text-gray-500">Your proposal has been submitted, so the team can no longer change.</p>}

      <div className="flex flex-wrap gap-2">
        {/* Stays available after the deadline so the team can see its proposal and, later, its feedback. */}
        <Link to={`/challenges/${challenge.id}/submission`} className={formationOpen ? button.primary : button.secondary}>
          {formationOpen ? "Open Submission Workspace" : "View submission and feedback"}
        </Link>
        {canChange && (
          <ConfirmButton
            label="Leave team"
            confirmLabel={team.members.length === 1 ? "Yes, leave (team will be closed)" : "Yes, leave team"}
            disabled={busy}
            onConfirm={() => act("POST", `/teams/${team.id}/leave`)}
          />
        )}
      </div>
    </div>
  );
}
