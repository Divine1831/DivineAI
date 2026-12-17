"use client";

import { useEffect, useRef, useState } from "react";
import { ArrowUp, Paperclip, Square, X } from "lucide-react";
import { MicButton } from "@/components/voice";
import { Button, IconButton } from "@/components/ui";
import { cn } from "@/lib/utils";

interface Props {
  value: string;
  onChange: (value: string) => void;
  onSend: () => void;
  onStop?: () => void;
  streaming?: boolean;
  disabled?: boolean;
  placeholder?: string;
  attachments?: { id: string; name: string }[];
  onRemoveAttachment?: (id: string) => void;
  onAttach?: () => void;
  onValueCommitted?: () => void;
  autoFocus?: boolean;
  hint?: string;
}

/** Auto-growing composer with voice input, attachments, send and stop controls. */
export function Composer({
  value,
  onChange,
  onSend,
  onStop,
  streaming,
  disabled,
  placeholder = "Ask DIVINE AI anything…",
  attachments,
  onRemoveAttachment,
  onAttach,
  autoFocus,
  hint,
}: Props) {
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    const element = textareaRef.current;
    if (!element) return;
    element.style.height = "0px";
    element.style.height = `${Math.min(element.scrollHeight, 260)}px`;
  }, [value]);

  useEffect(() => {
    if (autoFocus) textareaRef.current?.focus();
  }, [autoFocus]);

  const submit = () => {
    if (streaming || disabled || !value.trim()) return;
    onSend();
  };

  return (
    <div className="w-full">
      {attachments?.length ? (
        <div className="mb-2 flex flex-wrap gap-2">
          {attachments.map((attachment) => (
            <span
              key={attachment.id}
              className="inline-flex max-w-[16rem] items-center gap-2 rounded-lg border border-border bg-surface-2 px-2.5 py-1 text-xs text-muted"
            >
              <Paperclip className="size-3 shrink-0" aria-hidden />
              <span className="truncate">{attachment.name}</span>
              {onRemoveAttachment ? (
                <button type="button" onClick={() => onRemoveAttachment(attachment.id)} aria-label={`Remove ${attachment.name}`} className="text-faint hover:text-danger">
                  <X className="size-3" />
                </button>
              ) : null}
            </span>
          ))}
        </div>
      ) : null}

      <div
        className={cn(
          "rounded-2xl border border-border bg-surface-2 p-2 shadow-[0_16px_40px_-24px_rgba(2,6,23,0.9)] transition focus-within:border-primary/60 focus-within:bg-surface",
          disabled && "opacity-70",
        )}
      >
        <textarea
          ref={textareaRef}
          rows={1}
          value={value}
          disabled={disabled}
          onChange={(event) => onChange(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === "Enter" && !event.shiftKey) {
              event.preventDefault();
              submit();
            }
          }}
          placeholder={placeholder}
          aria-label="Message DIVINE AI"
          className="max-h-64 w-full resize-none bg-transparent px-2.5 py-2 text-[15px] leading-relaxed text-text outline-none placeholder:text-faint"
        />
        <div className="mt-1 flex items-center justify-between gap-2 px-1">
          <div className="flex items-center gap-1">
            {onAttach ? (
              <IconButton label="Attach a document" onClick={onAttach} disabled={disabled}>
                <Paperclip className="size-4" />
              </IconButton>
            ) : null}
            <MicButton
              onTranscript={(text) => onChange(text)}
              className={cn(disabled && "pointer-events-none opacity-50")}
            />
            <span className="ml-1 hidden text-[11px] text-faint sm:inline">Enter to send · Shift+Enter for a new line</span>
          </div>
          <div className="flex items-center gap-2">
            {hint ? <span className="hidden text-[11px] text-faint md:inline">{hint}</span> : null}
            {streaming ? (
              <Button variant="secondary" size="sm" onClick={onStop} icon={<Square className="size-3.5" />}>
                Stop
              </Button>
            ) : (
              <Button
                size="sm"
                onClick={submit}
                disabled={disabled || !value.trim()}
                aria-label="Send message"
                icon={<ArrowUp className="size-4" />}
              >
                Send
              </Button>
            )}
          </div>
        </div>
      </div>
      <p className="mt-2 px-1 text-center text-[11px] leading-relaxed text-faint">
        DIVINE AI can make mistakes. Verify important information, and treat generated code as a starting point you review before running it.
      </p>
    </div>
  );
}
