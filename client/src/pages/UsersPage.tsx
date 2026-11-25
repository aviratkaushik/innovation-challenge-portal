// UC-002 Manage Users and Roles (FR-004): administrators add accounts, assign roles and
// deactivate or reactivate accounts. The server refuses changes to the administrator's own
// account and to users taking part in a running challenge.
import { useEffect, useMemo, useState, type FormEvent } from "react";
import { api, errorLines, send, type ManagedUser, type Role } from "../api";
import { useAuth } from "../auth";
import { Table, td } from "../components/report";
import { button, ConfirmButton, ErrorBox, inputClass, Section } from "../components/ui";

const ROLES: Role[] = ["PARTICIPANT", "EVALUATOR", "ADMINISTRATOR", "MANAGEMENT"];
const roleLabel = (r: Role) => (r === "EVALUATOR" ? "Evaluator / judge" : r.charAt(0) + r.slice(1).toLowerCase());

function involvement(u: ManagedUser) {
  const parts: string[] = [];
  if (u.activeRegistrations) parts.push(`Registered in ${u.activeRegistrations} running challenge${u.activeRegistrations === 1 ? "" : "s"}`);
  if (u.activeAssignments) parts.push(`Evaluating ${u.activeAssignments} running challenge${u.activeAssignments === 1 ? "" : "s"}`);
  return parts.join(" · ");
}

export function UsersPage() {
  const { user: me } = useAuth();
  const [users, setUsers] = useState<ManagedUser[] | null>(null);
  const [errors, setErrors] = useState<string[]>([]);
  const [notice, setNotice] = useState("");
  const [filter, setFilter] = useState<Role | "ALL">("ALL");
  const [query, setQuery] = useState("");
  const [pendingRole, setPendingRole] = useState<Record<number, Role>>({});
  const [busy, setBusy] = useState<number | null>(null);
  const [adding, setAdding] = useState(false);

  const load = () => api<ManagedUser[]>("/users/manage").then(setUsers).catch((e) => setErrors(errorLines(e)));
  useEffect(() => {
    load();
  }, []);

  const counts = useMemo(() => {
    const c: Record<string, number> = { ALL: users?.length ?? 0 };
    for (const u of users ?? []) c[u.role] = (c[u.role] ?? 0) + 1;
    return c;
  }, [users]);

  const shown = (users ?? []).filter(
    (u) =>
      (filter === "ALL" || u.role === filter) &&
      `${u.name} ${u.email} ${u.studentId ?? ""} ${u.staffId ?? ""}`.toLowerCase().includes(query.trim().toLowerCase()),
  );

  async function change(u: ManagedUser, body: { role?: Role; isActive?: boolean }, done: string) {
    setBusy(u.id);
    setErrors([]);
    setNotice("");
    try {
      const updated = await send<ManagedUser>("PATCH", `/users/${u.id}`, body);
      setUsers((list) => list?.map((x) => (x.id === u.id ? updated : x)) ?? null);
      setPendingRole(({ [u.id]: _, ...rest }) => rest);
      setNotice(`${u.name}: ${done}`);
    } catch (e) {
      setErrors(errorLines(e));
    } finally {
      setBusy(null);
    }
  }

  if (!users) return errors.length ? <ErrorBox lines={errors} /> : <p className="text-gray-500">Loading…</p>;

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold">Users and roles</h1>
          <p className="text-sm text-gray-600">Add accounts, assign roles, and deactivate accounts that should no longer sign in.</p>
        </div>
        {!adding && (
          <button type="button" className={button.primary} onClick={() => setAdding(true)}>
            Add user
          </button>
        )}
      </div>

      {adding && (
        <AddUserForm
          onCancel={() => setAdding(false)}
          onCreated={(u) => {
            setUsers((list) => [{ ...u, activeRegistrations: 0, activeAssignments: 0 }, ...(list ?? [])]);
            setAdding(false);
            setNotice(`${u.name} was added as ${roleLabel(u.role).toLowerCase()}. Share the initial password with them directly.`);
          }}
        />
      )}

      {notice && <p role="status" className="rounded border border-green-200 bg-green-50 p-3 text-sm text-green-800">{notice}</p>}
      <ErrorBox lines={errors} />

      <Section title="Accounts">
        <div className="flex flex-wrap items-center gap-2">
          {(["ALL", ...ROLES] as const).map((r) => (
            <button
              key={r}
              type="button"
              onClick={() => setFilter(r)}
              className={`rounded-full border px-3 py-1 text-sm ${filter === r ? "border-blue-600 bg-blue-50 text-blue-800" : "bg-white hover:bg-gray-50"}`}
            >
              {r === "ALL" ? "All" : roleLabel(r)} <span className="text-gray-500">{counts[r] ?? 0}</span>
            </button>
          ))}
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search name, email or ID"
            aria-label="Search users"
            className="ml-auto w-full rounded border px-3 py-1.5 text-sm sm:w-64"
          />
        </div>

        <Table head={["User", "Role", "Status", ""]} empty={shown.length === 0 ? "No users match." : undefined}>
          {shown.map((u) => {
            const self = u.id === me?.id;
            const picked = pendingRole[u.id] ?? u.role;
            const taking = involvement(u);
            return (
              <tr key={u.id} className={u.isActive ? "" : "text-gray-500"}>
                <td className={td}>
                  <div className="font-medium">
                    {u.name}
                    {self && <span className="ml-1 text-xs font-normal text-gray-500">(you)</span>}
                  </div>
                  <div className="text-xs text-gray-500">
                    {u.email}
                    {(u.studentId || u.staffId) && ` · ${u.studentId ?? u.staffId}`}
                  </div>
                  {taking && <div className="text-xs text-amber-700">{taking}</div>}
                </td>
                <td className={td}>
                  <div className="flex flex-wrap items-center gap-1">
                    <select
                      aria-label={`Role of ${u.name}`}
                      value={picked}
                      disabled={self || busy === u.id}
                      title={self ? "You cannot change your own role." : undefined}
                      onChange={(e) => setPendingRole((p) => ({ ...p, [u.id]: e.target.value as Role }))}
                      className="rounded border bg-white px-2 py-1 text-sm disabled:bg-gray-100"
                    >
                      {ROLES.map((r) => (
                        <option key={r} value={r}>
                          {roleLabel(r)}
                        </option>
                      ))}
                    </select>
                    {picked !== u.role && (
                      <>
                        <button
                          type="button"
                          disabled={busy === u.id}
                          className="rounded bg-blue-600 px-2 py-1 text-sm text-white hover:bg-blue-700 disabled:opacity-50"
                          onClick={() => change(u, { role: picked }, `role changed to ${roleLabel(picked).toLowerCase()}.`)}
                        >
                          Save
                        </button>
                        <button
                          type="button"
                          className="rounded border px-2 py-1 text-sm hover:bg-gray-50"
                          onClick={() => setPendingRole(({ [u.id]: _, ...rest }) => rest)}
                        >
                          Undo
                        </button>
                      </>
                    )}
                  </div>
                </td>
                <td className={td}>
                  <span className={`rounded px-2 py-0.5 text-xs font-medium ${u.isActive ? "bg-green-100 text-green-800" : "bg-gray-200 text-gray-700"}`}>
                    {u.isActive ? "Active" : "Deactivated"}
                  </span>
                </td>
                <td className={`${td} text-right`}>
                  {!self &&
                    (u.isActive ? (
                      <ConfirmButton
                        label="Deactivate"
                        confirmLabel="Yes, deactivate"
                        disabled={busy === u.id}
                        className="rounded border px-2 py-1 text-sm hover:bg-gray-50 disabled:opacity-50"
                        onConfirm={() => change(u, { isActive: false }, "account deactivated. They can no longer sign in.")}
                      />
                    ) : (
                      <button
                        type="button"
                        disabled={busy === u.id}
                        className="rounded border px-2 py-1 text-sm hover:bg-gray-50 disabled:opacity-50"
                        onClick={() => change(u, { isActive: true }, "account reactivated.")}
                      >
                        Reactivate
                      </button>
                    ))}
                </td>
              </tr>
            );
          })}
        </Table>
        <p className="text-xs text-gray-500">
          A role change or deactivation applies at once, even to a user who is signed in. Users taking part in a running
          challenge keep their role until it finishes.
        </p>
      </Section>
    </div>
  );
}

