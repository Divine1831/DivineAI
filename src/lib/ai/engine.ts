
import { anthropicProvider } from "./providers/anthropic";
import { geminiProvider } from "./providers/gemini";
import { openaiProvider } from "./providers/openai";
import { ProviderError, type ProviderAdapter } from "./providers/types";
import { executeTool, type Tool, type ToolContext } from "./tools";
import { limitsConfig } from "@/lib/env";
import type {
  ChatMessage,
  Citation,
  ModelInfo,
  ToolCall,
} from "@/lib/types";

export const PROVIDERS: Record<string, ProviderAdapter> = {
  openai: openaiProvider,
  anthropic: anthropicProvider,
  gemini: geminiProvider,
};

export function getProvider(id: string): ProviderAdapter {
  const provider = PROVIDERS[id];

  if (!provider) {
    throw new ProviderError(
      `Unsupported provider "${id}".`,
      500,
      "provider_unknown"
    );
  }

  if (!provider.isConfigured()) {
    throw new ProviderError(
      `${provider.label} is not configured on this server. Add the matching API key to the environment to enable it.`,
      503,
      "provider_not_configured"
    );
  }

  return provider;
}

export type EngineEvent =
  | { type: "delta"; text: string }
  | { type: "status"; text: string; tool?: string }
  | {
      type: "tool";
      tool: string;
      status: "running" | "ok" | "error";
      input?: unknown;
      output?: string;
    }
  | { type: "citations"; citations: Citation[] }
  | {
      type: "usage";
      promptTokens: number;
      completionTokens: number;
    };

export interface TurnInput {
  systemPrompt: string;
  history: ChatMessage[];
  model: ModelInfo;
  tools?: Tool[];
  toolContext: ToolContext;
  temperature?: number;
  maxTokens?: number;
  signal?: AbortSignal;
  onEvent?: (event: EngineEvent) => void;
}

export interface TurnResult {
  text: string;
  toolCalls: {
    tool: string;
    status: string;
    input: unknown;
    output: string;
  }[];
  citations: Citation[];
  promptTokens: number;
  completionTokens: number;
  finishReason: string;
  modelId: string;
  provider: string;
  aborted: boolean;
}

/**
 * Keep only recent messages within the configured context budget.
 * The system prompt is added separately and is never removed.
 */
function optimizeHistory(history: ChatMessage[]): ChatMessage[] {
  const maxMessages = Math.max(1, limitsConfig.contextMessages);
  const maxCharacters = Math.max(1000, limitsConfig.contextCharBudget);

  const selected: ChatMessage[] = [];
  let characters = 0;

  for (let i = history.length - 1; i >= 0; i--) {
    const message = history[i];

    const messageCharacters =
      message.content.length +
      (message.images?.length ?? 0) * 1000;

    if (
      selected.length >= maxMessages ||
      characters + messageCharacters > maxCharacters
    ) {
      // Always allow the latest message.
      if (selected.length === 0) {
        selected.unshift(message);
      }
      break;
    }

    selected.unshift(message);
    characters += messageCharacters;
  }

  return selected;
}

function isAborted(signal?: AbortSignal): boolean {
  return Boolean(signal?.aborted);
}

/**
 * Streaming manager + tool-calling loop.
 */
