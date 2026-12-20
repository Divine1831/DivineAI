
"use client";

import { useCallback, useRef, useState } from "react";
import type { ChatRequestBody, Citation, QuotaSnapshot } from "@/lib/types";

export interface ToolActivity {
  tool: string;
  status: "running" | "ok" | "error";
  input?: unknown;
  output?: string;
}

export interface StreamingState {
  streaming: boolean;
  text: string;
  status: string | null;
  citations: Citation[];
  tools: ToolActivity[];
  error: string | null;
  meta: {
    messageId?: string;
    model?: string;
    provider?: string;
    quota?: QuotaSnapshot;
  } | null;
}

const INITIAL: StreamingState = {
  streaming: false,
  text: "",
  status: null,
  citations: [],
  tools: [],
  error: null,
  meta: null,
};

type Updater = (
  patch:
    | Partial<StreamingState>
    | ((prev: StreamingState) => Partial<StreamingState>),
) => void;

function reduceEvent(
  event: string,
  payload: Record<string, unknown>,
): (prev: StreamingState) => StreamingState {
  switch (event) {
    case "meta":
      return (prev) => ({
        ...prev,
        meta: {
          messageId: String(payload.messageId ?? ""),
          model: String(
            (payload.model as { id?: string })?.id ?? "",
          ),
          provider: String(
            (payload.model as { provider?: string })?.provider ?? "",
          ),
          quota:
            (payload.quota as QuotaSnapshot) ??
            prev.meta?.quota,
        },
      });

    case "delta":
      return (prev) => ({
        ...prev,
        text: prev.text + String(payload.text ?? ""),
      });

    case "status":
      return (prev) => ({
        ...prev,
        status: String(payload.text ?? ""),
      });

    case "tool":
      return (prev) => ({
        ...prev,
        tools: [
          ...prev.tools,
          {
            tool: String(payload.tool ?? "tool"),
            status:
              (payload.status as ToolActivity["status"]) ??
              "running",
            input: payload.input,
            output: payload.output
              ? String(payload.output)
              : undefined,
          },
        ],
      });

    case "citations":
      return (prev) => ({
        ...prev,
        citations:
          (payload.citations as Citation[]) ??
          prev.citations,
      });

    case "error":
      return (prev) => ({
        ...prev,
        error: String(
          payload.error ?? "The request failed.",
        ),
        streaming: false,
      });

    case "done":
      return (prev) => ({
        ...prev,
        streaming: false,
        citations:
          (payload.citations as Citation[]) ??
          prev.citations,
        meta: {
          messageId: String(
            payload.messageId ?? prev.meta?.messageId ?? "",
          ),
          model: String(
            payload.model ?? prev.meta?.model ?? "",
          ),
          provider: String(
            payload.provider ?? prev.meta?.provider ?? "",
          ),
          quota: prev.meta?.quota,
        },
      });

    default:
      return (prev) => prev;
  }
}

/**
 * Streams a chat turn from POST /api/chat using Server-Sent Events.
 * Supports text messages, image-only messages, and file attachments.
 */
export function useChatStream() {
  const [state, setState] = useState<StreamingState>(INITIAL);

  const abortRef = useRef<AbortController | null>(null);
  const stateRef = useRef<StreamingState>(INITIAL);

  const apply = useCallback(
    (fn: (prev: StreamingState) => StreamingState) => {
      setState((prev) => {
        const next = fn(prev);
        stateRef.current = next;
        return next;
      });
    },
    [],
  );

  const update: Updater = useCallback(
    (patch) => {
      apply((prev) => ({
        ...prev,
        ...(typeof patch === "function"
          ? patch(prev)
          : patch),
      }));
    },
    [apply],
  );

  const stop = useCallback(() => {
    abortRef.current?.abort();
    abortRef.current = null;

    update({
      streaming: false,
      status: null,
    });
  }, [update]);

  const reset = useCallback(() => {
    abortRef.current?.abort();
    abortRef.current = null;

    stateRef.current = INITIAL;
    setState(INITIAL);
  }, []);

  const send = useCallback(
    async (body: ChatRequestBody): Promise<StreamingState> => {
      abortRef.current?.abort();

      const controller = new AbortController();
      abortRef.current = controller;

      stateRef.current = {
        ...INITIAL,
        streaming: true,
      };

      setState(stateRef.current);

      try {
        // Preserve all request properties, including:
        // message, conversationId, model, documentIds and attachments.
        const requestBody: ChatRequestBody = {
          ...body,
          attachments: body.attachments ?? [],
        };

        const response = await fetch("/api/chat", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Accept: "text/event-stream",
          },
          body: JSON.stringify(requestBody),
          signal: controller.signal,
        });

        if (!response.ok || !response.body) {
          const payload = (await response
            .json()
            .catch(() => null)) as
            | { error?: string }
            | null;

          throw new Error(
            payload?.error ??
              `Request failed (${response.status}).`,
          );
        }

        const reader = response.body.getReader();
        const decoder = new TextDecoder();

        let buffer = "";

        for (;;) {
          const { value, done } = await reader.read();

          if (done) break;

          buffer += decoder.decode(value, {
            stream: true,
          });

          let boundary = buffer.indexOf("\n\n");

          while (boundary !== -1) {
            const chunk = buffer.slice(0, boundary);
            buffer = buffer.slice(boundary + 2);

            boundary = buffer.indexOf("\n\n");

            let event = "message";
            let dataLines = "";

            for (const line of chunk.split("\n")) {
              if (line.startsWith("event:")) {
                event = line.slice(6).trim();
              } else if (line.startsWith("data:")) {
                dataLines += line.slice(5).trim();
              }
            }

            if (!dataLines) continue;

            try {
              const payload = JSON.parse(
                dataLines,
              ) as Record<string, unknown>;

              apply(reduceEvent(event, payload));
            } catch {
              // Ignore malformed stream frames.
            }
          }
        }
      } catch (error) {
        if ((error as Error).name === "AbortError") {
          update({
            streaming: false,
            status: null,
          });
        } else {
          update({
            streaming: false,
            error:
              error instanceof Error
                ? error.message
                : "The request failed.",
            status: null,
          });
        }
      } finally {
        update({
          streaming: false,
          status: null,
        });

        if (abortRef.current === controller) {
          abortRef.current = null;
        }
      }

      return stateRef.current;
    },
    [apply, update],
  );

  return {
    state,
    send,
    stop,
    reset,
    update,
  };
}