function AddUserForm({ onCancel, onCreated }: { onCancel: () => void; onCreated: (u: ManagedUser) => void }) {
  const [form, setForm] = useState({ name: "", email: "", role: "PARTICIPANT" as Role, password: "", studentId: "", staffId: "" });
  const [errors, setErrors] = useState<string[]>([]);
  const [saving, setSaving] = useState(false);
  const set = (k: keyof typeof form) => (e: { target: { value: string } }) => setForm((f) => ({ ...f, [k]: e.target.value }));

  async function submit(e: FormEvent) {
    e.preventDefault();
    setSaving(true);
    setErrors([]);
    try {
      onCreated(await send<ManagedUser>("POST", "/users", form));
    } catch (err) {
      setErrors(errorLines(err));
    } finally {
      setSaving(false);
    }
  }

  return (
    <form onSubmit={submit} className="space-y-4 rounded-lg border bg-white p-4">
      <h2 className="font-semibold">Add user</h2>
      <ErrorBox lines={errors} />
      <div className="grid gap-4 sm:grid-cols-2">
        <label className="text-sm">
          Name
          <input required value={form.name} onChange={set("name")} className={inputClass} />
        </label>
        <label className="text-sm">
          Email
          <input required type="email" value={form.email} onChange={set("email")} className={inputClass} />
        </label>
        <label className="text-sm">
          Role
          <select value={form.role} onChange={set("role")} className={`${inputClass} bg-white`}>
            {ROLES.map((r) => (
              <option key={r} value={r}>
                {roleLabel(r)}
              </option>
            ))}
          </select>
        </label>
        {form.role === "PARTICIPANT" && (
          <label className="text-sm">
            Student ID <span className="text-gray-500">(optional)</span>
            <input value={form.studentId} onChange={set("studentId")} className={inputClass} />
          </label>
        )}
        {form.role === "EVALUATOR" && (
          <label className="text-sm">
            Staff ID <span className="text-gray-500">(optional)</span>
            <input value={form.staffId} onChange={set("staffId")} className={inputClass} />
          </label>
        )}
        <label className="text-sm">
          Initial password
          <input required minLength={8} type="password" autoComplete="new-password" value={form.password} onChange={set("password")} className={inputClass} />
          <span className="mt-1 block text-xs text-gray-500">At least 8 characters. Give it to the user yourself.</span>
        </label>
      </div>
      <div className="flex gap-2">
        <button type="submit" disabled={saving} className={button.primary}>
          {saving ? "Adding…" : "Add user"}
        </button>
        <button type="button" onClick={onCancel} className={button.secondary}>
          Cancel
        </button>
      </div>
    </form>
  );
}