export async function runTurn(input: TurnInput): Promise<TurnResult> {
  const provider = getProvider(input.model.provider);

  const history = optimizeHistory(input.history);

  const messages: ChatMessage[] = [
    { role: "system", content: input.systemPrompt },
    ...history,
  ];

  const citations: Citation[] = [];
  const toolLog: TurnResult["toolCalls"] = [];

  let text = "";
  let promptTokens = 0;
  let completionTokens = 0;
  let finishReason = "stop";
  let aborted = false;

  const tools = (input.tools ?? []).filter(
    (tool) => tool.available(input.toolContext).ok
  );

  const maxRounds = Math.max(0, limitsConfig.maxToolRounds);

  for (let round = 0; round <= maxRounds; round++) {
    if (isAborted(input.signal)) {
      aborted = true;
      break;
    }

    const result = await provider.stream({
      model: input.model,
      messages,
      tools:
        tools.length > 0 && round < maxRounds
          ? tools.map((tool) => tool.definition)
          : undefined,
      temperature: input.temperature,
      maxTokens: input.maxTokens ?? limitsConfig.maxOutputTokens,
      signal: input.signal,
      onEvent: (event) => {
        if (event.type === "text") {
          input.onEvent?.({
            type: "delta",
            text: event.text,
          });
        }
      },
    });

    text += result.text;
    promptTokens += result.promptTokens;
    completionTokens += result.completionTokens;
    finishReason = result.finishReason;

    if (isAborted(input.signal)) {
      aborted = true;
      break;
    }

    if (!result.toolCalls.length) {
      break;
    }

    messages.push({
      role: "assistant",
      content: result.text,
      toolCalls: result.toolCalls,
    });

    for (const call of result.toolCalls) {
      if (isAborted(input.signal)) {
        aborted = true;
        break;
      }

      input.onEvent?.({
        type: "status",
        text: `Using ${humanizeTool(call.name)}…`,
        tool: call.name,
      });

      input.onEvent?.({
        type: "tool",
        tool: call.name,
        status: "running",
        input: call.arguments,
      });

      const { outcome, status, error } = await executeTool(
        call.name,
        call.arguments,
        input.toolContext
      );

      if (outcome.citations?.length) {
        for (const citation of outcome.citations) {
          if (
            !citations.some(
              (existing) => existing.url === citation.url
            )
          ) {
            citations.push(citation);
          }
        }

        input.onEvent?.({
          type: "citations",
          citations: [...citations],
        });
      }

      input.onEvent?.({
        type: "tool",
        tool: call.name,
        status: status === "ok" ? "ok" : "error",
        input: call.arguments,
        output: error ?? outcome.output.slice(0, 400),
      });

      toolLog.push({
        tool: call.name,
        status,
        input: call.arguments,
        output: (error ?? outcome.output).slice(0, 1000),
      });

      messages.push({
        role: "tool",
        name: call.name,
        toolCallId: call.id,
        content: outcome.output,
      });
    }

    if (aborted) break;
  }

  if (citations.length) {
    text = appendCitationList(text, citations);
  }

  input.onEvent?.({
    type: "usage",
    promptTokens,
    completionTokens,
  });

  return {
    text: text.trim(),
    toolCalls: toolLog,
    citations,
    promptTokens,
    completionTokens,
    finishReason,
    modelId: input.model.id,
    provider: provider.id,
    aborted,
  };
}

/**
 * Non-streaming completion used by document analysis, titles and tools.
 */
export async function complete(input: {
  systemPrompt: string;
  userMessage: string;
  model: ModelInfo;
  temperature?: number;
  maxTokens?: number;
  signal?: AbortSignal;
}): Promise<{
  text: string;
  promptTokens: number;
  completionTokens: number;
  provider: string;
  modelId: string;
}> {
  const provider = getProvider(input.model.provider);

  const result = await provider.stream({
    model: input.model,
    messages: [
      { role: "system", content: input.systemPrompt },
      { role: "user", content: input.userMessage },
    ],
    temperature: input.temperature ?? 0.4,
    maxTokens: input.maxTokens ?? limitsConfig.maxOutputTokens,
    signal: input.signal,
  });

  return {
    text: result.text.trim(),
    promptTokens: result.promptTokens,
    completionTokens: result.completionTokens,
    provider: provider.id,
    modelId: result.modelId,
  };
}

function appendCitationList(
  text: string,
  citations: Citation[]
): string {
  if (/\n##?\s*Sources\s*$/im.test(text)) {
    return text;
  }

  const list = citations
    .slice(0, 10)
    .map(
      (citation, index) =>
        `${index + 1}. [${citation.title}](${citation.url})${
          citation.publishedAt ? ` — ${citation.publishedAt}` : ""
        }`
    )
    .join("\n");

  return `${text.trim()}\n\n## Sources\n${list}`;
}

function humanizeTool(name: string): string {
  const labels: Record<string, string> = {
    calculator: "the calculator",
    web_search: "web search",
    save_memory: "memory",
  };

  return labels[name] ?? name;
}

export function assertProviderAvailable(model: ModelInfo) {
  getProvider(model.provider);
}

export function describeToolCalls(calls: ToolCall[]): string {
  return calls
    .map(
      (call) =>
        `${call.name}(${JSON.stringify(call.arguments)})`
    )
    .join(", ");
}
