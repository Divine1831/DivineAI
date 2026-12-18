import { anthropicConfig, limitsConfig } from "@/lib/env";
import type { ChatMessage, ToolDefinition } from "@/lib/types";
import {
  accumulateToolCalls,
  finalizeToolCalls,
  mapProviderFailure,
  ProviderError,
  readSse,
  withTimeout,
  type ProviderAdapter,
  type ProviderResult,
  type StreamOptions,
} from "./types";

interface AnthropicBlock {
  type: string;
  text?: string;
  id?: string;
  name?: string;
  input?: unknown;
  tool_use_id?: string;
  content?: string;
  source?: { type: string; media_type: string; data: string };
}

function splitMessages(messages: ChatMessage[]) {
  const system: string[] = [];
  const out: { role: "user" | "assistant"; content: string | AnthropicBlock[] }[] = [];

  for (const message of messages) {
    if (message.role === "system") {
      system.push(message.content);
      continue;
    }
    if (message.role === "tool") {
      out.push({
        role: "user",
        content: [{ type: "tool_result", tool_use_id: message.toolCallId ?? "", content: message.content } as AnthropicBlock],
      });
      continue;
    }
    if (message.role === "assistant") {
      const blocks: AnthropicBlock[] = [];
      if (message.content) blocks.push({ type: "text", text: message.content });
      for (const call of message.toolCalls ?? []) {
        blocks.push({ type: "tool_use", id: call.id, name: call.name, input: call.arguments });
      }
      out.push({ role: "assistant", content: blocks.length ? blocks : [{ type: "text", text: message.content }] });
      continue;
    }
    if (message.images?.length) {
      const blocks: AnthropicBlock[] = [];
      if (message.content) blocks.push({ type: "text", text: message.content });
      for (const image of message.images) {
        blocks.push({ type: "image", source: { type: "base64", media_type: image.mimeType, data: image.base64 } } as AnthropicBlock);
      }
      out.push({ role: "user", content: blocks });
      continue;
    }
    out.push({ role: "user", content: message.content });
  }

  // Anthropic requires strictly alternating roles starting with `user`; merge neighbours.
  const merged: typeof out = [];
  for (const item of out) {
    const last = merged[merged.length - 1];
    if (last && last.role === item.role) {
      const left = typeof last.content === "string" ? [{ type: "text", text: last.content } as AnthropicBlock] : last.content;
      const right = typeof item.content === "string" ? [{ type: "text", text: item.content } as AnthropicBlock] : item.content;
      last.content = [...left, ...right];
    } else {
      merged.push({ ...item });
    }
  }
  return { system: system.join("\n\n"), messages: merged };
}

function toAnthropicTools(tools?: ToolDefinition[]) {
  if (!tools?.length) return undefined;
  return tools.map((tool) => ({ name: tool.name, description: tool.description, input_schema: tool.parameters }));
}

export const anthropicProvider: ProviderAdapter = {
  id: "anthropic",
  label: "Anthropic",
  isConfigured: () => Boolean(anthropicConfig.apiKey),

  async stream(options: StreamOptions): Promise<ProviderResult> {
    if (!anthropicConfig.apiKey) {
      throw new ProviderError("Anthropic is not configured on this server (ANTHROPIC_API_KEY is missing).", 503, "provider_not_configured");
    }
    const { signal, clear } = withTimeout(options.signal, options.timeoutMs ?? limitsConfig.requestTimeoutMs);
    const { system, messages } = splitMessages(options.messages);
    const toolRegistry = new Map<number, { id: string; name: string; args: string }>();
    let text = "";
    let promptTokens = 0;
    let completionTokens = 0;
    let finishReason = "end_turn";

    try {
      const response = await fetch(`${anthropicConfig.baseUrl.replace(/\/$/, "")}/messages`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-api-key": anthropicConfig.apiKey,
          "anthropic-version": "2023-06-01",
        },
        signal,
        body: JSON.stringify({
          model: options.model.id,
          stream: true,
          system: system || undefined,
          messages,
          tools: toAnthropicTools(options.tools),
          temperature: options.temperature ?? 0.7,
          max_tokens: options.maxTokens ?? limitsConfig.maxOutputTokens,
        }),
      });

      if (!response.ok) {
        throw mapProviderFailure("Anthropic", response.status, (await response.text()).slice(0, 600));
      }

      let blockIndex = -1;
      await readSse(response, (payload) => {
        const event = JSON.parse(payload) as {
          type: string;
          index?: number;
          content_block?: AnthropicBlock;
          delta?: { type?: string; text?: string; partial_json?: string; stop_reason?: string };
          message?: { usage?: { input_tokens?: number; output_tokens?: number } };
          usage?: { output_tokens?: number; input_tokens?: number };
        };
        switch (event.type) {
          case "message_start":
            promptTokens = event.message?.usage?.input_tokens ?? 0;
            break;
          case "content_block_start":
            blockIndex = event.index ?? 0;
            if (event.content_block?.type === "tool_use") {
              accumulateToolCalls(toolRegistry, blockIndex, { id: event.content_block.id, name: event.content_block.name });
            }
            break;
          case "content_block_delta": {
            const index = event.index ?? blockIndex;
            if (event.delta?.type === "text_delta" && event.delta.text) {
              text += event.delta.text;
              options.onEvent?.({ type: "text", text: event.delta.text });
            } else if (event.delta?.type === "input_json_delta" && event.delta.partial_json) {
              accumulateToolCalls(toolRegistry, index, { arguments: event.delta.partial_json });
            }
            break;
          }
          case "message_delta":
            if (event.usage?.output_tokens) completionTokens = event.usage.output_tokens;
            if (event.delta?.stop_reason) finishReason = event.delta.stop_reason;
            break;
          default:
            break;
        }
      });
    } catch (error) {
      if (error instanceof ProviderError) throw error;
      if ((error as Error)?.name === "AbortError") throw error;
      throw new ProviderError(`Could not reach Anthropic: ${(error as Error).message}`, 502, "provider_network_error");
    } finally {
      clear();
    }

    const toolCalls = finalizeToolCalls(toolRegistry);
    for (const call of toolCalls) options.onEvent?.({ type: "tool_call", toolCall: call });
    options.onEvent?.({ type: "usage", promptTokens, completionTokens });
    options.onEvent?.({ type: "finish", reason: finishReason });

    return { text, toolCalls, promptTokens, completionTokens, finishReason, modelId: options.model.id, provider: "anthropic" };
  },
};
