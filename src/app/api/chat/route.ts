import { and, desc, eq } from "drizzle-orm";
import { db } from "@/db";
import { messages, conversations, projects } from "@/db/schema";
import { handleError } from "@/lib/http";
import { getOwnedConversation, getOwnedDocuments, insertMessage, touchConversation, audit } from "@/lib/data";
import { limitsConfig } from "@/lib/env";
import { buildSystemPrompt, MODE_INSTRUCTIONS, titlePrompt } from "@/lib/ai/prompts";
import { getAvailableModels, modelsForMode, routeModel } from "@/lib/ai/registry";
import { complete, runTurn, type EngineEvent } from "@/lib/ai/engine";
import { toolsForContext } from "@/lib/ai/tools";
import { retrieveRelevantMemories } from "@/lib/memory";
import { modeAllowed, getPlan } from "@/lib/plans";
import { enforceRateLimit } from "@/lib/security/rate-limit";
import { requireUser } from "@/lib/security/session";
import { chatSchema, parse } from "@/lib/security/validation";
import { stripControlTokens } from "@/lib/security/sanitize";
import { assertQuota, getFlag, recordUsage } from "@/lib/usage/quota";
import { deriveTitle, estimateTokens } from "@/lib/utils";
import type { AiMode, ChatMessage, Citation, PersonaId } from "@/lib/types";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 300;

/**
 * POST /api/chat — streams an assistant turn as Server-Sent Events.
 *
 * Every expensive step is gated server-side: authentication, per-user rate
 * limit, plan mode access, daily/monthly quota, global emergency shutdown and
 * provider availability. Nothing here is simulated — if no provider is
 * configured the client receives an accurate error event.
 */
