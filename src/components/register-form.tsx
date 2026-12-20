"use client";

import Link from "next/link";
import { useState, type FormEvent } from "react";

function returnPath(value: string | undefined): string {
  return value?.startsWith("/") && !value.startsWith("//") ? value : "/";
}

export function RegisterForm({ nextPath }: { nextPath?: string }) {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const destination = returnPath(nextPath);
  const inputStyle = { padding: "10px 12px", font: "inherit", border: "1px solid var(--border)", borderRadius: 6, color: "var(--foreground)", background: "var(--background)" } as const;

  async function submit(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    setError("");
    setSubmitting(true);
    try {
      const response = await fetch("/api/auth/register", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email, password }),
      });
      const data = await response.json().catch(() => ({})) as { error?: string };
      if (!response.ok) {
        setError(data.error || "Unable to create account");
        return;
      }
      window.location.assign(destination);
    } catch {
      setError("Unable to create account. Please try again.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <main style={{ minHeight: "100vh", boxSizing: "border-box", display: "grid", placeItems: "center", padding: 24, background: "var(--background)", color: "var(--foreground)" }}>
      <section style={{ width: "100%", maxWidth: 420, padding: 32, border: "1px solid var(--border)", borderRadius: 12, background: "var(--card)" }}>
        <h1 style={{ margin: "0 0 8px", fontSize: 28 }}>Create your account</h1>
        <p style={{ color: "var(--muted)" }}>Register as a KewTube member.</p>
        {error ? <p role="alert" style={{ color: "var(--destructive)" }}>{error}</p> : null}
        <form onSubmit={submit} style={{ display: "grid", gap: 16 }}>
          <label style={{ display: "grid", gap: 6, fontSize: 14 }}>Email
            <input type="email" required autoComplete="email" value={email} onChange={(event) => setEmail(event.target.value)} style={inputStyle} />
          </label>
          <label style={{ display: "grid", gap: 6, fontSize: 14 }}>Password
            <input type="password" required minLength={8} autoComplete="new-password" value={password} onChange={(event) => setPassword(event.target.value)} style={inputStyle} />
          </label>
          <button type="submit" disabled={submitting} style={{ padding: "10px 16px", border: 0, borderRadius: 6, background: "var(--primary)", color: "var(--primary-foreground)", font: "inherit", fontWeight: 600, cursor: "pointer" }}>
            {submitting ? "Creating account…" : "Create account"}
          </button>
        </form>
        <p style={{ color: "var(--muted)", marginTop: 24 }}>Already registered? <Link href={`/login?next=${encodeURIComponent(destination)}`} style={{ color: "var(--ring)" }}>Sign in</Link></p>
      </section>
    </main>
  );
}
