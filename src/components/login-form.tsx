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

function ProviderIcon({ provider }: { provider: OAuthProvider }) {
  if (provider === "google") {
    return <svg viewBox="0 0 24 24" width="24" height="24" aria-hidden="true"><path fill="#4285F4" d="M21.6 12.23c0-.68-.06-1.36-.18-2H12v3.82h5.38a4.6 4.6 0 0 1-2 3v2.5h3.24c1.9-1.75 3-4.32 3-7.32Z"/><path fill="#34A853" d="M12 22c2.7 0 4.97-.9 6.62-2.43l-3.24-2.5c-.9.6-2.05.96-3.38.96-2.6 0-4.8-1.76-5.59-4.12H3.06v2.6A10 10 0 0 0 12 22Z"/><path fill="#FBBC05" d="M6.41 13.91A6 6 0 0 1 6.1 12c0-.66.11-1.3.31-1.91V7.49H3.06A10 10 0 0 0 2 12c0 1.61.39 3.14 1.06 4.51l3.35-2.6Z"/><path fill="#EA4335" d="M12 6.38c1.47 0 2.79.51 3.83 1.5l2.87-2.87A9.62 9.62 0 0 0 12 2a10 10 0 0 0-8.94 5.49l3.35 2.6C7.2 8.14 9.4 6.38 12 6.38Z"/></svg>;
  }
  if (provider === "discord") {
    return <svg viewBox="0 0 24 24" width="24" height="24" aria-hidden="true"><path fill="#5865F2" d="M19.5 5.3A16.8 16.8 0 0 0 15.2 4l-.5 1a15 15 0 0 0-5.4 0l-.5-1a16.8 16.8 0 0 0-4.3 1.3C2 9.1 1.3 12.8 1.6 16.4a16 16 0 0 0 4.8 2.4l1.2-1.6c-.7-.3-1.4-.7-2-1.2l.5-.4c3.2 1.5 6.7 1.5 9.8 0l.5.4c-.6.5-1.3.9-2 1.2l1.2 1.6a16 16 0 0 0 4.8-2.4c.4-4.1-.7-7.8-2.7-11.1Z"/><circle cx="8.5" cy="12" r="1.5" fill="white"/><circle cx="15.5" cy="12" r="1.5" fill="white"/></svg>;
  }
  return <svg viewBox="0 0 24 24" width="24" height="24" aria-hidden="true"><path fill="currentColor" d="M12 .5C5.65.5.5 5.65.5 12c0 5.08 3.29 9.39 7.86 10.91.58.11.79-.25.79-.56v-2.17c-3.2.7-3.87-1.36-3.87-1.36-.52-1.33-1.28-1.68-1.28-1.68-1.05-.72.08-.7.08-.7 1.16.08 1.77 1.19 1.77 1.19 1.03 1.77 2.7 1.26 3.36.96.1-.75.4-1.26.73-1.55-2.55-.29-5.23-1.28-5.23-5.68 0-1.26.45-2.29 1.19-3.1-.12-.29-.52-1.46.11-3.05 0 0 .97-.31 3.18 1.18a11.1 11.1 0 0 1 5.8 0c2.2-1.49 3.17-1.18 3.17-1.18.63 1.59.23 2.76.11 3.05.74.81 1.19 1.84 1.19 3.1 0 4.41-2.69 5.38-5.25 5.67.41.35.78 1.05.78 2.12v3.14c0 .31.21.68.8.56A11.52 11.52 0 0 0 23.5 12C23.5 5.65 18.35.5 12 .5Z"/></svg>;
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
            <div style={{ display: "flex", gap: 12, justifyContent: "center", flexWrap: "wrap" }}>
              {providers.map((provider) => (
                <a
                  key={provider}
                  href={`/api/auth/${provider}/start?next=${encodeURIComponent(destination)}`}
                  aria-label={`Sign in with ${PROVIDER_LABELS[provider]}`}
                  title={PROVIDER_LABELS[provider]}
                  style={{
                    width: 48,
                    height: 48,
                    display: "grid",
                    placeItems: "center",
                    flex: "0 0 48px",
                    border: "1px solid var(--border)",
                    borderRadius: "50%",
                    color: "var(--foreground)",
                    background: "var(--card)",
                    textDecoration: "none",
                  }}
                >
                  <ProviderIcon provider={provider} />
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
