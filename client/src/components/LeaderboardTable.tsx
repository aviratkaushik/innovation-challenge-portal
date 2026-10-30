// Ranked table shared by UI-07 (administrators) and the published results view (everyone).
import { Link } from "react-router-dom";
import type { Leaderboard } from "../api";
import { formatDateTime } from "./ui";

const MEDAL: Record<number, string> = { 1: "🥇", 2: "🥈", 3: "🥉" };

export function LeaderboardTable({ lb, staff }: { lb: Leaderboard; staff: boolean }) {
  const anyTie = lb.entries.some((e) => e.tied);
  const published = lb.status === "PUBLISHED" || lb.status === "ARCHIVED";
  return (
    <div className="space-y-2">
      <div className="overflow-x-auto rounded-lg border bg-white">
        <table className="w-full text-sm">
          <thead className="bg-gray-50 text-left text-gray-600">
            <tr>
              <th className="px-3 py-2 font-medium">Rank</th>
              <th className="px-3 py-2 font-medium">Team</th>
              <th className="px-3 py-2 font-medium">Project</th>
              <th className="px-3 py-2 text-right font-medium">Aggregate score</th>
              {staff && <th className="px-3 py-2 text-right font-medium">Evaluations saved</th>}
            </tr>
          </thead>
          <tbody>
            {lb.entries.map((e) => (
              <tr key={e.submissionId} className={`border-t ${e.isMine ? "bg-blue-50 font-medium" : ""}`}>
                <td className="px-3 py-2 whitespace-nowrap">
                  {published && MEDAL[e.rank] ? `${MEDAL[e.rank]} ` : ""}
                  {e.rank}
                </td>
                <td className="px-3 py-2">
                  {e.teamName}
                  {e.isMine && <span className="ml-1 text-xs text-blue-700">(your team)</span>}
                  {staff && e.advanced && (
                    <span className="ml-2 rounded bg-purple-100 px-1.5 py-0.5 text-xs text-purple-800">→ Round {lb.round + 1}</span>
                  )}
                </td>
                <td className="px-3 py-2">
                  {staff ? (
                    <Link to={`/submissions/${e.submissionId}`} className="text-blue-700 hover:underline">
                      {e.projectTitle}
                    </Link>
                  ) : (
                    e.projectTitle
                  )}
                </td>
                <td className="px-3 py-2 text-right tabular-nums">
                  {e.aggregateScore.toFixed(2)}
                  {e.tied && " *"}
                </td>
                {staff && (
                  <td className={`px-3 py-2 text-right tabular-nums ${e.evaluationsSaved < lb.evaluatorsAssigned ? "text-amber-700" : ""}`}>
                    {e.evaluationsSaved} / {lb.evaluatorsAssigned}
                  </td>
                )}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="space-y-0.5 text-xs text-gray-500">
        {anyTie && <p>* Equal aggregate score: ordered by earlier submission time (tie rule). Fully equal entries share a rank.</p>}
        <p>Aggregate = average weighted total of saved evaluations (0–100).</p>
        {lb.generatedAt && <p>Last generated: {formatDateTime(lb.generatedAt)}</p>}
      </div>
    </div>
  );
}
