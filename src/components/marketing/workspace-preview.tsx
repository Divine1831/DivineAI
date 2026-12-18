"use client";

import { useEffect, useState } from "react";
import { Brain, Code2, FileText, ImageIcon, Loader2, Sparkles, Telescope } from "lucide-react";
import { cn } from "@/lib/utils";

const THREAD = [
  {
    role: "user" as const,
    text: "Compare three approaches for streaming server-sent events from a Next.js route handler, then recommend one.",
  },
  {
    role: "assistant" as const,
    text: "**Recommendation: a `ReadableStream` with explicit `event:` frames.**\n\n| Approach | Backpressure | Works on Vercel | Complexity |\n| --- | --- | --- | --- |\n| `ReadableStream` + `TextEncoder` | Yes | Yes | Low |\n| `ai` SDK `streamText` | Yes | Yes | Medium |\n| Polling a DB row | No | Yes | High |\n\n```ts\nconst stream = new ReadableStream({\n  start(controller) {\n    controller.enqueue(encoder.encode(`event: delta\\ndata: {\"text\":\"hi\"}\\n\\n`));\n    controller.close();\n  },\n});\nreturn new Response(stream, { headers: { \"Content-Type\": \"text/event-stream\" } });\n```",
  },
];

const TOOLS = [
  { icon: Telescope, label: "Web search with citations" },
  { icon: Code2, label: "Code generation & review" },
  { icon: FileText, label: "PDF, DOCX, XLSX analysis" },
  { icon: ImageIcon, label: "Image generation" },
  { icon: Brain, label: "Per-user long-term memory" },
  { icon: Sparkles, label: "Five routing modes" },
];

/** A live-typing preview of the real workspace UI (rendered, not a screenshot). */
export function WorkspacePreview() {
  const [typed, setTyped] = useState("");
  const [phase, setPhase] = useState<"idle" | "searching" | "typing" | "done">("idle");

  useEffect(() => {
    const reduce = typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const target = THREAD[1].text;
    if (reduce) {
      setTyped(target);
      setPhase("done");
      return;
    }
    let index = 0;
    let timer: ReturnType<typeof setTimeout>;
    const tick = () => {
      if (index === 0) setPhase("searching");
      if (index === 14) setPhase("typing");
      index += 3;
      setTyped(target.slice(0, index));
      if (index < target.length) timer = setTimeout(tick, 14);
      else setPhase("done");
    };
    timer = setTimeout(tick, 700);
    return () => clearTimeout(timer);
  }, []);

  return (
    <div className="relative">
      <div className="absolute -inset-6 rounded-[2rem] bg-[radial-gradient(60%_60%_at_50%_0%,rgba(99,102,241,0.28),transparent_70%)] blur-2xl" aria-hidden />
      <div className="relative overflow-hidden rounded-2xl border border-border bg-surface shadow-[0_40px_120px_-40px_rgba(2,6,23,0.9)]">
        <div className="flex items-center gap-2 border-b border-border bg-surface-2 px-4 py-2.5">
          <span className="size-2.5 rounded-full bg-[#f87171]/70" aria-hidden />
          <span className="size-2.5 rounded-full bg-[#fbbf24]/70" aria-hidden />
          <span className="size-2.5 rounded-full bg-[#34d399]/70" aria-hidden />
          <span className="ml-3 truncate text-[11px] text-faint">divine-ai.app/app/c/streaming-sse</span>
          <span className="ml-auto flex items-center gap-2 text-[11px] text-muted">
            {phase === "searching" ? <Loader2 className="size-3 animate-spin text-accent" aria-hidden /> : null}
            {phase === "searching" ? "Using web search…" : phase === "done" ? "Smart mode" : "Streaming…"}
          </span>
        </div>

        <div className="space-y-4 p-4 sm:p-5">
          <div className="flex justify-end">
            <p className="max-w-md rounded-2xl rounded-br-md border border-primary/25 bg-primary-soft px-3.5 py-2.5 text-[13px] leading-relaxed text-text">
              {THREAD[0].text}
            </p>
          </div>
          <div className="flex gap-3">
            <span className="grid size-7 shrink-0 place-items-center rounded-full border border-primary/35 bg-gradient-to-br from-primary/25 to-accent/20 text-[9px] font-bold">AI</span>
            <div className="min-w-0 flex-1">
              <div className="markdown text-[13px]" dangerouslySetInnerHTML={{ __html: renderPreview(typed) }} />
              {phase !== "done" ? <span className="streaming-caret" aria-hidden /> : null}
            </div>
          </div>
        </div>

        <div className="border-t border-border bg-surface-2 px-4 py-3">
          <div className="flex items-center gap-2 rounded-xl border border-border bg-bg px-3 py-2">
            <Sparkles className="size-3.5 text-primary" aria-hidden />
            <span className="flex-1 truncate text-[12px] text-faint">Ask DIVINE AI anything…</span>
            <span className="rounded-md bg-primary px-2 py-1 text-[11px] font-medium text-white">Send</span>
          </div>
        </div>
      </div>

      <ul className="mt-4 grid grid-cols-2 gap-2 sm:grid-cols-3">
        {TOOLS.map((tool) => (
          <li key={tool.label} className={cn("flex items-center gap-2 rounded-xl border border-border bg-surface-2 px-2.5 py-2 text-[11px] text-muted")}>
            <tool.icon className="size-3.5 shrink-0 text-primary" aria-hidden />
            <span className="truncate">{tool.label}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

/** Minimal, escape-safe Markdown-ish renderer for the static preview string. */
function renderPreview(source: string): string {
  const escape = (value: string) => value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
  const lines = escape(source).split("\n");
  let out = "";
  let inCode = false;
  let inTable = false;
  for (const line of lines) {
    if (line.startsWith("```")) {
      out += inCode ? "</code></pre>" : '<pre class="rounded-lg border border-border bg-bg p-2.5 my-2 overflow-x-auto"><code class="font-mono text-[11px] leading-relaxed">';
      inCode = !inCode;
      continue;
    }
    if (inCode) {
      out += `${line}\n`;
      continue;
    }
    if (line.startsWith("|")) {
      if (!inTable) {
        out += '<table class="my-2 w-full border-collapse text-[11px]">';
        inTable = true;
      }
      if (/^\|[\s-|]+\|$/.test(line)) continue;
      const cells = line.split("|").slice(1, -1);
      const tag = out.includes("<tr>") && !out.includes("</thead>") ? "td" : "th";
      out += `<tr>${cells.map((cell) => `<${tag} class="border border-border px-2 py-1 text-left">${inline(cell.trim())}</${tag}>`).join("")}</tr>`;
      continue;
    }
    if (inTable) {
      out += "</table>";
      inTable = false;
    }
    if (!line.trim()) continue;
    out += `<p class="my-1.5 leading-relaxed">${inline(line)}</p>`;
  }
  if (inTable) out += "</table>";
  if (inCode) out += "</code></pre>";
  return out;
}

function inline(value: string): string {
  return value
    .replace(/\*\*(.+?)\*\*/g, '<strong class="text-text font-semibold">$1</strong>')
    .replace(/`([^`]+)`/g, '<code class="rounded bg-surface-3 px-1 py-0.5 font-mono text-[11px] text-accent">$1</code>');
}
