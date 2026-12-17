import { redirect } from "next/navigation";
import { isAdminSession } from "@/lib/security/session";

export const metadata = { title: "Administrator sign in", robots: { index: false } };
export const dynamic = "force-dynamic";

/** The dashboard renders its own sign-in form when no admin session exists. */
export default async function AdminLoginPage() {
  const authenticated = await isAdminSession();
  redirect(authenticated ? "/admin" : "/admin?signin=1");
}
