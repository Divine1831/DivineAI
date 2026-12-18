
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
    this.name = "ProviderError";
    this.status = status;
    this.code = code;
  }
}

export function mapProviderFailure(
  provider: string,
  status: number,
  body: string,
): ProviderError {
  const lower = body.toLowerCase();

  if (status === 401 || status === 403) {
    return new ProviderError(
      `${provider} rejected the server API key. Check the credentials in your server environment.`,
      502,
      "provider_auth_error",
    );
  }

  if (status === 429) {
    if (
      lower.includes("quota") ||
      lower.includes("insufficient") ||
      lower.includes("credit") ||
      lower.includes("billing")
    ) {
      return new ProviderError(
        `${provider} has no remaining API credit or quota. Check your provider usage and billing.`,
        503,
        "provider_out_of_credits",
      );
    }

    return new ProviderError(
      `${provider} rate limit reached. Try again shortly.`,
      429,
      "provider_rate_limited",
    );
  }

  if (status === 404) {
    return new ProviderError(
      `${provider} could not find the configured model or API endpoint. Check the model ID and API configuration.`,
      502,
      "model_unavailable",
    );
  }

  if (status === 400) {
    const snippet = body.slice(0, 280).replace(/\s+/g, " ");

    return new ProviderError(
      `${provider} rejected the request: ${snippet}`,
      502,
      "provider_bad_request",
    );
  }

  if (status >= 500) {
    return new ProviderError(
      `${provider} is currently unavailable (HTTP ${status}). Please retry.`,
      503,
      "provider_unavailable",
    );
  }

  return new ProviderError(
    `${provider} returned an unexpected error (HTTP ${status}).`,
    502,
    "provider_error",
  );
}

/**
 * Reads an SSE or newline-delimited response stream.
 * Supports CRLF, multiple data lines, and a final event without a trailing newline.
 */
export async function readSse(
  response: Response,
  onData: (payload: string) => void,
): Promise<void> {
  if (!response.body) {
    throw new ProviderError(
      "Provider returned an empty response stream.",
      502,
      "empty_stream",
    );
  }

  const reader = response.body.getReader();
  const decoder = new TextDecoder();

  let buffer = "";
  let dataLines: string[] = [];

  const dispatch = () => {
    if (dataLines.length === 0) return;

    const payload = dataLines.join("\n").trim();
    dataLines = [];

    if (!payload || payload === "[DONE]") return;

    onData(payload);
  };

  const processLine = (line: string) => {
    const trimmed = line.trim();

    // Empty line marks the end of an SSE event.
    if (!trimmed) {
      dispatch();
      return;
    }

    // Ignore SSE comments and keep-alive messages.
    if (trimmed.startsWith(":")) return;

    // Standard SSE data field.
    if (trimmed.startsWith("data:")) {
      dataLines.push(trimmed.slice(5).trimStart());
      return;
    }

    // Support newline-delimited JSON responses.
    if (dataLines.length > 0) {
      dispatch();
    }

    if (trimmed !== "[DONE]") {
      onData(trimmed);
    }
  };

  try {
    while (true) {
      const { value, done } = await reader.read();

      if (done) break;

      buffer += decoder.decode(value, { stream: true });

      let newlineIndex = buffer.indexOf("\n");

      while (newlineIndex !== -1) {
        let line = buffer.slice(0, newlineIndex);
        buffer = buffer.slice(newlineIndex + 1);

        if (line.endsWith("\r")) {
          line = line.slice(0, -1);
        }

        processLine(line);
        newlineIndex = buffer.indexOf("\n");
      }
    }

    // Flush any remaining decoder content.
    buffer += decoder.decode();

    // Process the last line if it has no trailing newline.
    if (buffer.length > 0) {
      processLine(buffer);
    }

    // Dispatch the final event if the stream ended without a blank line.
    dispatch();
  } catch (error) {
    if (error instanceof ProviderError) throw error;

    throw new ProviderError(
      error instanceof Error
        ? `Streaming response failed: ${error.message}`
        : "Streaming response failed.",
      502,
      "provider_stream_error",
    );
  } finally {
    reader.releaseLock();
  }
}

export function withTimeout(
  signal: AbortSignal | undefined,
  timeoutMs: number,
): { signal: AbortSignal; clear: () => void } {
  const controller = new AbortController();

  const timer = setTimeout(() => {
    controller.abort(
      new ProviderError(
        "The model took too long to respond. Please retry.",
        504,
        "provider_timeout",
      ),
    );
  }, timeoutMs);

  const onAbort = () => controller.abort(signal?.reason);

  if (signal) {
    if (signal.aborted) {
      controller.abort(signal.reason);
    } else {
      signal.addEventListener("abort", onAbort, { once: true });
    }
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
  const entry = registry.get(index) ?? {
    id: "",
    name: "",
    args: "",
  };

  if (partial.id) entry.id = partial.id;
  if (partial.name) entry.name += partial.name;
  if (partial.arguments) entry.args += partial.arguments;

  registry.set(index, entry);
}

export function finalizeToolCalls(
  registry: Map<number, { id: string; name: string; args: string }>,
): ToolCall[] {
  const calls: ToolCall[] = [];

  for (const [, entry] of [...registry.entries()].sort(
    (a, b) => a[0] - b[0],
  )) {
    if (!entry.name) continue;

    let parsed: Record<string, unknown> = {};

    if (entry.args.trim()) {
      try {
        parsed = JSON.parse(entry.args) as Record<string, unknown>;
      } catch {
        parsed = { _raw: entry.args };
      }
    }

    calls.push({
      id: entry.id || `call_${crypto.randomUUID().slice(0, 8)}`,
      name: entry.name,
      arguments: parsed,
    });
  }

  return calls;
}
