// Screen navigation from A7 Figure 1 (UI-01 to UI-07).
import type { ReactNode } from "react";
import { Link, Navigate, Route, Routes } from "react-router-dom";
import type { Role } from "./api";
import { useAuth } from "./auth";
import { LoginPage } from "./pages/LoginPage";
import { DashboardPage } from "./pages/DashboardPage";
import { ChallengesPage } from "./pages/ChallengesPage";
import { ChallengeDetailsPage } from "./pages/ChallengeDetailsPage";
import { ChallengeFormPage } from "./pages/ChallengeFormPage";
import { SubmissionWorkspacePage } from "./pages/SubmissionWorkspacePage";
import { SubmissionViewPage } from "./pages/SubmissionViewPage";
import { AssignedSubmissionsPage } from "./pages/AssignedSubmissionsPage";
import { EvaluationFormPage } from "./pages/EvaluationFormPage";
import { LeaderboardPage } from "./pages/LeaderboardPage";
import { ReportsPage } from "./pages/ReportsPage";
import { ChallengeReportPage } from "./pages/ChallengeReportPage";
import { UsersPage } from "./pages/UsersPage";
import { NotificationBell } from "./components/NotificationBell";

function Protected({ roles, children }: { roles?: Role[]; children: ReactNode }) {
  const { user, loading } = useAuth();
  if (loading) return <p className="p-6 text-gray-500">Loading…</p>;
  if (!user) return <Navigate to="/login" replace />;
  if (roles && !roles.includes(user.role)) {
    return <p className="p-6 text-red-700">You do not have permission to perform this action.</p>; // MSG-13
  }
  return <Layout>{children}</Layout>;
}

function Layout({ children }: { children: ReactNode }) {
  const { user, logout } = useAuth();
  return (
    <div className="min-h-screen bg-gray-50 text-gray-900">
      <header className="border-b bg-white">
        <div className="mx-auto flex max-w-5xl items-center justify-between gap-4 px-4 py-3">
          <Link to="/" className="flex min-w-0 items-center gap-3 font-semibold">
            <img src="/lnmiit-logo.png" alt="LNMIIT — The LNM Institute of Information Technology" className="h-12 w-auto shrink-0" />
            <span className="hidden border-l pl-3 sm:inline">Innovation Challenge Portal</span>
          </Link>
          <div className="flex items-center gap-3 text-sm">
            <NotificationBell />
            <span className="text-gray-600">
              {user?.name} · {user?.role.toLowerCase()}
            </span>
            <button onClick={logout} className="rounded border px-3 py-1 hover:bg-gray-100">
              Logout
            </button>
          </div>
        </div>
      </header>
      <main className="mx-auto max-w-5xl px-4 py-6">{children}</main>
    </div>
  );
}

export function App() {
  return (
    <Routes>
      <Route path="/login" element={<LoginPage />} />
      <Route path="/" element={<Protected><DashboardPage /></Protected>} />
      <Route path="/challenges" element={<Protected><ChallengesPage /></Protected>} />
      <Route path="/challenges/:id" element={<Protected><ChallengeDetailsPage /></Protected>} />
      <Route path="/admin/challenges/new" element={<Protected roles={["ADMINISTRATOR"]}><ChallengeFormPage /></Protected>} />
      <Route path="/admin/challenges/:id/edit" element={<Protected roles={["ADMINISTRATOR"]}><ChallengeFormPage /></Protected>} />
      <Route
        path="/challenges/:id/submission"
        element={<Protected roles={["PARTICIPANT"]}><SubmissionWorkspacePage /></Protected>}
      />
      <Route path="/submissions/:id" element={<Protected><SubmissionViewPage /></Protected>} />
      <Route
        path="/evaluator/submissions"
        element={<Protected roles={["EVALUATOR"]}><AssignedSubmissionsPage /></Protected>}
      />
      <Route
        path="/evaluator/submissions/:id/evaluate"
        element={<Protected roles={["EVALUATOR"]}><EvaluationFormPage /></Protected>}
      />
      <Route
        path="/admin/challenges/:id/leaderboard"
        element={<Protected roles={["ADMINISTRATOR", "MANAGEMENT"]}><LeaderboardPage /></Protected>}
      />
      <Route path="/reports" element={<Protected roles={["ADMINISTRATOR", "MANAGEMENT"]}><ReportsPage /></Protected>} />
      <Route
        path="/reports/challenges/:id"
        element={<Protected roles={["ADMINISTRATOR", "MANAGEMENT"]}><ChallengeReportPage /></Protected>}
      />
      <Route path="/admin/users" element={<Protected roles={["ADMINISTRATOR"]}><UsersPage /></Protected>} />
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}
