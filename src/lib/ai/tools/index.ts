import { db } from "@/db";
import { memories, toolExecutions } from "@/db/schema";
import { isWebSearchConfigured, webSearch, webSearchToolDefinition } from "./web-search";
import { calculatorToolDefinition, evaluateExpression } from "./calculator";
import { ProviderError } from "@/lib/ai/providers/types";
import { memorySchema } from "@/lib/security/validation";
import { safeProviderMessage, wrapUntrusted } from "@/lib/security/sanitize";
import type { AiMode, Citation, PlanId, ToolDefinition } from "@/lib/types";

export interface ToolContext {
  userId: string;
  conversationId?: string | null;
  plan: PlanId;
  mode: AiMode;
  signal?: AbortSignal;
}

export interface ToolOutcome {
  /** Text handed back to the model. */
  output: string;
  citations?: Citation[];
  /** Structured payload surfaced to the UI. */
  data?: unknown;
  visible?: boolean;
}

export interface Tool {
  name: string;
  definition: ToolDefinition;
  /** Tools are only offered to the model when they can actually run. */
  available(context: ToolContext): { ok: boolean; reason?: string };
  execute(input: Record<string, unknown>, context: ToolContext): Promise<ToolOutcome>;
}

/* ------------------------------- calculator ------------------------------- */

export const calculatorTool: Tool = {
  name: "calculator",
  definition: calculatorToolDefinition as unknown as ToolDefinition,
  available: () => ({ ok: true }),
  async execute(input) {
    const expression = String(input.expression ?? "");
    const result = evaluateExpression(expression);
    return {
      output: `${result.expression} = ${result.result}`,
      data: result,
    };
  },
};

/* ------------------------------- web_search ------------------------------- */

export const webSearchTool: Tool = {
  name: "web_search",
  definition: webSearchToolDefinition as unknown as ToolDefinition,
  available: (context) => {
    if (!isWebSearchConfigured()) {
      return { ok: false, reason: "Web search is not configured on this server (WEB_SEARCH_API_KEY missing)." };
    }
    if (context.plan === "free") {
      return { ok: false, reason: "Research tools are available on the Starter plan and above." };
    }
    return { ok: true };
  },
  async execute(input, context) {
    const query = String(input.query ?? "").trim();
    const maxResults = Math.min(10, Math.max(1, Number(input.maxResults ?? 5) || 5));
    const result = await webSearch(query, maxResults, context.signal);
    const citations = result.results.filter((item) => item.url);
    const body = citations
      .map((item, index) =>
        [
          `[${index + 1}] ${item.title}`,
          `URL: ${item.url}`,
          item.publishedAt ? `Published: ${item.publishedAt}` : "Published: unknown",
          item.snippet ? `Snippet: ${item.snippet.slice(0, 600)}` : "",
        ]
          .filter(Boolean)
          .join("\n"),
      )
      .join("\n\n");
    const wrapped = citations.length
      ? `${wrapUntrusted("web search results", query, body, 18_000)}\n\nUse ONLY the sources above. Cite them by number. If they do not answer the question, say so.`
      : `The search for "${query}" returned no results. State that clearly; do not invent sources.`;
    return {
      output: result.answer ? `Provider summary: ${result.answer}\n\n${wrapped}` : wrapped,
      citations,
      data: { query, provider: result.provider, count: citations.length, searchedAt: result.searchedAt },
    };
  },
};

/* ------------------------------ save_memory ------------------------------ */

export const saveMemoryTool: Tool = {
  name: "save_memory",
  definition: {
    name: "save_memory",
    description:
      "Store a durable fact about the user in their private long-term memory. Only call this when the user explicitly asks you to remember something, or states a stable preference they clearly want applied in future conversations. Never store secrets, passwords, API keys, health, financial or other sensitive personal data.",
    parameters: {
      type: "object",
      properties: {
        title: { type: "string", description: "Short label, max 200 characters." },
        content: { type: "string", description: "The fact or preference to remember, max 4000 characters." },
        category: {
          type: "string",
          enum: ["preference", "project", "learning-goal", "instruction", "writing-style", "workflow"],
          description: "Memory category.",
        },
      },
      required: ["title", "content"],
    },
  },
  available: (context) => (context.plan === "free" ? { ok: true } : { ok: true }),
  async execute(input, context) {
    const parsed = memorySchema.safeParse({
      title: String(input.title ?? ""),
      content: String(input.content ?? ""),
      category: (input.category as string) ?? "preference",
    });
    if (!parsed.success) {
      return { output: `Memory not saved: ${parsed.error.issues[0]?.message ?? "invalid input"}` };
    }
    if (/(password|api[_ -]?key|secret|token|credit card|ssn)/i.test(parsed.data.content)) {
      return { output: "Memory not saved: sensitive credentials must never be stored in memory." };
    }
    await db
      .insert(memories)
      .values({ userId: context.userId, ...parsed.data, source: "ai" })
      .onConflictDoUpdate({
        target: [memories.userId, memories.title],
        set: { content: parsed.data.content, category: parsed.data.category, updatedAt: new Date() },
      })
      .catch((error) => {
        throw new ProviderError(`Could not save memory: ${safeProviderMessage((error as Error).message)}`, 500, "memory_write_failed");
      });
    return { output: `Saved to memory (${parsed.data.category}): ${parsed.data.title}`, data: parsed.data, visible: true };
  },
};

/* -------------------------------- registry -------------------------------- */

export const TOOL_REGISTRY: Tool[] = [calculatorTool, webSearchTool, saveMemoryTool];

export function toolsForContext(context: ToolContext): Tool[] {
  return TOOL_REGISTRY.filter((tool) => tool.available(context).ok);
}

export function findTool(name: string): Tool | undefined {
  return TOOL_REGISTRY.find((tool) => tool.name === name);
}

/**
 * Executes a tool with validation, permission checks, limits and audit logging.
 * Any failure is returned to the model as an honest error string — the model is
 * never allowed to believe an action succeeded when it did not.
 */
export async function executeTool(
  name: string,
  input: Record<string, unknown>,
  context: ToolContext,
): Promise<{ outcome: ToolOutcome; status: "ok" | "error"; error?: string }> {
  const started = Date.now();
  const tool = findTool(name);
  const persist = async (status: "ok" | "error", output: unknown, errorMessage?: string) => {
    await db
      .insert(toolExecutions)
      .values({
        userId: context.userId,
        conversationId: context.conversationId ?? null,
        tool: name,
        input: input as never,
        output: (typeof output === "string" ? { text: output.slice(0, 4000) } : output) as never,
        status,
        durationMs: Date.now() - started,
        errorMessage: errorMessage ?? null,
      })
      .catch(() => undefined);
  };

  if (!tool) {
    const message = `Unknown tool "${name}". Available tools: ${TOOL_REGISTRY.map((t) => t.name).join(", ")}.`;
    await persist("error", null, message);
    return { outcome: { output: message }, status: "error", error: message };
  }
  const availability = tool.available(context);
  if (!availability.ok) {
    const message = `Tool "${name}" is unavailable: ${availability.reason}`;
    await persist("error", null, message);
    return { outcome: { output: message }, status: "error", error: message };
  }
  try {
    const outcome = await tool.execute(input, context);
    await persist("ok", outcome.data ?? outcome.output.slice(0, 2000));
    return { outcome, status: "ok" };
  } catch (error) {
    const message = safeProviderMessage(error instanceof Error ? error.message : "Tool execution failed.");
    await persist("error", null, message);
    return { outcome: { output: `Tool "${name}" failed: ${message}` }, status: "error", error: message };
  }
}
