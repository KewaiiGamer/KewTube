import { redirect } from "next/navigation";

import { AdminSettings } from "@/components/admin-settings";
import { OAuthSettings } from "@/components/oauth-settings";
import { UserManagement } from "@/components/user-management";
import { AuthError, requireAdmin } from "@/lib/auth";
import { getOAuthSettingsStatus } from "@/lib/oauth-settings";
import { getFilePotSettingsStatus } from "@/lib/settings";
import type { User } from "@/lib/types";
import { listUsers } from "@/lib/users";

export const dynamic = "force-dynamic";

export default async function AdminPage() {
  let user: User;
  try {
    user = await requireAdmin();
  } catch (error) {
    if (error instanceof AuthError) {
      if (error.status === 401) redirect("/login?next=%2Fadmin");
      redirect("/?error=admin_required");
    }
    throw error;
  }

  const [settings, users, oauthSettings] = await Promise.all([
    getFilePotSettingsStatus(),
    listUsers(),
    getOAuthSettingsStatus(),
  ]);

  return (
    <main
      style={{
        maxWidth: 1100,
        margin: "0 auto",
        padding: 24,
        color: "var(--foreground)",
        fontFamily: "Roboto, Arial, sans-serif",
      }}
    >
      <header
        style={{
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
          gap: 16,
          marginBottom: 28,
        }}
      >
        <div>
          <h1 style={{ margin: "0 0 6px" }}>Admin dashboard</h1>
          <p style={{ margin: 0, color: "var(--muted)" }}>
            Signed in as {user.email || `user #${user.id}`} ({user.role})
          </p>
        </div>
        <form action="/api/auth/logout" method="post">
          <button
            type="submit"
            style={{ padding: "8px 14px", border: "1px solid var(--border)", borderRadius: 6, background: "var(--card)", color: "var(--foreground)", font: "inherit", cursor: "pointer" }}
          >
            Sign out
          </button>
        </form>
      </header>

      <AdminSettings initialSettings={settings} />
      <OAuthSettings initialSettings={oauthSettings} />
      <UserManagement
        initialUsers={users.map((member) => ({
          id: member.id,
          email: member.email,
          role: member.role,
          createdAt: new Date(member.createdAt).toISOString(),
        }))}
      />
    </main>
  );
}
