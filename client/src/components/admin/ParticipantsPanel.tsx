// Administrator view of registrations and teams for a challenge (monitor challenge activity).
import { useEffect, useState } from "react";
import { api, errorLines, type ChallengeDetails, type Participants } from "../../api";
import { ErrorBox, formatDateTime, Section, TeamSizeBadge } from "../ui";

export function ParticipantsPanel({ challenge }: { challenge: ChallengeDetails }) {
  const [data, setData] = useState<Participants | null>(null);
  const [errors, setErrors] = useState<string[]>([]);
  const [showPeople, setShowPeople] = useState(false);

  useEffect(() => {
    api<Participants>(`/challenges/${challenge.id}/participants`).then(setData).catch((e) => setErrors(errorLines(e)));
  }, [challenge.id]);

  if (!data) return <Section title="Participants">{errors.length ? <ErrorBox lines={errors} /> : <p className="text-sm text-gray-500">Loading…</p>}</Section>;

  const withoutTeam = data.registrations.filter((r) => !r.inTeam).length;

  return (
    <Section title={`Participants (${data.registrations.length} registered · ${data.teams.length} teams)`}>
      {data.registrations.length === 0 ? (
        <p className="text-sm text-gray-500">Nobody has registered yet.</p>
      ) : (
        <>
          {withoutTeam > 0 && <p className="text-sm text-amber-800">{withoutTeam} registered participant(s) are not in a team yet.</p>}
          {data.teams.length > 0 && (
            <ul className="divide-y text-sm">
              {data.teams.map((t) => (
                <li key={t.id} className="space-y-1 py-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-medium">{t.name}</span>
                    <TeamSizeBadge size={t.size} min={challenge.minTeamSize} max={challenge.maxTeamSize} />
                  </div>
                  <p className="text-gray-600">
                    {t.members.map((m) => (m.id === t.leaderId ? `${m.name} (leader)` : m.name)).join(", ")}
                  </p>
                </li>
              ))}
            </ul>
          )}
          <button type="button" onClick={() => setShowPeople(!showPeople)} className="text-sm text-blue-700 hover:underline">
            {showPeople ? "Hide" : "Show"} all registrations
          </button>
          {showPeople && (
            <ul className="space-y-1 text-sm">
              {data.registrations.map((r) => (
                <li key={r.id}>
                  {r.name} <span className="text-gray-500">· {r.email} · {formatDateTime(r.registeredAt)}{r.inTeam ? "" : " · no team"}</span>
                </li>
              ))}
            </ul>
          )}
        </>
      )}
    </Section>
  );
}
