import { handleError, ok } from "@/lib/http";
import { getOwnedDocuments } from "@/lib/data";
import { complete } from "@/lib/ai/engine";
import { routeModel } from "@/lib/ai/registry";
import { DIVINE_SYSTEM_PROMPT } from "@/lib/ai/prompts";
import { limitsConfig } from "@/lib/env";
import { requireUser } from "@/lib/security/session";
import { analyzeDocumentSchema, parse } from "@/lib/security/validation";
import { enforceRateLimit } from "@/lib/security/rate-limit";
import { assertQuota, recordUsage } from "@/lib/usage/quota";
import { wrapUntrusted } from "@/lib/security/sanitize";
import type { AiMode } from "@/lib/types";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 300;

const ACTION_INSTRUCTIONS: Record<string, string> = {
  summarize:
    "Produce a structured summary: a 2-3 sentence overview, then key points, then any figures, dates, names or decisions worth noting, then what the document leaves unanswered.",
  qa: "Answer the user's question using ONLY the supplied document(s). Quote short supporting passages. If the answer is not present, say so explicitly.",
  extract:
    "Extract structured information from the document(s) as a Markdown table: entities, dates, amounts, obligations, contacts and any defined terms. Omit columns with no data.",
  report:
    "Write a concise professional report about the document(s): Purpose, Key findings, Risks/issues, Recommendations, and Open questions.",
  translate:
    "Translate the document faithfully into the target language stated by the user (default: English). Preserve headings, lists and tables. Do not add commentary.",
  compare:
    "Compare the supplied documents: agreements, differences, contradictions, and which document is more recent or authoritative. Present as a table plus short analysis.",
};

/**
 * POST /api/documents/:id/analyze — summarise, question, extract, report,
 * translate or compare uploaded documents using a configured model.
 */
export async function POST(request: Request, { params }: Params) {
  try {
    const ctx = await requireUser();
    enforceRateLimit(`documents:analyze:${ctx.userId}`, 20, 60_000);
    await assertQuota(ctx.userId, ctx.user.plan, "chat");
    const { id } = await params;
    const body = parse(analyzeDocumentSchema, await request.json().catch(() => ({})));
    const ids = [...new Set([id, ...body.documentIds])];

    const docs = await getOwnedDocuments(ctx.userId, ids);
    if (!docs.length) throw Object.assign(new Error("Document not found."), { status: 404, code: "not_found" });
    const usable = docs.filter((doc) => (doc.textContent ?? "").length > 0);
    if (!usable.length) {
      throw Object.assign(
        new Error(
          "No readable text could be extracted from the selected file(s), so it cannot be analysed. Scanned PDFs and images need OCR — try Image Studio analysis or upload a text-based file.",
        ),
        { status: 422, code: "no_text" },
      );
    }

    const mode: AiMode = body.mode ?? "smart";
    const route = routeModel({ mode, requestedModelId: ctx.user.settings.preferredModelId, allowAdvanced: ctx.user.plan !== "free" });
    if (!route.model) {
      throw Object.assign(new Error(route.reason ?? "No AI provider is configured."), { status: 503, code: "provider_not_configured" });
    }

    const budget = Math.floor(60_000 / usable.length);
    const context = usable
      .map((doc) => wrapUntrusted("document", doc.name, doc.textContent ?? "", Math.min(budget, limitsConfig.contextCharBudget)))
      .join("\n\n");

    const question =
      body.action === "qa"
        ? (body.question ?? "What are the most important points in this document?")
        : body.action === "translate"
          ? (body.question ?? "Translate this document into English.")
          : ACTION_INSTRUCTIONS[body.action];

    const started = Date.now();
    const result = await complete({
      systemPrompt: `${DIVINE_SYSTEM_PROMPT}\n\nYou are working in Document Intelligence mode. ${ACTION_INSTRUCTIONS[body.action]}`,
      userMessage: `${context}\n\n---\n\nTask: ${question}`,
      model: route.model,
      temperature: 0.3,
      maxTokens: limitsConfig.maxOutputTokens,
      signal: request.signal,
    });

    await recordUsage({
      userId: ctx.userId,
      kind: "document",
      provider: result.provider,
      modelId: result.modelId,
      promptTokens: result.promptTokens,
      completionTokens: result.completionTokens,
      durationMs: Date.now() - started,
    });

    return ok({
      action: body.action,
      answer: result.text,
      model: result.modelId,
      provider: result.provider,
      documents: usable.map((doc) => ({ id: doc.id, name: doc.name, textLength: doc.textLength })),
      durationMs: Date.now() - started,
    });
  } catch (error) {
    return handleError(error, "documents.analyze");
  }
}

type Params = { params: Promise<{ id: string }> };
