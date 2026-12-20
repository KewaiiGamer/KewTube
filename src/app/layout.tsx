import type { Metadata } from "next";
import type { ReactNode } from "react";

import { AppShell } from "@/components/app-shell";
import { getCurrentUser } from "@/lib/auth";
import "./globals.css";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: { default: "KewTube", template: "%s · KewTube" },
  description: "A self-hosted YouTube backup viewer",
};

export default async function RootLayout({ children }: Readonly<{ children: ReactNode }>) {
  let user: Awaited<ReturnType<typeof getCurrentUser>> = null;
  try {
    user = await getCurrentUser();
  } catch (error) {
    // The page-level data loaders report database errors; the shell can still
    // render its login state when PostgreSQL is temporarily unavailable.
    console.error("Unable to load the current KewTube user", error);
  }

  return (
    <html lang="en">
      <body>
        <AppShell user={user}>{children}</AppShell>
      </body>
    </html>
  );
}
