"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Check, Code2, Copy, Download, PanelRightClose, PanelRightOpen } from "lucide-react";
import { ChatView } from "@/components/chat/chat-view";
import { Badge, Button, EmptyState } from "@/components/ui";
import { useToast } from "@/components/toast";
import { cn, slugify } from "@/lib/utils";

interface Snippet {
  id: string;
  language: string;
  code: string;
}

const EXTENSION: Record<string, string> = {
  javascript: "js",
  typescript: "ts",
  jsx: "jsx",
  tsx: "tsx",
  python: "py",
  sql: "sql",
  html: "html",
  css: "css",
  bash: "sh",
  shell: "sh",
  json: "json",
  php: "php",
  markdown: "md",
};

const SUGGESTIONS = [
  { title: "Scaffold a component", prompt: "Build an accessible React combobox component in TypeScript with keyboard navigation and no external dependencies." },
  { title: "Debug this error", prompt: "My Next.js route throws 'Invariant: static generation store missing in params'. Explain the root cause and fix it." },
  { title: "Design a schema", prompt: "Design a PostgreSQL schema for a multi-tenant billing system with subscriptions, invoices and proration. Include indexes." },
  { title: "Code review", prompt: "Review this function for security, performance and readability, then rewrite it:\n\nfunction login(req,res){ const q = `select * from users where email='${req.body.email}'`; ... }" },
];

export default function CodingStudioPage() {
  const containerRef = useRef<HTMLDivElement>(null);
  const [snippets, setSnippets] = useState<Snippet[]>([]);
  const [panelOpen, setPanelOpen] = useState(true);
  const toast = useToast();

  /** Collects every fenced code block the assistant produced in this view. */
  const collect = useCallback(() => {
    const root = containerRef.current;
    if (!root) return;
    const blocks = Array.from(root.querySelectorAll<HTMLElement>(".code-block"));
    const found: Snippet[] = blocks.map((block, index) => {
      const language = block.querySelector(".code-block__head span")?.textContent?.trim().toLowerCase() ?? "text";
      const code = block.querySelector("pre code")?.textContent ?? "";
      return { id: `${index}-${language}-${code.length}`, language, code };
    });
    setSnippets((current) => (found.length === current.length && found.every((item, i) => item.id === current[i]?.id) ? current : found));
  }, []);

  useEffect(() => {
    collect();
    const observer = new MutationObserver(() => collect());
    if (containerRef.current) observer.observe(containerRef.current, { childList: true, subtree: true, characterData: true });
    return () => observer.disconnect();
  }, [collect]);

  const download = (snippet: Snippet) => {
    const extension = EXTENSION[snippet.language] ?? (snippet.language.replace(/[^a-z0-9]/g, "") || "txt");
    const blob = new Blob([snippet.code], { type: "text/plain;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = `divine-ai-${slugify(snippet.language)}-${snippet.id.slice(0, 4)}.${extension}`;
    anchor.click();
    URL.revokeObjectURL(url);
    toast.success("File downloaded", `${anchor.download}`);
  };

  const downloadAll = () => {
    snippets.forEach((snippet, index) => setTimeout(() => download(snippet), index * 250));
  };

  const copy = async (snippet: Snippet) => {
    try {
      await navigator.clipboard.writeText(snippet.code);
      toast.success("Code copied");
    } catch {
      toast.error("Clipboard unavailable in this browser");
    }
  };

  return (
    <div className="flex h-full min-h-0">
      <div ref={containerRef} className="flex min-w-0 flex-1 flex-col">
        <ChatView
          presetMode="coding"
          presetPersona="developer"
          lockMode
          heading="Coding Studio"
          subheading="Senior-engineer mode: complete, runnable code with explanations, root-cause debugging, schema design and reviews. Generated snippets are collected in the Code panel where you can copy or download each file."
          suggestions={SUGGESTIONS}
        />
      </div>

      <aside
        className={cn(
          "hidden shrink-0 flex-col border-l border-border bg-bg-secondary transition-[width] duration-200 xl:flex",
          panelOpen ? "w-[340px]" : "w-12",
        )}
        aria-label="Generated code files"
      >
        <div className="flex items-center justify-between gap-2 border-b border-border px-3 py-2.5">
          {panelOpen ? (
            <>
              <span className="flex items-center gap-2 text-[13px] font-semibold text-text">
                <Code2 className="size-4 text-primary" aria-hidden /> Code files
                <Badge tone="neutral">{snippets.length}</Badge>
              </span>
              <Button variant="ghost" size="xs" onClick={() => setPanelOpen(false)} aria-label="Collapse code panel" icon={<PanelRightClose className="size-4" />}>
                Hide
              </Button>
            </>
          ) : (
            <button type="button" onClick={() => setPanelOpen(true)} aria-label="Expand code panel" className="mx-auto grid size-8 place-items-center rounded-lg text-muted hover:bg-surface-3 hover:text-text">
              <PanelRightOpen className="size-4" />
            </button>
          )}
        </div>

        {panelOpen ? (
          <div className="min-h-0 flex-1 overflow-y-auto p-3">
            {snippets.length === 0 ? (
              <EmptyState
                icon={<Code2 className="size-5" />}
                title="No code yet"
                description="Ask DIVINE AI to generate code and every fenced block will appear here as a downloadable file."
              />
            ) : (
              <>
                <Button variant="outline" size="sm" className="mb-3 w-full" onClick={downloadAll} icon={<Download className="size-3.5" />}>
                  Download all {snippets.length} file{snippets.length === 1 ? "" : "s"}
                </Button>
                <ul className="space-y-2">
                  {snippets.map((snippet, index) => (
                    <li key={snippet.id} className="rounded-xl border border-border bg-surface-2 p-2.5">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-mono text-[11px] uppercase tracking-wider text-muted">
                          file-{index + 1}.{EXTENSION[snippet.language] ?? "txt"}
                        </span>
                        <span className="flex items-center gap-1">
                          <CopyButton label="Copy code" onClick={() => void copy(snippet)}>
                            <Copy className="size-3.5" />
                          </CopyButton>
                          <CopyButton label="Download file" onClick={() => download(snippet)}>
                            <Download className="size-3.5" />
                          </CopyButton>
                        </span>
                      </div>
                      <pre className="mt-2 max-h-40 overflow-auto rounded-lg bg-bg p-2 font-mono text-[11px] leading-relaxed text-muted">
                        <code>{snippet.code.slice(0, 1200)}{snippet.code.length > 1200 ? "\n…" : ""}</code>
                      </pre>
                      <p className="mt-1.5 text-[10px] text-faint">
                        {snippet.code.split("\n").length} lines · {snippet.language}
                      </p>
                    </li>
                  ))}
                </ul>
                <p className="mt-3 text-[11px] leading-relaxed text-faint">
                  Code is generated, never executed on this server. Review it before running — DIVINE AI does not claim it was tested unless a sandboxed
                  execution tool reports a result.
                </p>
              </>
            )}
          </div>
        ) : null}
      </aside>
    </div>
  );
}

function CopyButton({ label, onClick, children }: { label: string; onClick: () => void; children: React.ReactNode }) {
  const [done, setDone] = useState(false);
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      onClick={() => {
        onClick();
        setDone(true);
        setTimeout(() => setDone(false), 1400);
      }}
      className="grid size-7 place-items-center rounded-md text-muted transition hover:bg-surface-3 hover:text-text"
    >
      {done ? <Check className="size-3.5 text-success" /> : children}
    </button>
  );
}
