// Small building blocks for the reports and dashboard (increment I7b).
import type { ReactNode } from "react";

export function StatTile({ label, value, hint }: { label: string; value: ReactNode; hint?: ReactNode }) {
  return (
    <div className="rounded-lg border bg-white p-3">
      <div className="text-xs font-medium uppercase tracking-wide text-gray-500">{label}</div>
      <div className="mt-1 text-2xl font-semibold tabular-nums">{value}</div>
      {hint && <div className="mt-0.5 text-xs text-gray-500">{hint}</div>}
    </div>
  );
}

/** A thin horizontal bar showing a share out of 100. */
export function Meter({ value, label }: { value: number | null; label?: string }) {
  const pct = Math.max(0, Math.min(100, value ?? 0));
  return (
    <span className="inline-flex w-full items-center gap-2" title={label}>
      <span className="h-2 w-full min-w-16 overflow-hidden rounded-full bg-gray-100" aria-hidden="true">
        <span className="block h-full rounded-full bg-blue-600" style={{ width: `${pct}%` }} />
      </span>
      <span className="w-12 shrink-0 text-right text-xs tabular-nums text-gray-600">{value === null ? "–" : `${value}%`}</span>
    </span>
  );
}

export const num = (n: number | null | undefined, digits = 2) => (n === null || n === undefined ? "–" : n.toFixed(digits));

/** CSV download link. The session cookie goes with it because /api is same-origin (Vite proxy). */
export function CsvLink({ href, label = "Download CSV" }: { href: string; label?: string }) {
  return (
    <a href={`/api${href}`} download className="rounded border bg-white px-3 py-1.5 text-sm hover:bg-gray-50">
      {label}
    </a>
  );
}

export function Table({ head, children, empty }: { head: ReactNode[]; children: ReactNode; empty?: string }) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-left text-sm">
        <thead className="border-b text-xs uppercase tracking-wide text-gray-500">
          <tr>
            {head.map((h, i) => (
              <th key={i} className="px-2 py-2 font-medium">
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y">{children}</tbody>
      </table>
      {empty && <p className="px-2 py-4 text-sm text-gray-500">{empty}</p>}
    </div>
  );
}

export const td = "px-2 py-2 align-top";
