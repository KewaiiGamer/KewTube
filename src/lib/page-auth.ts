import "server-only";

import { redirect } from "next/navigation";

import { getCurrentUser } from "./auth";
import type { User } from "./types";

/** The sign-in URL that returns to `nextPath` afterwards. */
export function loginRedirectPath(nextPath: string): string {
  return `/login?next=${encodeURIComponent(nextPath)}`;
}

/**
 * Validate the session before a protected page reads any data. The proxy only
 * checks that a session cookie exists, so a forged or expired cookie reaches
 * the page; this lookup is the real check.
 */
export async function requirePageUser(nextPath: string): Promise<User> {
  const user = await getCurrentUser();
  if (!user) redirect(loginRedirectPath(nextPath));
  return user;
}

/** Admin-only pages: signed-out visitors sign in, members go back home. */
export async function requirePageAdmin(nextPath: string): Promise<User> {
  const user = await requirePageUser(nextPath);
  if (user.role !== "admin") redirect("/?error=admin_required");
  return user;
}
