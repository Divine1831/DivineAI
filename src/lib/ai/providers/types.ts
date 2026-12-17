import type { ChatMessage, ModelInfo, ToolCall, ToolDefinition } from "@/lib/types";

export type ProviderId = "openai" | "anthropic" | "gemini";

export type ProviderEvent =
  | { type: "text"; text: string }
  | { type: "tool_call"; toolCall: ToolCall }
  | { type: "usage"; promptTokens: number; completionTokens: number }
  | { type: "finish"; reason: string };

export interface ProviderResult {
  text: string;
  toolCalls: ToolCall[];
  promptTokens: number;
  completionTokens: number;
  finishReason: string;
  modelId: string;
  provider: ProviderId;
}

export interface StreamOptions {
  model: ModelInfo;
  messages: ChatMessage[];
  tools?: ToolDefinition[];
  temperature?: number;
  maxTokens?: number;
  signal?: AbortSignal;
  timeoutMs?: number;
  onEvent?: (event: ProviderEvent) => void;
}

export interface ImageGenerationOptions {
  prompt: string;
  size?: string;
  model?: string;
  signal?: AbortSignal;
  timeoutMs?: number;
}

export interface GeneratedImageResult {
  base64: string;
  mimeType: string;
  revisedPrompt?: string;
  modelId: string;
  provider: ProviderId;
}

export interface ProviderAdapter {
  id: ProviderId;
  label: string;
  isConfigured(): boolean;
  stream(options: StreamOptions): Promise<ProviderResult>;
  generateImage?(options: ImageGenerationOptions): Promise<GeneratedImageResult>;
}

/** Structured provider failure with an accurate, user-safe message. */
export class ProviderError extends Error {
  status: number;
  code: string;
  constructor(message: string, status = 502, code = "provider_error") {
    super(message);
    this.status = status;
    this.code = code;
  }
}

export function mapProviderFailure(provider: string, status: number, body: string): ProviderError {
  const lower = body.toLowerCase();
  if (status === 401 || status === 403) {
    return new ProviderError(
      `${provider} rejected the server API key (authentication failed). Update the ${provider.toUpperCase()} credentials in the server environment.`,
      502,
      "provider_auth_error",
    );
  }
  if (status === 429) {
    if (lower.includes("quota") || lower.includes("insufficient") || lower.includes("credit") || lower.includes("billing")) {
      return new ProviderError(
        `${provider} has no remaining API credit or quota. Add billing credit or configure another provider.`,
        503,
        "provider_out_of_credits",
      );
    }
    return new ProviderError(`${provider} rate limit reached. Try again shortly or switch model mode.`, 429, "provider_rate_limited");
  }
  if (status === 404) {
    return new ProviderError(
      `${provider} does not recognise the configured model. Check the model id in the server environment variables.`,
      502,
      "model_unavailable",
    );
  }
  if (status === 400) {
    const snippet = body.slice(0, 280).replace(/\s+/g, " ");
    return new ProviderError(`${provider} rejected the request: ${snippet}`, 502, "provider_bad_request");
  }
  if (status >= 500) {
    return new ProviderError(`${provider} is currently unavailable (HTTP ${status}). Please retry.`, 503, "provider_unavailable");
  }
  return new ProviderError(`${provider} returned an unexpected error (HTTP ${status}).`, 502, "provider_error");
}

/** Reads an SSE (or chunked JSON) response body and invokes `onData` per event payload. */
export async function readSse(response: Response, onData: (payload: string) => void): Promise<void> {
  if (!response.body) throw new ProviderError("Provider returned an empty response stream.", 502);
  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  while (true) {
    const { value, done } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    let separator = buffer.indexOf("\n");
    while (separator !== -1) {
      const rawLine = buffer.slice(0, separator).trim();
      buffer = buffer.slice(separator + 1);
      separator = buffer.indexOf("\n");
      if (!rawLine || rawLine.startsWith(":")) continue;
      const payload = rawLine.startsWith("data:") ? rawLine.slice(5).trim() : rawLine;
      if (!payload || payload === "[DONE]") continue;
      try {
        onData(payload);
      } catch (error) {
        // A malformed chunk must not kill an otherwise healthy stream.
        console.error("[provider] failed to parse stream chunk", error instanceof Error ? error.message : error);
      }
    }
  }
}

export function withTimeout(signal: AbortSignal | undefined, timeoutMs: number): { signal: AbortSignal; clear: () => void } {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(new ProviderError("The model took too long to respond. Please retry.", 504, "provider_timeout")), timeoutMs);
  const onAbort = () => controller.abort(signal?.reason);
  if (signal) {
    if (signal.aborted) controller.abort(signal.reason);
    else signal.addEventListener("abort", onAbort, { once: true });
  }
  return {
    signal: controller.signal,
    clear: () => {
      clearTimeout(timer);
      signal?.removeEventListener("abort", onAbort);
    },
  };
}

export function accumulateToolCalls(
  registry: Map<number, { id: string; name: string; args: string }>,
  index: number,
  partial: { id?: string; name?: string; arguments?: string },
) {
  const entry = registry.get(index) ?? { id: "", name: "", args: "" };
  if (partial.id) entry.id = partial.id;
  if (partial.name) entry.name += partial.name;
  if (partial.arguments) entry.args += partial.arguments;
  registry.set(index, entry);
}

export function finalizeToolCalls(registry: Map<number, { id: string; name: string; args: string }>): ToolCall[] {
  const calls: ToolCall[] = [];
  for (const [, entry] of [...registry.entries()].sort((a, b) => a[0] - b[0])) {
    if (!entry.name) continue;
    let parsed: Record<string, unknown> = {};
    if (entry.args.trim()) {
      try {
        parsed = JSON.parse(entry.args) as Record<string, unknown>;
      } catch {
        parsed = { _raw: entry.args };
      }
    }
    calls.push({ id: entry.id || `call_${crypto.randomUUID().slice(0, 8)}`, name: entry.name, arguments: parsed });
  }
  return calls;
}
