// UI-01 Role Dashboard - role-specific menu.
import { Link } from "react-router-dom";
import type { Role } from "../api";
import { useAuth } from "../auth";

const MENU: Record<Role, { to: string; label: string }[]> = {
  PARTICIPANT: [{ to: "/challenges", label: "Browse challenges" }],
  EVALUATOR: [{ to: "/evaluator/submissions", label: "Assigned submissions" }],
  ADMINISTRATOR: [{ to: "/challenges", label: "Manage challenges" }],
  MANAGEMENT: [{ to: "/challenges", label: "Innovation activity" }],
};

export function DashboardPage() {
  const { user } = useAuth();
  if (!user) return null;
  return (
    <div className="space-y-4">
      <h1 className="text-2xl font-semibold">Welcome, {user.name}</h1>
      <div className="grid gap-3 sm:grid-cols-2">
        {MENU[user.role].map((item) => (
          <Link key={item.to} to={item.to} className="rounded-lg border bg-white p-4 hover:border-blue-500">
            {item.label}
          </Link>
        ))}
      </div>
    </div>
  );
}
