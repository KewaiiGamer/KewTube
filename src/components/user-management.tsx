"use client";

import { useState, type CSSProperties, type FormEvent } from "react";

import type { UserRole } from "@/lib/types";

export interface UserListItem {
  id: number;
  email: string | null;
  role: UserRole;
  createdAt: string;
}

export interface UserManagementProps {
  initialUsers: UserListItem[];
}

const inputStyle: CSSProperties = {
  padding: "9px 11px",
  border: "1px solid var(--border)",
  borderRadius: 6,
  color: "var(--foreground)",
  background: "var(--background)",
  font: "inherit",
};

function formatDate(value: string): string {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? value : date.toLocaleString();
}

export function UserManagement({ initialUsers }: UserManagementProps) {
  const [users, setUsers] = useState(initialUsers);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [role, setRole] = useState<UserRole>("member");
  const [submitting, setSubmitting] = useState(false);
  const [notice, setNotice] = useState<{ kind: "success" | "error"; text: string } | null>(null);

  async function createMember(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    setSubmitting(true);
    setNotice(null);
    try {
      const response = await fetch("/api/admin/users", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email, password, role }),
      });
      const data = (await response.json().catch(() => ({}))) as {
        user?: UserListItem;
        error?: string;
      };
      if (!response.ok || !data.user) {
        throw new Error(data.error || "Unable to create user");
      }
      setUsers((current) => [...current, data.user as UserListItem]);
      setEmail("");
      setPassword("");
      setRole("member");
      setNotice({ kind: "success", text: "User created." });
    } catch (error) {
      setNotice({ kind: "error", text: error instanceof Error ? error.message : "Unable to create user" });
    } finally {
      setSubmitting(false);
    }
  }

  async function changeRole(user: UserListItem, nextRole: UserRole): Promise<void> {
    setSubmitting(true);
    setNotice(null);
    try {
      const response = await fetch("/api/admin/users", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: user.id, role: nextRole }),
      });
      const data = (await response.json().catch(() => ({}))) as {
        user?: UserListItem;
        error?: string;
      };
      if (!response.ok || !data.user) throw new Error(data.error || "Unable to update role");
      setUsers((current) => current.map((item) => item.id === user.id ? { ...item, role: data.user!.role } : item));
      setNotice({ kind: "success", text: `Role updated for ${user.email || `user #${user.id}`}.` });
    } catch (error) {
      setNotice({ kind: "error", text: error instanceof Error ? error.message : "Unable to update role" });
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <section>
      <h2>User management</h2>
      <form
        onSubmit={createMember}
        style={{ display: "flex", gap: 10, alignItems: "end", flexWrap: "wrap", marginBottom: 20 }}
      >
        <label style={{ display: "grid", gap: 6, fontSize: 14 }}>
          Email
          <input
            type="email"
            required
            value={email}
            onChange={(event) => setEmail(event.target.value)}
            style={inputStyle}
          />
        </label>
        <label style={{ display: "grid", gap: 6, fontSize: 14 }}>
          Password
          <input
            type="password"
            required
            autoComplete="new-password"
            value={password}
            onChange={(event) => setPassword(event.target.value)}
            style={inputStyle}
          />
        </label>
        <label style={{ display: "grid", gap: 6, fontSize: 14 }}>
          Role
          <select value={role} onChange={(event) => setRole(event.target.value as UserRole)} style={inputStyle}>
            <option value="member">member</option>
            <option value="admin">admin</option>
          </select>
        </label>
        <button
          type="submit"
          disabled={submitting}
          style={{ padding: "9px 16px", border: 0, borderRadius: 6, background: "var(--primary)", color: "var(--primary-foreground)", font: "inherit", cursor: "pointer" }}
        >
          {submitting ? "Creating…" : "Create user"}
        </button>
      </form>
      {notice ? (
        <p role="status" style={{ color: notice.kind === "error" ? "var(--destructive)" : "var(--success)" }}>
          {notice.text}
        </p>
      ) : null}

      <div style={{ overflowX: "auto" }}>
        <table style={{ width: "100%", borderCollapse: "collapse", textAlign: "left" }}>
          <thead>
            <tr style={{ borderBottom: "1px solid var(--border)" }}>
              <th style={{ padding: "10px 8px" }}>Email</th>
              <th style={{ padding: "10px 8px" }}>Role</th>
              <th style={{ padding: "10px 8px" }}>Created</th>
            </tr>
          </thead>
          <tbody>
            {users.map((user) => (
              <tr key={user.id} style={{ borderBottom: "1px solid var(--border)" }}>
                <td style={{ padding: "10px 8px" }}>{user.email || "OAuth account without email"}</td>
                <td style={{ padding: "10px 8px" }}>
                  <select
                    aria-label={`Role for ${user.email || `user #${user.id}`}`}
                    value={user.role}
                    disabled={submitting}
                    onChange={(event) => changeRole(user, event.target.value as UserRole)}
                    style={inputStyle}
                  >
                    <option value="member">member</option>
                    <option value="admin">admin</option>
                  </select>
                </td>
                <td style={{ padding: "10px 8px" }}>{formatDate(user.createdAt)}</td>
              </tr>
            ))}
          </tbody>
        </table>
        {users.length === 0 ? <p style={{ color: "var(--muted)" }}>No users found.</p> : null}
      </div>
    </section>
  );
}
