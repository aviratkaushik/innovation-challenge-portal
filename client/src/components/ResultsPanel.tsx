// Published results on the challenge page for participants, evaluators and management (FR-047, FR-049).
import { useEffect, useState } from "react";
import { api, type ChallengeDetails, type Leaderboard } from "../api";
import { LeaderboardTable } from "./LeaderboardTable";
import { Section } from "./ui";

export function ResultsPanel({ challenge }: { challenge: ChallengeDetails }) {
  const [lb, setLb] = useState<Leaderboard | null>(null);

  useEffect(() => {
    api<Leaderboard>(`/challenges/${challenge.id}/leaderboard`).then(setLb).catch(() => setLb(null));
  }, [challenge.id]);

  if (!lb || lb.entries.length === 0) return null;
  const winners = lb.entries.filter((e) => e.rank === 1);
  const mine = lb.entries.find((e) => e.isMine);

  return (
    <Section title="Results">
      <p className="text-sm">
        🏆 Winner{winners.length > 1 ? "s" : ""}: <strong>{winners.map((w) => `${w.projectTitle} (${w.teamName})`).join(", ")}</strong>
      </p>
      {mine && (
        <p className="text-sm text-blue-800">
          Your team ranked #{mine.rank} of {lb.entries.length} with {mine.aggregateScore.toFixed(2)} / 100. Evaluator feedback is in your
          Submission Workspace.
        </p>
      )}
      <LeaderboardTable lb={lb} staff={false} />
    </Section>
  );
}
