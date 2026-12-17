import { and, desc, eq, ilike, or } from "drizzle-orm";
import { db } from "@/db";
import { memories } from "@/db/schema";
import { handleError, ok } from "@/lib/http";
import { audit, countMemories } from "@/lib/data";
import { MEMORY_CATEGORIES, containsSensitiveData } from "@/lib/memory";
import { enforceRateLimit } from "@/lib/security/rate-limit";
import { requireUser } from "@/lib/security/session";
import { memorySchema, parse } from "@/lib/security/validation";
import { getPlan } from "@/lib/plans";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const FREE_MEMORY_LIMIT = 20;

/** GET /api/memories?search=&category= — the caller's own memories only. */
export async function GET(request: Request) {
  try {
    const ctx = await requireUser();
    const url = new URL(request.url);
    const search = url.searchParams.get("search")?.trim();
    const category = url.searchParams.get("category");

    const conditions = [eq(memories.userId, ctx.userId)];
    if (category && category !== "all") conditions.push(eq(memories.category, category));
    if (search) conditions.push(or(ilike(memories.title, `%${search}%`), ilike(memories.content, `%${search}%`))!);

    const rows = await db
      .select()
      .from(memories)
      .where(and(...conditions))
      .orderBy(desc(memories.updatedAt))
      .limit(300);

    return ok({
      memories: rows.map((row) => ({
        id: row.id,
        title: row.title,
        content: row.content,
        category: row.category,
        source: row.source,
        enabled: row.enabled,
        useCount: row.useCount,
        lastUsedAt: row.lastUsedAt?.toISOString() ?? null,
        createdAt: row.createdAt.toISOString(),
        updatedAt: row.updatedAt.toISOString(),
      })),
      categories: MEMORY_CATEGORIES,
      memoryEnabled: ctx.user.memoryEnabled,
      total: await countMemories(ctx.userId),
    });
  } catch (error) {
    return handleError(error, "memories.list");
  }
}

/** POST /api/memories — save a memory (never silently; always an explicit user action). */
export async function POST(request: Request) {
  try {
    const ctx = await requireUser();
    enforceRateLimit(`memories:${ctx.userId}`, 30, 60_000);
    const input = parse(memorySchema, await request.json().catch(() => ({})));

    if (containsSensitiveData(input.content) || containsSensitiveData(input.title)) {
      throw Object.assign(
        new Error("Memory rejected: never store passwords, API keys, tokens, card numbers or other secrets."),
        { status: 400, code: "sensitive_data" },
      );
    }
    const plan = getPlan(ctx.user.plan);
    if (ctx.user.plan === "free") {
      const total = await countMemories(ctx.userId);
      if (total >= FREE_MEMORY_LIMIT) {
        throw Object.assign(new Error(`The ${plan.name} plan stores up to ${FREE_MEMORY_LIMIT} memories. Delete one or upgrade.`), {
          status: 403,
          code: "plan_limit",
        });
      }
    }

    const rows = await db
      .insert(memories)
      .values({ userId: ctx.userId, ...input, enabled: input.enabled ?? true, source: "user" })
      .onConflictDoUpdate({
        target: [memories.userId, memories.title],
        set: { content: input.content, category: input.category, enabled: input.enabled ?? true, updatedAt: new Date() },
      })
      .returning();
    await audit({ userId: ctx.userId, action: "memory.created", entity: "memory", entityId: rows[0].id });

    return ok({
      memory: {
        id: rows[0].id,
        title: rows[0].title,
        content: rows[0].content,
        category: rows[0].category,
        enabled: rows[0].enabled,
        source: rows[0].source,
        useCount: rows[0].useCount,
        createdAt: rows[0].createdAt.toISOString(),
        updatedAt: rows[0].updatedAt.toISOString(),
      },
    });
  } catch (error) {
    return handleError(error, "memories.create");
  }
}
