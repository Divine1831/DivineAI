"use client";

import { useEffect, useRef, useState } from "react";
import { Check, ChevronDown, Cpu, Sparkles } from "lucide-react";
import { Badge } from "@/components/ui";
import { useOnClickOutside } from "@/components/providers";
import { cn } from "@/lib/utils";
import type { AiMode, ModelInfo, PersonaId } from "@/lib/types";

export interface ModeMeta {
  id: AiMode;
  label: string;
  blurb: string;
}
export interface PersonaMeta {
  id: PersonaId;
  label: string;
  short: string;
  icon: string;
}

function Dropdown({
  label,
  icon,
  children,
  align = "left",
  buttonClassName,
}: {
  label: string;
  icon?: React.ReactNode;
  children: (close: () => void) => React.ReactNode;
  align?: "left" | "right";
  buttonClassName?: string;
}) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useOnClickOutside(ref, () => setOpen(false), open);

  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => event.key === "Escape" && setOpen(false);
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [open]);

  return (
    <div className="relative" ref={ref}>
      <button
        type="button"
        onClick={() => setOpen((value) => !value)}
        aria-expanded={open}
        aria-haspopup="listbox"
        className={cn(
          "inline-flex h-8 items-center gap-1.5 rounded-lg border border-border bg-surface-2 px-2.5 text-[13px] font-medium text-muted transition hover:border-border-strong hover:text-text",
          open && "border-primary/60 text-text",
          buttonClassName,
        )}
      >
        {icon}
        <span className="max-w-[9rem] truncate">{label}</span>
        <ChevronDown className={cn("size-3.5 transition-transform", open && "rotate-180")} aria-hidden />
      </button>
      {open ? (
        <div
          role="listbox"
          className={cn(
            "absolute z-40 mt-2 min-w-64 overflow-hidden rounded-xl border border-border bg-surface p-1.5 shadow-[0_24px_60px_-20px_rgba(2,6,23,0.9)] animate-slide-up",
            align === "right" ? "right-0" : "left-0",
          )}
        >
          {children(() => setOpen(false))}
        </div>
      ) : null}
    </div>
  );
}

export function ModeSelect({ modes, value, onChange }: { modes: ModeMeta[]; value: AiMode; onChange: (mode: AiMode) => void }) {
  const current = modes.find((mode) => mode.id === value) ?? modes[0];
  return (
    <Dropdown label={current?.label ?? "Mode"} icon={<Sparkles className="size-3.5 text-primary" />}>
      {(close) => (
        <>
          {modes.map((mode) => (
            <button
              key={mode.id}
              type="button"
              role="option"
              aria-selected={mode.id === value}
              onClick={() => {
                onChange(mode.id);
                close();
              }}
              className={cn(
                "flex w-full items-start gap-2 rounded-lg px-2.5 py-2 text-left transition hover:bg-surface-3",
                mode.id === value && "bg-primary-soft",
              )}
            >
              <Check className={cn("mt-0.5 size-3.5 shrink-0", mode.id === value ? "text-primary" : "text-transparent")} aria-hidden />
              <span className="min-w-0">
                <span className="block text-[13px] font-medium text-text">{mode.label}</span>
                <span className="mt-0.5 block text-[11px] leading-relaxed text-muted">{mode.blurb}</span>
              </span>
            </button>
          ))}
        </>
      )}
    </Dropdown>
  );
}

export function PersonaSelect({ personas, value, onChange }: { personas: PersonaMeta[]; value: PersonaId; onChange: (persona: PersonaId) => void }) {
  const current = personas.find((persona) => persona.id === value) ?? personas[0];
  return (
    <Dropdown label={current?.label ?? "Style"} icon={<Cpu className="size-3.5 text-accent" />}>
      {(close) => (
        <div className="max-h-80 overflow-y-auto">
          {personas.map((persona) => (
            <button
              key={persona.id}
              type="button"
              role="option"
              aria-selected={persona.id === value}
              onClick={() => {
                onChange(persona.id);
                close();
              }}
              className={cn(
                "flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left transition hover:bg-surface-3",
                persona.id === value && "bg-accent-soft",
              )}
            >
              <Check className={cn("size-3.5 shrink-0", persona.id === value ? "text-accent" : "text-transparent")} aria-hidden />
              <span className="min-w-0">
                <span className="block text-[13px] font-medium text-text">{persona.label}</span>
                <span className="block text-[11px] text-muted">{persona.short}</span>
              </span>
            </button>
          ))}
        </div>
      )}
    </Dropdown>
  );
}

export function ModelSelect({
  models,
  value,
  onChange,
  planRestricted,
}: {
  models: (ModelInfo & { advanced?: boolean; allowed?: boolean })[];
  value: string | null;
  onChange: (modelId: string) => void;
  planRestricted?: boolean;
}) {
  const current = models.find((model) => model.id === value);
  return (
    <Dropdown label={current?.id ?? "Model"} align="right">
      {(close) => (
        <div className="max-h-80 overflow-y-auto">
          {models.length === 0 ? (
            <p className="px-2.5 py-3 text-xs leading-relaxed text-muted">
              No model is available yet. Configure OPENAI_API_KEY, ANTHROPIC_API_KEY or GEMINI_API_KEY on the server.
            </p>
          ) : null}
          {models.map((model) => {
            const blocked = model.allowed === false;
            return (
              <button
                key={model.id}
                type="button"
                role="option"
                aria-selected={model.id === value}
                disabled={blocked}
                onClick={() => {
                  if (blocked) return;
                  onChange(model.id);
                  close();
                }}
                className={cn(
                  "flex w-full items-start gap-2 rounded-lg px-2.5 py-2 text-left transition",
                  blocked ? "cursor-not-allowed opacity-55" : "hover:bg-surface-3",
                  model.id === value && "bg-primary-soft",
                )}
              >
                <Check className={cn("mt-0.5 size-3.5 shrink-0", model.id === value ? "text-primary" : "text-transparent")} aria-hidden />
                <span className="min-w-0 flex-1">
                  <span className="flex items-center gap-1.5 text-[13px] font-medium text-text">
                    <span className="truncate">{model.id}</span>
                    {model.advanced ? <Badge tone="primary">advanced</Badge> : null}
                  </span>
                  <span className="mt-0.5 block text-[11px] text-muted">
                    {model.provider} · {Math.round(model.contextWindow / 1000)}k context
                    {model.supportsTools ? " · tools" : ""}
                    {model.supportsVision ? " · vision" : ""}
                  </span>
                  {blocked ? <span className="mt-0.5 block text-[11px] text-warning">Requires a paid plan</span> : null}
                </span>
              </button>
            );
          })}
          {planRestricted ? (
            <p className="border-t border-border px-2.5 py-2 text-[11px] leading-relaxed text-faint">
              Advanced models unlock on Starter, Pro and Business plans.
            </p>
          ) : null}
        </div>
      )}
    </Dropdown>
  );
}
