import { and, gte, sql, eq } from "drizzle-orm";
import { db } from "@/db";
import { platformFlags, usageEvents } from "@/db/schema";
import { getPlan } from "@/lib/plans";
import type { PlanId, QuotaSnapshot } from "@/lib/types";

export type UsageKind = "chat" | "research" | "image" | "document" | "tool" | "voice";

/** USD per 1M tokens, keyed by model id prefix. Used for cost visibility only. */
const COST_TABLE: { match: RegExp; input: number; output: number }[] = [
  { match: /^gpt-4o-mini/, input: 0.15, output: 0.6 },
  { match: /^gpt-4o/, input: 2.5, output: 10 },
  { match: /^gpt-4\.1/, input: 2.0, output: 8.0 },
  { match: /^o[134]-/, input: 10, output: 40 },
  { match: /^claude-haiku/, input: 1.0, output: 5.0 },
  { match: /^claude-sonnet/, input: 3.0, output: 15.0 },
  { match: /^claude-opus/, input: 15.0, output: 75.0 },
  { match: /^gemini-2\.5-pro/, input: 1.25, output: 10 },
  { match: /^gemini-2\.5-flash-image/, input: 0.3, output: 30 },
  { match: /^gemini-/, input: 0.15, output: 0.6 },
];

export function estimateCostUsd(modelId: string | null, promptTokens: number, completionTokens: number): number {
  if (!modelId) return 0;
  const entry = COST_TABLE.find((c) => c.match.test(modelId));
  if (!entry) return 0;
  return (promptTokens / 1_000_000) * entry.input + (completionTokens / 1_000_000) * entry.output;
}

function startOfDay(): Date {
  const now = new Date();
  return new Date(now.getFullYear(), now.getMonth(), now.getDate());
}

function startOfMonth(): Date {
  const now = new Date();
  return new Date(now.getFullYear(), now.getMonth(), 1);
}

export async function getQuotaSnapshot(userId: string, plan: PlanId): Promise<QuotaSnapshot> {
  const definition = getPlan(plan);
  const [daily, monthly, research, images, cost] = await Promise.all([
    db
      .select({ count: sql<number>`count(*)::int` })
      .from(usageEvents)
      .where(and(eq(usageEvents.userId, userId), eq(usageEvents.kind, "chat"), gte(usageEvents.createdAt, startOfDay())))
      .then((r) => r[0]?.count ?? 0),
    db
      .select({ count: sql<number>`count(*)::int` })
      .from(usageEvents)
      .where(and(eq(usageEvents.userId, userId), eq(usageEvents.kind, "chat"), gte(usageEvents.createdAt, startOfMonth())))
      .then((r) => r[0]?.count ?? 0),
    db
      .select({ count: sql<number>`count(*)::int` })
      .from(usageEvents)
      .where(and(eq(usageEvents.userId, userId), eq(usageEvents.kind, "research"), gte(usageEvents.createdAt, startOfDay())))
      .then((r) => r[0]?.count ?? 0),
    db
      .select({ count: sql<number>`count(*)::int` })
      .from(usageEvents)
      .where(and(eq(usageEvents.userId, userId), eq(usageEvents.kind, "image"), gte(usageEvents.createdAt, startOfDay())))
      .then((r) => r[0]?.count ?? 0),
    db
      .select({
        tokens: sql<number>`coalesce(sum(${usageEvents.promptTokens} + ${usageEvents.completionTokens}), 0)::bigint`,
        cost: sql<number>`coalesce(sum(${usageEvents.estimatedCostUsd}), 0)::float`,
      })
      .from(usageEvents)
      .where(and(eq(usageEvents.userId, userId), gte(usageEvents.createdAt, startOfMonth())))
      .then((r) => ({ tokens: Number(r[0]?.tokens ?? 0), cost: Number(r[0]?.cost ?? 0) })),
  ]);

  const blockedDaily = daily >= definition.dailyMessages;
  const blockedMonthly = monthly >= definition.monthlyMessages;

  return {
    plan,
    dailyUsed: daily,
    dailyLimit: definition.dailyMessages,
    monthlyUsed: monthly,
    monthlyLimit: definition.monthlyMessages,
    researchUsedToday: research,
    researchLimitPerDay: definition.researchPerDay,
    imagesUsedToday: images,
    imageLimitPerDay: definition.imagesPerDay,
    tokensThisMonth: cost.tokens,
    estimatedCostThisMonth: cost.cost,
    blocked: blockedDaily || blockedMonthly,
    reason: blockedDaily
      ? `Daily message limit reached (${definition.dailyMessages}). It resets at midnight local server time.`
      : blockedMonthly
        ? `Monthly message limit reached (${definition.monthlyMessages}).`
        : undefined,
  };
}

