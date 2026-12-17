import { geminiConfig, imageProviderConfig, limitsConfig } from "@/lib/env";
import type { ChatMessage, ToolDefinition } from "@/lib/types";
import {
  mapProviderFailure,
  ProviderError,
  readSse,
  withTimeout,
  type GeneratedImageResult,
  type ImageGenerationOptions,
  type ProviderAdapter,
  type ProviderResult,
  type StreamOptions,
} from "./types";

type Part =
  | { text: string }
  | { functionCall: { name: string; args: Record<string, unknown> } }
  | { functionResponse: { name: string; response: Record<string, unknown> } }
  | { inlineData: { mimeType: string; data: string } };

function toGeminiMessages(messages: ChatMessage[]) {
  const system: string[] = [];
  const contents: { role: "user" | "model"; parts: Part[] }[] = [];

  for (const message of messages) {
    if (message.role === "system") {
      system.push(message.content);
      continue;
    }
    if (message.role === "tool") {
      contents.push({
        role: "user",
        parts: [{ functionResponse: { name: message.name ?? "tool", response: { result: message.content } } }],
      });
      continue;
    }
    const parts: Part[] = [];
    if (message.content) parts.push({ text: message.content });
    for (const image of message.images ?? []) parts.push({ inlineData: { mimeType: image.mimeType, data: image.base64 } });
    if (message.role === "assistant") {
      for (const call of message.toolCalls ?? []) parts.push({ functionCall: { name: call.name, args: call.arguments } });
      contents.push({ role: "model", parts: parts.length ? parts : [{ text: "" }] });
    } else {
      contents.push({ role: "user", parts: parts.length ? parts : [{ text: "" }] });
    }
  }
  return { systemInstruction: system.length ? { parts: [{ text: system.join("\n\n") }] } : undefined, contents };
}

/** Gemini's schema validator rejects a few OpenAPI keywords. */
function cleanSchema(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(cleanSchema);
  if (value && typeof value === "object") {
    const out: Record<string, unknown> = {};
    for (const [key, entry] of Object.entries(value as Record<string, unknown>)) {
      if (["additionalProperties", "$schema", "examples", "default"].includes(key)) continue;
      out[key] = cleanSchema(entry);
    }
    return out;
  }
  return value;
}

function toGeminiTools(tools?: ToolDefinition[]) {
  if (!tools?.length) return undefined;
  return [
    {
      functionDeclarations: tools.map((tool) => ({
        name: tool.name,
        description: tool.description,
        parameters: cleanSchema(tool.parameters),
      })),
    },
  ];
}

