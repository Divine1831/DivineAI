import { and, desc, eq, gte, sql } from "drizzle-orm";
import { db } from "@/db";
import { usageEvents } from "@/db/schema";
import { handleError, ok } from "@/lib/http";
import { requireUser } from "@/lib/security/session";
import { getQuotaSnapshot } from "@/lib/usage/quota";
import { getPlan } from "@/lib/plans";
import { formatUsd } from "@/lib/utils";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** GET /api/usage — the caller's live quota, spend estimate and recent activity. */
export async function GET() {
  try {
    const ctx = await requireUser();
    const quota = await getQuotaSnapshot(ctx.userId, ctx.user.plan);
    const plan = getPlan(ctx.user.plan);
    const since = new Date(Date.now() - 30 * 86_400_000);

    const [byDay, byModel, recent] = await Promise.all([
      db
        .select({
          day: sql<string>`to_char(${usageEvents.createdAt}, 'YYYY-MM-DD')`,
          requests: sql<number>`count(*)::int`,
          tokens: sql<number>`coalesce(sum(${usageEvents.promptTokens} + ${usageEvents.completionTokens}), 0)::bigint`,
        })
        .from(usageEvents)
        .where(and(eq(usageEvents.userId, ctx.userId), gte(usageEvents.createdAt, since)))
        .groupBy(sql`to_char(${usageEvents.createdAt}, 'YYYY-MM-DD')`)
        .orderBy(sql`to_char(${usageEvents.createdAt}, 'YYYY-MM-DD')`),
      db
        .select({
          modelId: usageEvents.modelId,
          provider: usageEvents.provider,
          requests: sql<number>`count(*)::int`,
          tokens: sql<number>`coalesce(sum(${usageEvents.promptTokens} + ${usageEvents.completionTokens}), 0)::bigint`,
          cost: sql<number>`coalesce(sum(${usageEvents.estimatedCostUsd}), 0)::float`,
          errors: sql<number>`count(*) filter (where ${usageEvents.status} <> 'ok')::int`,
        })
        .from(usageEvents)
        .where(and(eq(usageEvents.userId, ctx.userId), gte(usageEvents.createdAt, since)))
        .groupBy(usageEvents.modelId, usageEvents.provider)
        .orderBy(desc(sql`count(*)`)),
      db
        .select()
        .from(usageEvents)
        .where(eq(usageEvents.userId, ctx.userId))
        .orderBy(desc(usageEvents.createdAt))
        .limit(40),
    ]);

    return ok({
      quota,
      plan: { id: plan.id, name: plan.name, features: plan.features, limits: { dailyMessages: plan.dailyMessages, monthlyMessages: plan.monthlyMessages, researchPerDay: plan.researchPerDay, imagesPerDay: plan.imagesPerDay } },
      byDay: byDay.map((row) => ({ day: row.day, requests: row.requests, tokens: Number(row.tokens) })),
      byModel: byModel.map((row) => ({
        modelId: row.modelId ?? "unknown",
        provider: row.provider ?? "unknown",
        requests: row.requests,
        tokens: Number(row.tokens),
        cost: Number(row.cost),
        costLabel: formatUsd(Number(row.cost)),
        errors: row.errors,
      })),
      recent: recent.map((row) => ({
        id: row.id,
        kind: row.kind,
        provider: row.provider,
        modelId: row.modelId,
        promptTokens: row.promptTokens,
        completionTokens: row.completionTokens,
        estimatedCostUsd: Number(row.estimatedCostUsd),
        status: row.status,
        errorMessage: row.errorMessage,
        durationMs: row.durationMs,
        createdAt: row.createdAt.toISOString(),
      })),
    });
  } catch (error) {
    return handleError(error, "usage");
  }
}