export class QuotaExceededError extends Error {
  status = 402;
  code = "quota_exceeded";
  constructor(message: string) {
    super(message);
  }
}

/** Server-side allowance check — never trust a client-side counter. */
export async function assertQuota(
  userId: string,
  plan: PlanId,
  kind: UsageKind = "chat",
): Promise<QuotaSnapshot> {
  const shutdown = await getFlag("global_shutdown", false);
  if (shutdown === true) {
    const message = await getFlag<string>("shutdown_message", "DIVINE AI is temporarily paused for maintenance.");
    throw new QuotaExceededError(String(message));
  }
  const snapshot = await getQuotaSnapshot(userId, plan);
  if (kind === "chat" && snapshot.blocked) {
    throw new QuotaExceededError(snapshot.reason ?? "Usage limit reached.");
  }
  const definition = getPlan(plan);
  if (kind === "research" && snapshot.researchUsedToday >= definition.researchPerDay) {
    throw new QuotaExceededError(`Research limit reached for today (${definition.researchPerDay} on the ${plan} plan).`);
  }
  if (kind === "image" && snapshot.imagesUsedToday >= definition.imagesPerDay) {
    throw new QuotaExceededError(`Image generation limit reached for today (${definition.imagesPerDay} on the ${plan} plan).`);
  }
  return snapshot;
}

export async function recordUsage(input: {
  userId: string;
  kind: UsageKind;
  provider?: string | null;
  modelId?: string | null;
  conversationId?: string | null;
  promptTokens?: number;
  completionTokens?: number;
  status?: "ok" | "error" | "blocked";
  durationMs?: number;
  errorMessage?: string | null;
}) {
  const promptTokens = input.promptTokens ?? 0;
  const completionTokens = input.completionTokens ?? 0;
  await db
    .insert(usageEvents)
    .values({
      userId: input.userId,
      kind: input.kind,
      provider: input.provider ?? null,
      modelId: input.modelId ?? null,
      conversationId: input.conversationId ?? null,
      promptTokens,
      completionTokens,
      estimatedCostUsd: estimateCostUsd(input.modelId ?? null, promptTokens, completionTokens).toFixed(6),
      status: input.status ?? "ok",
      durationMs: input.durationMs ?? null,
      errorMessage: input.errorMessage ?? null,
    })
    .catch((error) => console.error("[usage] failed to record event", error instanceof Error ? error.message : error));
}

/* --------------------------- platform flags --------------------------- */

export async function getFlag<T>(key: string, fallback: T): Promise<T> {
  try {
    const rows = await db.select({ value: platformFlags.value }).from(platformFlags).where(eq(platformFlags.key, key)).limit(1);
    if (rows.length === 0) return fallback;
    return rows[0].value as T;
  } catch {
    return fallback;
  }
}

export async function setFlag(key: string, value: unknown, updatedBy?: string | null) {
  await db
    .insert(platformFlags)
    .values({ key, value: value as never, updatedBy: updatedBy ?? null })
    .onConflictDoUpdate({ target: platformFlags.key, set: { value: value as never, updatedBy: updatedBy ?? null, updatedAt: new Date() } });
}

export async function getAllFlags(): Promise<Record<string, unknown>> {
  const rows = await db.select().from(platformFlags);
  const out: Record<string, unknown> = {
    global_shutdown: false,
    shutdown_message: "DIVINE AI is temporarily paused for maintenance.",
    allow_signups: true,
    feature_research: true,
    feature_images: true,
    feature_documents: true,
    feature_voice: true,
    max_requests_per_minute: 60,
  };
  for (const row of rows) out[row.key] = row.value;
  return out;
}
