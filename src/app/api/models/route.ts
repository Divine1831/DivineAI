import { handleError, ok } from "@/lib/http";
import { getAvailableModels, modelsForMode, isAdvanced } from "@/lib/ai/registry";
import { MODE_INSTRUCTIONS, PERSONAS } from "@/lib/ai/prompts";
import { requireUser, getSessionUser } from "@/lib/security/session";
import { configurationReport } from "@/lib/env";
import type { AiMode } from "@/lib/types";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * GET /api/models — the models this server can actually run, grouped by mode.
 * Returns an empty list plus the missing configuration when no provider key
 * exists, so the UI can explain the situation instead of faking options.
 */
export async function GET() {
  try {
    const ctx = await getSessionUser();
    const plan = ctx?.user.plan ?? "free";
    const advancedAllowed = plan !== "free";
    const registry = getAvailableModels();
    const modes = (Object.keys(MODE_INSTRUCTIONS) as AiMode[]).map((mode) => ({
      id: mode,
      label: MODE_INSTRUCTIONS[mode].label,
      blurb: MODE_INSTRUCTIONS[mode].blurb,
      models: modelsForMode(mode).map((model) => ({
        id: model.id,
        label: model.label,
        provider: model.provider,
        contextWindow: model.contextWindow,
        supportsTools: model.supportsTools,
        supportsVision: model.supportsVision,
        advanced: isAdvanced(model),
        allowed: advancedAllowed || !isAdvanced(model),
      })),
    }));

    return ok({
      models: registry.map((model) => ({
        ...model,
        advanced: isAdvanced(model),
        allowed: advancedAllowed || !isAdvanced(model),
      })),
      modes,
      personas: Object.entries(PERSONAS).map(([id, value]) => ({ id, label: value.label, short: value.short, icon: value.icon })),
      plan,
      configuration: configurationReport(),
    });
  } catch (error) {
    return handleError(error, "models");
  }
}
