"use client";

import Link from "next/link";
import { useState, type FormEvent } from "react";

import type { OAuthProvider } from "@/lib/types";

const PROVIDER_LABELS: Record<OAuthProvider, string> = {
  google: "Google",
  discord: "Discord",
  github: "GitHub",
};

function returnPath(value: string | undefined): string {
  if (!value || !value.startsWith("/") || value.startsWith("//")) return "/";
  return value;
}

export interface LoginFormProps {
  providers: OAuthProvider[];
  nextPath?: string;
  initialError?: string;
}

export function LoginForm({ providers, nextPath, initialError }: LoginFormProps) {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState(initialError ?? "");
  const [submitting, setSubmitting] = useState(false);
  const destination = returnPath(nextPath);

  async function submit(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    setError("");
    setSubmitting(true);
    try {
      const response = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email, password }),
      });
      const data = (await response.json().catch(() => ({}))) as { error?: string };
      if (!response.ok) {
        setError(data.error || "Unable to sign in");
        return;
      }
      window.location.assign(destination);
    } catch {
      setError("Unable to sign in. Please try again.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <main
      style={{
        minHeight: "100vh",
        boxSizing: "border-box",
        display: "grid",
        placeItems: "center",
        padding: 24,
        background: "var(--background)",
        color: "var(--foreground)",
        fontFamily: "Roboto, Arial, sans-serif",
      }}
    >
      <section
        style={{
          width: "100%",
          maxWidth: 420,
          padding: 32,
          border: "1px solid var(--border)",
          borderRadius: 12,
          background: "var(--card)",
          boxShadow: "0 2px 8px rgba(0, 0, 0, 0.06)",
        }}
      >
        <h1 style={{ margin: "0 0 8px", fontSize: 28 }}>Sign in to KewTube</h1>
        <p style={{ margin: "0 0 24px", color: "var(--muted)" }}>
          Use your email and password or an OAuth provider.
        </p>

        {error ? (
          <p role="alert" style={{ color: "var(--destructive)", margin: "0 0 16px" }}>
            {error}
          </p>
        ) : null}

        <form onSubmit={submit} style={{ display: "grid", gap: 16 }}>
          <label style={{ display: "grid", gap: 6, fontSize: 14 }}>
            Email
            <input
              type="email"
              required
              autoComplete="email"
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              style={{ padding: "10px 12px", font: "inherit", border: "1px solid var(--border)", borderRadius: 6, color: "var(--foreground)", background: "var(--background)" }}
            />
          </label>
          <label style={{ display: "grid", gap: 6, fontSize: 14 }}>
            Password
            <input
              type="password"
              required
              autoComplete="current-password"
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              style={{ padding: "10px 12px", font: "inherit", border: "1px solid var(--border)", borderRadius: 6, color: "var(--foreground)", background: "var(--background)" }}
            />
          </label>
          <button
            type="submit"
            disabled={submitting}
            style={{
              padding: "10px 16px",
              border: 0,
              borderRadius: 6,
              background: "var(--primary)",
              color: "var(--primary-foreground)",
              font: "inherit",
              fontWeight: 600,
              cursor: submitting ? "wait" : "pointer",
            }}
          >
            {submitting ? "Signing in…" : "Sign in"}
          </button>
        </form>

        {providers.length > 0 ? (
          <div style={{ marginTop: 24 }}>
            <p style={{ color: "var(--muted)", fontSize: 14 }}>Or continue with</p>
            <div style={{ display: "grid", gap: 10 }}>
              {providers.map((provider) => (
                <a
                  key={provider}
                  href={`/api/auth/${provider}/start?next=${encodeURIComponent(destination)}`}
                  style={{
                    display: "block",
                    padding: "10px 16px",
                    border: "1px solid var(--border)",
                    borderRadius: 6,
                    color: "var(--foreground)",
                    textAlign: "center",
                    textDecoration: "none",
                    fontWeight: 600,
                  }}
                >
                  {PROVIDER_LABELS[provider]}
                </a>
              ))}
            </div>
          </div>
        ) : (
          <p style={{ color: "var(--muted)", fontSize: 14, marginTop: 24 }}>
            OAuth sign-in is not configured.
          </p>
        )}
        <p style={{ color: "var(--muted)", marginTop: 24 }}>New to KewTube? <Link href={`/register?next=${encodeURIComponent(destination)}`} style={{ color: "var(--ring)" }}>Create an account</Link></p>
      </section>
    </main>
  );
}
