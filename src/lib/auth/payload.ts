import { getQuotaSnapshot } from "@/lib/usage/quota";
import type { AuthContext } from "@/lib/security/session";
import type { SessionUser } from "@/lib/types";

/** Attaches a live, server-computed quota snapshot to the session payload. */
export async function toSessionPayload(ctx: AuthContext): Promise<SessionUser> {
  const quota = await getQuotaSnapshot(ctx.userId, ctx.user.plan);
  return { ...ctx.user, quota };
}
