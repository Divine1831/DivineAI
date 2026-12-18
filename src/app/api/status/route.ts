import { ok } from "@/lib/http";
import { configurationReport } from "@/lib/env";
import { getAvailableModels } from "@/lib/ai/registry";
import { isWebSearchConfigured } from "@/lib/ai/tools/web-search";
import { handleError } from "@/lib/http";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * GET /api/status — public capability report.
 *
 * Tells the truth about what this deployment can actually do right now, so the
 * UI can disable (and explain) features whose providers are not configured.
 */
export async function GET() {
  try {
    const report = configurationReport();
    const models = getAvailableModels();
    return ok({
      product: { name: "DIVINE AI", version: "1.0", tagline: "Intelligence Without Limits." },
      providers: report,
      capabilities: {
        chat: report.chat.anyConfigured,
        streaming: report.chat.anyConfigured,
        research: report.chat.anyConfigured && report.webSearch,
        coding: report.chat.anyConfigured,
        documents: report.chat.anyConfigured,
        imageGeneration: report.imageGeneration,
        vision: models.some((model) => model.supportsVision),
        voice: true,
        payments: report.payments,
      },
      models: models.map((model) => ({
        id: model.id,
        label: model.label,
        provider: model.provider,
        tier: model.tier,
        supportsTools: model.supportsTools,
        supportsVision: model.supportsVision,
        contextWindow: model.contextWindow,
      })),
      webSearchConfigured: isWebSearchConfigured(),
      missingConfiguration: report.missing,
    });
  } catch (error) {
    return handleError(error, "status");
  }
}
