"use client";

import { memo, useState } from "react";
import { Check, Copy, Pencil, RefreshCw, ThumbsDown, ThumbsUp, Trash2, Volume2 } from "lucide-react";
import { Markdown } from "@/components/markdown";
import { Badge, IconButton } from "@/components/ui";
import { cn, formatDateTime } from "@/lib/utils";
import type { Citation, MessageView } from "@/lib/types";

interface Props {
  message: MessageView;
  streaming?: boolean;
  isLast?: boolean;
  onRegenerate?: () => void;
  onEdit?: () => void;
  onDelete?: () => void;
  onFeedback?: (rating: "up" | "down") => void;
  onSpeak?: (text: string) => void;
}

function ActionButton({
  label,
  onClick,
  active,
  children,
}: {
  label: string;
  onClick: () => void;
  active?: boolean;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      title={label}
      aria-label={label}
      className={cn(
        "inline-flex size-7 items-center justify-center rounded-md text-muted transition hover:bg-surface-3 hover:text-text",
        active && "bg-primary-soft text-primary",
      )}
    >
      {children}
    </button>
  );
}

export const MessageItem = memo(function MessageItem({ message, streaming, isLast, onRegenerate, onEdit, onDelete, onFeedback, onSpeak }: Props) {
  const [copied, setCopied] = useState(false);
  const isUser = message.role === "user";

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(message.content);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      /* clipboard unavailable */
    }
  };

  if (isUser) {
    return (
      <div className="group flex justify-end gap-3 px-1 py-3 animate-fade-in">
        <div className="flex max-w-[min(46rem,88%)] flex-col items-end gap-1.5">
          <div className="rounded-2xl rounded-br-md border border-primary/25 bg-primary-soft px-4 py-2.5 text-[15px] leading-relaxed text-text whitespace-pre-wrap">
            {message.content}
          </div>
          <div className="flex items-center gap-1 opacity-0 transition group-focus-within:opacity-100 group-hover:opacity-100">
            <span className="mr-1 text-[11px] text-faint">{formatDateTime(message.createdAt)}</span>
            <ActionButton label="Copy message" onClick={copy}>
              {copied ? <Check className="size-3.5 text-success" /> : <Copy className="size-3.5" />}
            </ActionButton>
            {onEdit ? (
              <ActionButton label="Edit and resend" onClick={onEdit}>
                <Pencil className="size-3.5" />
              </ActionButton>
            ) : null}
            {onDelete ? (
              <ActionButton label="Delete message" onClick={onDelete}>
                <Trash2 className="size-3.5" />
              </ActionButton>
            ) : null}
          </div>
        </div>
        <span className="mt-1 grid size-8 shrink-0 place-items-center rounded-full border border-border bg-surface-2 text-[11px] font-semibold text-muted">
          You
        </span>
      </div>
    );
  }

  return (
    <div className="group flex gap-3 px-1 py-3 animate-fade-in">
      <span className="mt-1 grid size-8 shrink-0 place-items-center rounded-full border border-primary/35 bg-gradient-to-br from-primary/25 to-accent/20 text-[10px] font-bold tracking-wider text-text">
        AI
      </span>
      <div className="min-w-0 max-w-[min(52rem,92%)] flex-1">
        {message.status === "error" && !message.content ? (
          <div className="rounded-xl border border-danger/35 bg-danger/8 px-4 py-3">
            <p className="text-sm font-medium text-danger">{message.error ?? "The request failed."}</p>
            {onRegenerate ? (
              <button
                type="button"
                onClick={onRegenerate}
                className="mt-2 inline-flex items-center gap-1.5 rounded-lg border border-border px-2.5 py-1 text-xs text-muted transition hover:text-text"
              >
                <RefreshCw className="size-3.5" /> Try again
              </button>
            ) : null}
          </div>
        ) : (
          <Markdown content={message.content} streaming={streaming && isLast} />
        )}

        {message.content && message.status === "error" ? (
          <p className="mt-2 rounded-lg border border-warning/30 bg-warning/8 px-3 py-2 text-xs text-warning">
            Generation stopped with an error: {message.error}
          </p>
        ) : null}

        <Citations citations={message.citations} />

        <div className="mt-2 flex flex-wrap items-center gap-1">
          <ActionButton label="Copy response" onClick={copy}>
            {copied ? <Check className="size-3.5 text-success" /> : <Copy className="size-3.5" />}
          </ActionButton>
          {onSpeak ? (
            <ActionButton label="Read aloud" onClick={() => onSpeak(message.content)}>
              <Volume2 className="size-3.5" />
            </ActionButton>
          ) : null}
          {isLast && onRegenerate && !streaming ? (
            <ActionButton label="Regenerate response" onClick={onRegenerate}>
              <RefreshCw className="size-3.5" />
            </ActionButton>
          ) : null}
          {onFeedback ? (
            <>
              <ActionButton label="Good response" onClick={() => onFeedback("up")} active={message.feedback === "up"}>
                <ThumbsUp className="size-3.5" />
              </ActionButton>
              <ActionButton label="Bad response" onClick={() => onFeedback("down")} active={message.feedback === "down"}>
                <ThumbsDown className="size-3.5" />
              </ActionButton>
            </>
          ) : null}
          <span className="ml-1 flex items-center gap-2 text-[11px] text-faint">
            <time dateTime={message.createdAt}>{formatDateTime(message.createdAt)}</time>
            {message.modelId ? <Badge tone="neutral">{message.modelId}</Badge> : null}
            {message.promptTokens || message.completionTokens ? (
              <span className="tabular-nums">{message.promptTokens + message.completionTokens} tokens</span>
            ) : null}
          </span>
        </div>
      </div>
    </div>
  );
});

export function Citations({ citations }: { citations?: Citation[] | null }) {
  if (!citations?.length) return null;
  return (
    <div className="mt-3 rounded-xl border border-border bg-surface-2 p-3">
      <p className="mb-2 text-[11px] font-semibold uppercase tracking-wider text-faint">Sources</p>
      <ol className="space-y-1.5">
        {citations.map((citation, index) => (
          <li key={`${citation.url}-${index}`} className="flex gap-2 text-xs">
            <span className="mt-0.5 grid size-4 shrink-0 place-items-center rounded bg-surface-3 text-[10px] text-muted">{index + 1}</span>
            <span className="min-w-0">
              <a href={citation.url} target="_blank" rel="noopener noreferrer" className="font-medium text-accent hover:underline">
                {citation.title}
              </a>
              {citation.source || citation.publishedAt ? (
                <span className="ml-1.5 text-faint">
                  {citation.source}
                  {citation.publishedAt ? ` · ${citation.publishedAt}` : ""}
                </span>
              ) : null}
            </span>
          </li>
        ))}
      </ol>
    </div>
  );
}

export function StreamingPlaceholder({ status }: { status?: string | null }) {
  return (
    <div className="flex gap-3 px-1 py-3">
      <span className="mt-1 grid size-8 shrink-0 place-items-center rounded-full border border-primary/35 bg-gradient-to-br from-primary/25 to-accent/20 text-[10px] font-bold tracking-wider">
        AI
      </span>
      <div className="flex-1 space-y-2 pt-1.5">
        <p className="text-xs text-muted">{status ?? "DIVINE AI is thinking…"}</p>
        <div className="space-y-2">
          <div className="skeleton h-3 w-4/5 rounded" />
          <div className="skeleton h-3 w-3/5 rounded" />
          <div className="skeleton h-3 w-2/3 rounded" />
        </div>
      </div>
    </div>
  );
}
