import { anthropicConfig, geminiConfig, openaiConfig, providers } from "@/lib/env";
import type { AiMode, ModelInfo } from "@/lib/types";

/**
 * Model registry — the single source of truth for what the server can actually run.
 *
 * A model is only listed when its provider credentials exist in the environment.
 * The UI never offers a model that cannot be served, and the engine never claims
 * a provider works when it does not.
 */
export function getModelRegistry(): ModelInfo[] {
  const models: ModelInfo[] = [];

  if (providers.openai) {
    const push = (id: string, label: string, tier: AiMode[], contextWindow: number, pricing: [number, number], vision = true) =>
      models.push({
        id,
        label,
        provider: "openai",
        tier,
        contextWindow,
        supportsTools: true,
        supportsVision: vision,
        supportsStreaming: true,
        pricing,
        configured: true,
      });
    push(openaiConfig.fastModel, `${openaiConfig.fastModel} · Fast`, ["fast", "creative"], 128_000, [0.15, 0.6]);
    push(openaiConfig.smartModel, `${openaiConfig.smartModel} · Smart`, ["smart", "research", "coding", "creative"], 128_000, [2.5, 10]);
    if (openaiConfig.chatModel !== openaiConfig.fastModel && openaiConfig.chatModel !== openaiConfig.smartModel) {
      push(openaiConfig.chatModel, `${openaiConfig.chatModel} · General`, ["fast", "smart", "coding", "creative"], 128_000, [2.5, 10]);
    }
  }

  if (providers.anthropic) {
    models.push(
      {
        id: anthropicConfig.fastModel,
        label: `${anthropicConfig.fastModel} · Fast`,
        provider: "anthropic",
        tier: ["fast", "creative"],
        contextWindow: 200_000,
        supportsTools: true,
        supportsVision: true,
        supportsStreaming: true,
        pricing: [1, 5],
        configured: true,
      },
      {
        id: anthropicConfig.smartModel,
        label: `${anthropicConfig.smartModel} · Smart`,
        provider: "anthropic",
        tier: ["smart", "research", "coding", "creative"],
        contextWindow: 200_000,
        supportsTools: true,
        supportsVision: true,
        supportsStreaming: true,
        pricing: [3, 15],
        configured: true,
      },
    );
  }

  if (providers.gemini) {
    models.push(
      {
        id: geminiConfig.fastModel,
        label: `${geminiConfig.fastModel} · Fast`,
        provider: "gemini",
        tier: ["fast", "creative", "coding"],
        contextWindow: 1_000_000,
        supportsTools: true,
        supportsVision: true,
        supportsStreaming: true,
        pricing: [0.15, 0.6],
        configured: true,
      },
      {
        id: geminiConfig.smartModel,
        label: `${geminiConfig.smartModel} · Smart`,
        provider: "gemini",
        tier: ["smart", "research", "coding", "creative"],
        contextWindow: 1_000_000,
        supportsTools: true,
        supportsVision: true,
        supportsStreaming: true,
        pricing: [1.25, 10],
        configured: true,
      },
    );
  }

  // De-duplicate by model id, keeping the richest capability set.
  const unique = new Map<string, ModelInfo>();
  for (const model of models) {
    const existing = unique.get(model.id);
    if (!existing) unique.set(model.id, model);
    else existing.tier = [...new Set([...existing.tier, ...model.tier])];
  }
  return [...unique.values()];
}

export function getAvailableModels(): ModelInfo[] {
  return getModelRegistry();
}

export function findModel(modelId?: string | null): ModelInfo | undefined {
  if (!modelId) return undefined;
  return getModelRegistry().find((model) => model.id === modelId);
}

export function modelsForMode(mode: AiMode): ModelInfo[] {
  return getModelRegistry().filter((model) => model.tier.includes(mode));
}

export interface RouteDecision {
  model?: ModelInfo;
  reason?: string;
}

/**
 * Model router: picks a real, configured model for a mode.
 * Preference order: explicit user choice (if valid for the mode) → plan default.
 */
export function routeModel(input: { mode: AiMode; requestedModelId?: string | null; allowAdvanced: boolean }): RouteDecision {
  const registry = getModelRegistry();
  if (registry.length === 0) {
    return {
      reason:
        "No AI provider is configured on this server. Add OPENAI_API_KEY, ANTHROPIC_API_KEY, or GEMINI_API_KEY to the environment to enable chat.",
    };
  }
  const forMode = registry.filter((model) => model.tier.includes(input.mode));
  const pool = forMode.length ? forMode : registry;

  if (input.requestedModelId) {
    const requested = pool.find((model) => model.id === input.requestedModelId);
    if (requested) {
      if (input.allowAdvanced || !isAdvanced(requested)) return { model: requested };
    }
  }
  // Prefer the cheapest capable model for the free tier, the strongest for paid tiers.
  const sorted = [...pool].sort((a, b) => (input.allowAdvanced ? b.pricing[1] - a.pricing[1] : a.pricing[1] - b.pricing[1]));
  return { model: sorted[0] };
}

/** Advanced = premium pricing tier; gated for the free plan. */
export function isAdvanced(model: ModelInfo): boolean {
  return model.pricing[1] >= 8;
}

export function defaultModelForMode(mode: AiMode): ModelInfo | undefined {
  return routeModel({ mode, allowAdvanced: true }).model;
}
