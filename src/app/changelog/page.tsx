import { redirect } from "next/navigation";

import { requirePageUser } from "@/lib/page-auth";

export default async function ChangelogPage() {
  await requirePageUser("/changelog");
  redirect("/patch-notes");
}
