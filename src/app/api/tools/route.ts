import { desc, eq } from "drizzle-orm";
import { db } from "@/db";
import { toolExecutions } from "@/db/schema";
import { handleError, ok } from "@/lib/http";
import { TOOL_REGISTRY, executeTool } from "@/lib/ai/tools";
import { enforceRateLimit } from "@/lib/security/rate-limit";
import { requireUser } from "@/lib/security/session";
import { parse, toolCallSchema } from "@/lib/security/validation";
import { assertQuota } from "@/lib/usage/quota";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * GET /api/tools — tools this deployment can really execute, with the reason
 * when one is unavailable (missing API key or plan restriction).
 */
export async function GET() {
  try {
    const ctx = await requireUser();
    const context = { userId: ctx.userId, plan: ctx.user.plan, mode: "smart" as const };
    return ok({
      tools: TOOL_REGISTRY.map((tool) => {
        const availability = tool.available(context);
        return {
          name: tool.name,
          description: tool.definition.description,
          parameters: tool.definition.parameters,
          available: availability.ok,
          reason: availability.reason ?? null,
        };
      }),
    });
  } catch (error) {
    return handleError(error, "tools.list");
  }
}

/** POST /api/tools — direct, user-initiated tool execution with full validation. */
export async function POST(request: Request) {
  try {
    const ctx = await requireUser();
    enforceRateLimit(`tools:${ctx.userId}`, 30, 60_000);
    await assertQuota(ctx.userId, ctx.user.plan, "tool");
    const input = parse(toolCallSchema, await request.json().catch(() => ({})));
    const context = { userId: ctx.userId, plan: ctx.user.plan, mode: "smart" as const, signal: request.signal };

    const started = Date.now();
    const { outcome, status, error } = await executeTool(input.tool, input.input as Record<string, unknown>, context);

    const history = await db
      .select()
      .from(toolExecutions)
      .where(eq(toolExecutions.userId, ctx.userId))
      .orderBy(desc(toolExecutions.createdAt))
      .limit(20);

    return ok({
      tool: input.tool,
      status,
      output: outcome.output,
      data: outcome.data ?? null,
      citations: outcome.citations ?? [],
      error: error ?? null,
      durationMs: Date.now() - started,
      history: history.map((row) => ({
        id: row.id,
        tool: row.tool,
        status: row.status,
        durationMs: row.durationMs,
        errorMessage: row.errorMessage,
        createdAt: row.createdAt.toISOString(),
      })),
    });
  } catch (error) {
    return handleError(error, "tools.execute");
  }
}
