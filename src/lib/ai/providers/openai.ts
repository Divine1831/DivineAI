import { openaiConfig, limitsConfig } from "@/lib/env";
import type { ChatMessage, ToolDefinition } from "@/lib/types";
import {
  accumulateToolCalls,
  finalizeToolCalls,
  mapProviderFailure,
  ProviderError,
  readSse,
  withTimeout,
  type ImageGenerationOptions,
  type GeneratedImageResult,
  type ProviderAdapter,
  type ProviderResult,
  type StreamOptions,
} from "./types";

function toOpenAiMessages(messages: ChatMessage[]) {
  return messages.map((message) => {
    if (message.role === "tool") {
      return { role: "tool" as const, tool_call_id: message.toolCallId ?? "", content: message.content };
    }
    if (message.role === "assistant" && message.toolCalls?.length) {
      return {
        role: "assistant" as const,
        content: message.content || null,
        tool_calls: message.toolCalls.map((call) => ({
          id: call.id,
          type: "function" as const,
          function: { name: call.name, arguments: JSON.stringify(call.arguments ?? {}) },
        })),
      };
    }
    if (message.role === "user" && message.images?.length) {
      return {
        role: "user" as const,
        content: [
          { type: "text" as const, text: message.content },
          ...message.images.map((image) => ({
            type: "image_url" as const,
            image_url: { url: `data:${image.mimeType};base64,${image.base64}` },
          })),
        ],
      };
    }
    return { role: message.role as "system" | "user" | "assistant", content: message.content };
  });
}

function toOpenAiTools(tools?: ToolDefinition[]) {
  if (!tools?.length) return undefined;
  return tools.map((tool) => ({
    type: "function" as const,
    function: { name: tool.name, description: tool.description, parameters: tool.parameters },
  }));
}

export const openaiProvider: ProviderAdapter = {
  id: "openai",
  label: "OpenAI",
  isConfigured: () => Boolean(openaiConfig.apiKey),

  async stream(options: StreamOptions): Promise<ProviderResult> {
    if (!openaiConfig.apiKey) {
      throw new ProviderError("OpenAI is not configured on this server (OPENAI_API_KEY is missing).", 503, "provider_not_configured");
    }
    const { signal, clear } = withTimeout(options.signal, options.timeoutMs ?? limitsConfig.requestTimeoutMs);
    const toolRegistry = new Map<number, { id: string; name: string; args: string }>();
    let text = "";
    let promptTokens = 0;
    let completionTokens = 0;
    let finishReason = "stop";

    try {
      const response = await fetch(`${openaiConfig.baseUrl.replace(/\/$/, "")}/chat/completions`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${openaiConfig.apiKey}`,
        },
        signal,
        body: JSON.stringify({
          model: options.model.id,
          stream: true,
          stream_options: { include_usage: true },
          temperature: options.temperature ?? 0.7,
          max_tokens: options.maxTokens ?? limitsConfig.maxOutputTokens,
          messages: toOpenAiMessages(options.messages),
          tools: toOpenAiTools(options.tools),
          tool_choice: options.tools?.length ? "auto" : undefined,
        }),
      });

      if (!response.ok) {
        throw mapProviderFailure("OpenAI", response.status, (await response.text()).slice(0, 600));
      }

      await readSse(response, (payload) => {
        const chunk = JSON.parse(payload) as {
          choices?: { delta?: { content?: string | null; tool_calls?: { index?: number; id?: string; function?: { name?: string; arguments?: string } }[] }; finish_reason?: string | null }[];
          usage?: { prompt_tokens?: number; completion_tokens?: number };
        };
        const choice = chunk.choices?.[0];
        const delta = choice?.delta;
        if (delta?.content) {
          text += delta.content;
          options.onEvent?.({ type: "text", text: delta.content });
        }
        for (const call of delta?.tool_calls ?? []) {
          accumulateToolCalls(toolRegistry, call.index ?? 0, {
            id: call.id,
            name: call.function?.name,
            arguments: call.function?.arguments,
          });
        }
        if (choice?.finish_reason) finishReason = choice.finish_reason;
        if (chunk.usage) {
          promptTokens = chunk.usage.prompt_tokens ?? promptTokens;
          completionTokens = chunk.usage.completion_tokens ?? completionTokens;
        }
      });
    } catch (error) {
      if (error instanceof ProviderError) throw error;
      if ((error as Error)?.name === "AbortError") throw (error as Error);
      throw new ProviderError(`Could not reach OpenAI: ${(error as Error).message}`, 502, "provider_network_error");
    } finally {
      clear();
    }

    const toolCalls = finalizeToolCalls(toolRegistry);
    for (const call of toolCalls) options.onEvent?.({ type: "tool_call", toolCall: call });
    options.onEvent?.({ type: "usage", promptTokens, completionTokens });
    options.onEvent?.({ type: "finish", reason: finishReason });

    return {
      text,
      toolCalls,
      promptTokens,
      completionTokens,
      finishReason,
      modelId: options.model.id,
      provider: "openai",
    };
  },

  async generateImage(options: ImageGenerationOptions): Promise<GeneratedImageResult> {
    if (!openaiConfig.apiKey) {
      throw new ProviderError("Image generation is unavailable: OPENAI_API_KEY is not configured.", 503, "provider_not_configured");
    }
    const { signal, clear } = withTimeout(options.signal, options.timeoutMs ?? 180_000);
    try {
      const response = await fetch(`${openaiConfig.baseUrl.replace(/\/$/, "")}/images/generations`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${openaiConfig.apiKey}` },
        signal,
        body: JSON.stringify({
          model: options.model ?? openaiConfig.imageModel,
          prompt: options.prompt,
          n: 1,
          size: options.size ?? "1024x1024",
        }),
      });
      if (!response.ok) throw mapProviderFailure("OpenAI Images", response.status, (await response.text()).slice(0, 600));
      const data = (await response.json()) as { data?: { b64_json?: string; url?: string; revised_prompt?: string }[] };
      const first = data.data?.[0];
      if (!first) throw new ProviderError("OpenAI returned no image data.", 502, "provider_empty_response");
      let base64 = first.b64_json;
      if (!base64 && first.url) {
        const image = await fetch(first.url, { signal });
        if (!image.ok) throw new ProviderError("Failed to download the generated image.", 502, "provider_network_error");
        base64 = Buffer.from(await image.arrayBuffer()).toString("base64");
      }
      if (!base64) throw new ProviderError("OpenAI returned no image data.", 502, "provider_empty_response");
      return {
        base64,
        mimeType: "image/png",
        revisedPrompt: first.revised_prompt,
        modelId: options.model ?? openaiConfig.imageModel,
        provider: "openai",
      };
    } catch (error) {
      if (error instanceof ProviderError) throw error;
      throw new ProviderError(`Could not reach OpenAI Images: ${(error as Error).message}`, 502, "provider_network_error");
    } finally {
      clear();
    }
  },
};