export const geminiProvider: ProviderAdapter = {
  id: "gemini",
  label: "Google Gemini",
  isConfigured: () => Boolean(geminiConfig.apiKey),

  async stream(options: StreamOptions): Promise<ProviderResult> {
    if (!geminiConfig.apiKey) {
      throw new ProviderError("Google Gemini is not configured on this server (GEMINI_API_KEY is missing).", 503, "provider_not_configured");
    }
    const { signal, clear } = withTimeout(options.signal, options.timeoutMs ?? limitsConfig.requestTimeoutMs);
    const { systemInstruction, contents } = toGeminiMessages(options.messages);
    let text = "";
    let promptTokens = 0;
    let completionTokens = 0;
    let finishReason = "STOP";
    const calls = new Map<string, { name: string; args: Record<string, unknown> }>();

    try {
      const url = `${geminiConfig.baseUrl.replace(/\/$/, "")}/models/${options.model.id}:streamGenerateContent?alt=sse&key=${geminiConfig.apiKey}`;
      const response = await fetch(url, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        signal,
        body: JSON.stringify({
          contents,
          systemInstruction,
          tools: toGeminiTools(options.tools),
          generationConfig: {
            temperature: options.temperature ?? 0.7,
            maxOutputTokens: options.maxTokens ?? limitsConfig.maxOutputTokens,
          },
        }),
      });

      if (!response.ok) {
        throw mapProviderFailure("Gemini", response.status, (await response.text()).slice(0, 600));
      }

      await readSse(response, (payload) => {
        const chunk = JSON.parse(payload) as {
          candidates?: {
            content?: { parts?: { text?: string; functionCall?: { name: string; args: Record<string, unknown> } }[] };
            finishReason?: string;
          }[];
          usageMetadata?: { promptTokenCount?: number; candidatesTokenCount?: number };
          error?: { message?: string };
        };
        if (chunk.error?.message) throw mapProviderFailure("Gemini", 400, chunk.error.message);
        for (const part of chunk.candidates?.[0]?.content?.parts ?? []) {
          if (part.text) {
            text += part.text;
            options.onEvent?.({ type: "text", text: part.text });
          }
          if (part.functionCall?.name) {
            const id = `call_${crypto.randomUUID().slice(0, 8)}`;
            calls.set(id, { name: part.functionCall.name, args: part.functionCall.args ?? {} });
            options.onEvent?.({ type: "tool_call", toolCall: { id, name: part.functionCall.name, arguments: part.functionCall.args ?? {} } });
          }
        }
        if (chunk.candidates?.[0]?.finishReason) finishReason = chunk.candidates[0].finishReason as string;
        if (chunk.usageMetadata) {
          promptTokens = chunk.usageMetadata.promptTokenCount ?? promptTokens;
          completionTokens = chunk.usageMetadata.candidatesTokenCount ?? completionTokens;
        }
      });
    } catch (error) {
      if (error instanceof ProviderError) throw error;
      if ((error as Error)?.name === "AbortError") throw error;
      throw new ProviderError(`Could not reach Google Gemini: ${(error as Error).message}`, 502, "provider_network_error");
    } finally {
      clear();
    }

    const toolCalls = [...calls.entries()].map(([id, call]) => ({ id, name: call.name, arguments: call.args }));
    options.onEvent?.({ type: "usage", promptTokens, completionTokens });
    options.onEvent?.({ type: "finish", reason: finishReason });

    return { text, toolCalls, promptTokens, completionTokens, finishReason, modelId: options.model.id, provider: "gemini" };
  },

  async generateImage(options: ImageGenerationOptions): Promise<GeneratedImageResult> {
    const apiKey = imageProviderConfig.provider === "gemini" ? imageProviderConfig.apiKey : geminiConfig.apiKey;
    if (!apiKey) {
      throw new ProviderError("Image generation is unavailable: GEMINI_API_KEY is not configured.", 503, "provider_not_configured");
    }
    const model = options.model ?? geminiConfig.imageModel;
    const { signal, clear } = withTimeout(options.signal, options.timeoutMs ?? 180_000);
    try {
      const response = await fetch(
        `${geminiConfig.baseUrl.replace(/\/$/, "")}/models/${model}:generateContent?key=${apiKey}`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          signal,
          body: JSON.stringify({
            contents: [{ role: "user", parts: [{ text: options.prompt }] }],
            generationConfig: { responseModalities: ["IMAGE", "TEXT"] },
          }),
        },
      );
      if (!response.ok) throw mapProviderFailure("Gemini Images", response.status, (await response.text()).slice(0, 600));
      const data = (await response.json()) as {
        candidates?: { content?: { parts?: { text?: string; inlineData?: { mimeType?: string; data?: string } }[] } }[];
      };
      const parts = data.candidates?.[0]?.content?.parts ?? [];
      const imagePart = parts.find((part) => part.inlineData?.data);
      if (!imagePart?.inlineData?.data) {
        const reason = parts.find((part) => part.text)?.text;
        throw new ProviderError(
          reason ? `Gemini did not return an image: ${reason.slice(0, 240)}` : "Gemini did not return an image.",
          502,
          "provider_empty_response",
        );
      }
      return {
        base64: imagePart.inlineData.data,
        mimeType: imagePart.inlineData.mimeType ?? "image/png",
        revisedPrompt: parts.find((part) => part.text)?.text?.slice(0, 500),
        modelId: model,
        provider: "gemini",
      };
    } catch (error) {
      if (error instanceof ProviderError) throw error;
      throw new ProviderError(`Could not reach Gemini Images: ${(error as Error).message}`, 502, "provider_network_error");
    } finally {
      clear();
    }
  },
};