export async function POST(request: Request) {
  let ctx;
  let assistantMessageId: string | null = null;
  try {
    ctx = await requireUser();
    enforceRateLimit(`chat:${ctx.userId}`, Number(await getFlag("max_requests_per_minute", 60)), 60_000);

    const body = parse(chatSchema, await request.json().catch(() => ({})));
    const conversation = await getOwnedConversation(ctx.userId, body.conversationId);
    const mode: AiMode = body.mode ?? (conversation.mode as AiMode);
    const persona: PersonaId = body.persona ?? (conversation.persona as PersonaId);

    if (!modeAllowed(ctx.user.plan, mode)) {
      throw Object.assign(new Error(`${MODE_INSTRUCTIONS[mode].label} is not available on the ${ctx.user.plan} plan.`), {
        status: 403,
        code: "plan_restricted",
      });
    }

    const kind = mode === "research" ? "research" : "chat";
    const quota = await assertQuota(ctx.userId, ctx.user.plan, kind);

    const route = routeModel({
      mode,
      requestedModelId: body.modelId ?? conversation.modelId ?? ctx.user.settings.preferredModelId,
      allowAdvanced: ctx.user.plan !== "free",
    });
    if (!route.model) {
      throw Object.assign(new Error(route.reason ?? "No AI provider is configured on this server."), {
        status: 503,
        code: "provider_not_configured",
      });
    }
    const model = route.model;

    // ----- history / branch handling -----
    const recent = await db
      .select()
      .from(messages)
      .where(and(eq(messages.conversationId, conversation.id), eq(messages.userId, ctx.userId)))
      .orderBy(desc(messages.createdAt))
      .limit(limitsConfig.contextMessages * 2);
    const chronological = recent.reverse().filter((row) => row.status !== "error");

    let history: ChatMessage[] = [];
    if (body.regenerate) {
      const lastAssistantIndex = [...chronological].reverse().findIndex((row) => row.role === "assistant");
      const cutoff = lastAssistantIndex === -1 ? chronological.length : chronological.length - 1 - lastAssistantIndex;
      history = buildHistory(chronological.slice(0, cutoff));
      if (history.length === 0 || history[history.length - 1].role !== "user") {
        throw Object.assign(new Error("There is no user message to regenerate."), { status: 400, code: "nothing_to_regenerate" });
      }
      await db.delete(messages).where(and(eq(messages.conversationId, conversation.id), eq(messages.role, "assistant"))).catch(() => undefined);
    } else {
      await insertMessage({
        conversationId: conversation.id,
        userId: ctx.userId,
        role: "user",
        content: stripControlTokens(body.message),
        mode,
        persona,
        attachments: (body.attachments ?? null) as never,
      });
      await touchConversation(conversation.id);
      history = buildHistory([...chronological, { role: "user", content: body.message } as never]);
    }

    // ----- documents, memories, project context -----
    const documents = body.documentIds?.length
      ? (await getOwnedDocuments(ctx.userId, body.documentIds))
          .filter((doc) => doc.textContent && doc.textContent.length > 0)
          .map((doc) => ({ name: doc.name, text: doc.textContent as string }))
      : [];

    const memories = ctx.user.memoryEnabled
      ? await retrieveRelevantMemories(ctx.userId, body.message, { limit: 6 }).catch(() => [])
      : [];

    const project = conversation.projectId
      ? await db
          .select({ name: projects.name, instructions: projects.instructions })
          .from(projects)
          .where(and(eq(projects.id, conversation.projectId), eq(projects.userId, ctx.userId)))
          .limit(1)
          .then((rows) => rows[0] ?? null)
      : null;

    const systemPrompt = buildSystemPrompt({ mode, persona, memories, project, documents });

    const assistantRow = await insertMessage({
      conversationId: conversation.id,
      userId: ctx.userId,
      role: "assistant",
      content: "",
      status: "streaming",
      mode,
      persona,
      modelId: model.id,
      provider: model.provider,
    });
    assistantMessageId = assistantRow.id;

    const tools = toolsForContext({ userId: ctx.userId, conversationId: conversation.id, plan: ctx.user.plan, mode });
    const encoder = new TextEncoder();
    const startedAt = Date.now();
    const userId = ctx.userId;
    const conversationId = conversation.id;
    const plan = ctx.user.plan;
    const autoTitle = ctx.user.settings.autoTitle && conversation.messageCount <= 1 && !body.regenerate;
    const userMessage = body.message;
    const temperature = clampTemperature(ctx.user.settings.temperature, mode);
    const abortSignal = request.signal;

    const stream = new ReadableStream<Uint8Array>({
      async start(controller) {
        const send = (event: string, data: unknown) => {
          try {
            controller.enqueue(encoder.encode(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`));
          } catch {
            /* client already disconnected */
          }
        };

        send("meta", {
          messageId: assistantMessageId,
          conversationId,
          model: { id: model.id, label: model.label, provider: model.provider },
          mode,
          persona,
          availableModels: (modelsForMode(mode).length ? modelsForMode(mode) : getAvailableModels()).map((m) => m.id),
          quota,
          tools: tools.map((tool) => tool.name),
        });

        let collected = "";
        let citations: Citation[] = [];
        try {
          const result = await runTurn({
            systemPrompt,
            history,
            model,
            tools,
            toolContext: { userId, conversationId, plan, mode, signal: abortSignal },
            temperature,
            maxTokens: limitsConfig.maxOutputTokens,
            signal: abortSignal,
            onEvent: (event: EngineEvent) => {
              if (event.type === "delta") {
                collected += event.text;
                send("delta", { text: event.text });
              } else if (event.type === "status") {
                send("status", { text: event.text, tool: event.tool });
              } else if (event.type === "tool") {
                send("tool", event);
              } else if (event.type === "citations") {
                citations = event.citations;
                send("citations", { citations });
              }
            },
          });

          collected = result.text || collected;
          citations = result.citations.length ? result.citations : citations;
          const status = result.aborted ? "stopped" : "complete";

          await db
            .update(messages)
            .set({
              content: collected,
              status,
              citations: citations.length ? (citations as never) : null,
              modelId: result.modelId,
              provider: result.provider,
              promptTokens: result.promptTokens || estimateTokens(systemPrompt),
              completionTokens: result.completionTokens || estimateTokens(collected),
            })
            .where(eq(messages.id, assistantMessageId!));

          await recordUsage({
            userId,
            kind,
            provider: result.provider,
            modelId: result.modelId,
            conversationId,
            promptTokens: result.promptTokens || estimateTokens(systemPrompt),
            completionTokens: result.completionTokens || estimateTokens(collected),
            status: "ok",
            durationMs: Date.now() - startedAt,
          });

          if (!body.regenerate) await touchConversation(conversationId);

          if (autoTitle && userMessage) {
            void generateTitle(conversationId, userMessage, model, userId);
          }

          send("done", {
            messageId: assistantMessageId,
            status,
            model: result.modelId,
            provider: result.provider,
            promptTokens: result.promptTokens,
            completionTokens: result.completionTokens,
            citations,
            toolCalls: result.toolCalls,
            durationMs: Date.now() - startedAt,
          });
        } catch (error) {
          const message = error instanceof Error ? error.message : "The model request failed.";
          const status = (error as { status?: number }).status ?? 502;
          const safe = message.length > 480 ? `${message.slice(0, 480)}…` : message;
          await db
            .update(messages)
            .set({ content: collected, status: "error", error: safe })
            .where(eq(messages.id, assistantMessageId!))
            .catch(() => undefined);
          await recordUsage({
            userId,
            kind,
            provider: model.provider,
            modelId: model.id,
            conversationId,
            status: "error",
            durationMs: Date.now() - startedAt,
            errorMessage: safe,
          });
          await audit({ userId, action: "chat.error", entity: "conversation", entityId: conversationId, meta: { status, model: model.id } });
          send("error", { error: safe, code: (error as { code?: string }).code ?? "provider_error", status });
        } finally {
          try {
            controller.close();
          } catch {
            /* already closed */
          }
        }
      },
      cancel() {
        if (assistantMessageId) {
          void db
            .update(messages)
            .set({ status: "stopped" })
            .where(and(eq(messages.id, assistantMessageId), eq(messages.status, "streaming")))
            .catch(() => undefined);
        }
      },
    });

    return new Response(stream, {
      headers: {
        "Content-Type": "text/event-stream; charset=utf-8",
        "Cache-Control": "no-cache, no-transform",
        Connection: "keep-alive",
        "X-Accel-Buffering": "no",
      },
    });
  } catch (error) {
    if (assistantMessageId) {
      await db
        .update(messages)
        .set({ status: "error", error: error instanceof Error ? error.message.slice(0, 400) : "Request failed." })
        .where(eq(messages.id, assistantMessageId))
        .catch(() => undefined);
    }
    return handleError(error, "chat");
  }
}

function buildHistory(rows: { role: string; content: string }[]): ChatMessage[] {
  const history = rows
    .filter((row) => row.role === "user" || row.role === "assistant")
    .map((row) => ({ role: row.role as "user" | "assistant", content: row.content }));

  // Trim from the oldest side to stay inside the context character budget.
  let total = history.reduce((sum, item) => sum + item.content.length, 0);
  while (total > limitsConfig.contextCharBudget && history.length > 2) {
    const removed = history.shift();
    if (!removed) break;
    total -= removed.content.length;
  }
  return history;
}

function clampTemperature(value: number, mode: AiMode): number {
  const fallback = MODE_INSTRUCTIONS[mode].defaultTemperature;
  if (!Number.isFinite(value)) return fallback;
  return Math.min(2, Math.max(0, mode === "coding" ? Math.min(value, 0.5) : value));
}

/** Generates a short conversation title asynchronously using a cheap model. */
async function generateTitle(conversationId: string, userMessage: string, model: { id: string }, userId: string) {
  try {
    const cheap = getAvailableModels().find((m) => m.provider === model.id.split("-")[0]) ?? getAvailableModels()[0];
    if (!cheap) return;
    const result = await complete({
      systemPrompt: "You generate very short conversation titles. Reply with the title only.",
      userMessage: titlePrompt(userMessage),
      model: cheap,
      temperature: 0.3,
      maxTokens: 24,
    });
    const title = result.text.replace(/^["'`]|["'`]$/g, "").trim().slice(0, 80) || deriveTitle(userMessage);
    await db
      .update(conversations)
      .set({ title, updatedAt: new Date() })
      .where(and(eq(conversations.id, conversationId), eq(conversations.userId, userId)));
  } catch (error) {
    await db
      .update(conversations)
      .set({ title: deriveTitle(userMessage) })
      .where(and(eq(conversations.id, conversationId), eq(conversations.userId, userId)))
      .catch(() => undefined);
    console.error("[chat] title generation failed", error instanceof Error ? error.message : error);
  }
}
