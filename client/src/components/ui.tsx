// Small shared UI pieces.
import { useState, type ReactNode } from "react";
import type { ChallengeStatus } from "../api";

const STATUS_STYLE: Record<ChallengeStatus, string> = {
  DRAFT: "bg-gray-100 text-gray-700",
  PUBLISHED: "bg-green-100 text-green-800",
  REGISTRATION_CLOSED: "bg-amber-100 text-amber-800",
  UNDER_EVALUATION: "bg-blue-100 text-blue-800",
  RESULTS_PUBLISHED: "bg-purple-100 text-purple-800",
  COMPLETED: "bg-slate-200 text-slate-700",
  CANCELLED: "bg-red-100 text-red-700",
};

export const statusLabel = (s: ChallengeStatus) => s.charAt(0) + s.slice(1).toLowerCase().replace(/_/g, " ");

export function StatusBadge({ status }: { status: ChallengeStatus }) {
  return <span className={`rounded px-2 py-0.5 text-xs font-medium ${STATUS_STYLE[status]}`}>{statusLabel(status)}</span>;
}

export function ErrorBox({ lines }: { lines: string[] }) {
  if (lines.length === 0) return null;
  return (
    <div role="alert" className="rounded border border-red-200 bg-red-50 p-3 text-sm text-red-800">
      {lines.length === 1 ? (
        lines[0]
      ) : (
        <ul className="list-disc space-y-0.5 pl-5">
          {lines.map((l) => (
            <li key={l}>{l}</li>
          ))}
        </ul>
      )}
    </div>
  );
}

export function Section({ title, children, aside }: { title: string; children: ReactNode; aside?: ReactNode }) {
  return (
    <section className="space-y-3 rounded-lg border bg-white p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="font-semibold">{title}</h2>
        {aside}
      </div>
      {children}
    </section>
  );
}

export const button = {
  primary: "rounded bg-blue-600 px-4 py-2 text-sm text-white hover:bg-blue-700 disabled:opacity-50",
  secondary: "rounded border bg-white px-4 py-2 text-sm hover:bg-gray-50 disabled:opacity-50",
  danger: "rounded border border-red-300 bg-white px-4 py-2 text-sm text-red-700 hover:bg-red-50 disabled:opacity-50",
};

// Two-step button: the first click asks, the second does it. Avoids window.confirm,
// which some embedded browsers block.
export function ConfirmButton({
  label,
  confirmLabel,
  onConfirm,
  className = button.secondary,
  disabled,
}: {
  label: string;
  confirmLabel: string;
  onConfirm: () => void;
  className?: string;
  disabled?: boolean;
}) {
  const [asking, setAsking] = useState(false);
  if (!asking) {
    return (
      <button type="button" disabled={disabled} onClick={() => setAsking(true)} className={className}>
        {label}
      </button>
    );
  }
  return (
    <span className="inline-flex flex-wrap gap-1">
      <button type="button" disabled={disabled} onClick={() => { setAsking(false); onConfirm(); }} className={button.danger}>
        {confirmLabel}
      </button>
      <button type="button" onClick={() => setAsking(false)} className={button.secondary}>
        Keep
      </button>
    </span>
  );
}

export function TeamSizeBadge({ size, min, max }: { size: { complete: boolean; needed: number; full: boolean }; min: number | null; max: number | null }) {
  const [text, style] = size.needed > 0
    ? [`Needs ${size.needed} more`, "bg-amber-100 text-amber-800"]
    : size.full
      ? ["Full", "bg-blue-100 text-blue-800"]
      : ["Ready", "bg-green-100 text-green-800"];
  return (
    <span className={`rounded px-2 py-0.5 text-xs font-medium ${style}`} title={min && max ? `Teams need ${min}–${max} members` : undefined}>
      {text}
    </span>
  );
}

export const inputClass = "mt-1 w-full rounded border px-3 py-2 disabled:bg-gray-100 disabled:text-gray-500";

export const formatDateTime = (iso: string | null) => (iso ? new Date(iso).toLocaleString() : "Not set");

// <input type="datetime-local"> works in local time without a timezone.
export function toLocalInput(iso: string | null): string {
  if (!iso) return "";
  const d = new Date(iso);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export const fromLocalInput = (value: string) => (value ? new Date(value).toISOString() : null);
