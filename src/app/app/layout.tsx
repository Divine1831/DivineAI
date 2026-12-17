import { redirect } from "next/navigation";
import type { ReactNode } from "react";
import { getSessionUser } from "@/lib/security/session";
import { Sidebar } from "@/components/workspace/sidebar";
import { AppShell } from "@/components/workspace/app-shell";

export const dynamic = "force-dynamic";

export const metadata = {
  title: "Workspace",
  robots: { index: false, follow: false },
};

/** Protected application shell — authentication is enforced on the server. */
export default async function AppLayout({ children }: { children: ReactNode }) {
  const ctx = await getSessionUser();
  if (!ctx) redirect("/login?next=/app");

  return (
    <AppShell sidebar={<Sidebar />}>
      {children}
    </AppShell>
  );
}
