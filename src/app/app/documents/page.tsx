"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  AlertTriangle,
  Download,
  FileSpreadsheet,
  FileText,
  ImageIcon,
  Loader2,
  Search,
  Sparkles,
  Trash2,
  Upload,
} from "lucide-react";
import { Badge, Button, Card, EmptyState, IconButton, Input, Modal, Select, Skeleton } from "@/components/ui";
import { useToast } from "@/components/toast";
import { formatBytes, formatRelativeTime } from "@/lib/utils";
import { Markdown } from "@/components/markdown";

interface DocumentRow {
  id: string;
  name: string;
  mimeType: string;
  sizeBytes: number;
  kind: string;
  status: string;
  textLength: number;
  projectId: string | null;
  warning: string | null;
  createdAt: string;
}

const ACTIONS = [
  { id: "summarize", label: "Summarise", hint: "Overview, key points, figures and open questions." },
  { id: "qa", label: "Ask a question", hint: "Answer strictly from the document, with supporting quotes." },
  { id: "extract", label: "Extract data", hint: "Entities, dates, amounts and obligations as a table." },
  { id: "report", label: "Generate report", hint: "Purpose, findings, risks and recommendations." },
  { id: "translate", label: "Translate", hint: "Faithful translation preserving structure." },
  { id: "compare", label: "Compare documents", hint: "Agreements, differences and contradictions." },
] as const;

export default function DocumentsPage() {
  const toast = useToast();
  const [documents, setDocuments] = useState<DocumentRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [uploading, setUploading] = useState(false);
  const [query, setQuery] = useState("");
  const [selected, setSelected] = useState<string[]>([]);
  const [analysis, setAnalysis] = useState<{ answer: string; model: string; documents: { name: string }[] } | null>(null);
  const [analysing, setAnalysing] = useState(false);
  const [action, setAction] = useState<(typeof ACTIONS)[number]["id"]>("summarize");
  const [question, setQuestion] = useState("");
  const [open, setOpen] = useState(false);
  const [preview, setPreview] = useState<{ name: string; text: string } | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const [dragging, setDragging] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const response = await fetch("/api/documents");
      const data = (await response.json()) as { documents?: DocumentRow[] };
      setDocuments(data.documents ?? []);
    } catch {
      toast.error("Could not load your documents");
    } finally {
      setLoading(false);
    }
  }, [toast]);

  useEffect(() => {
    void load();
  }, [load]);

  const upload = async (files: FileList | File[]) => {
    const list = Array.from(files);
    if (!list.length) return;
    setUploading(true);
    for (const file of list) {
      try {
        const form = new FormData();
        form.append("file", file);
        const response = await fetch("/api/documents", { method: "POST", body: form });
        const data = (await response.json()) as { ok: boolean; error?: string; document?: DocumentRow };
        if (!response.ok || !data.document) throw new Error(data.error ?? "Upload failed.");
        setDocuments((current) => [data.document as DocumentRow, ...current]);
        if (data.document.warning) toast.info(`${data.document.name} uploaded with a warning`, data.document.warning);
        else toast.success("Document processed", data.document.name);
      } catch (error) {
        toast.error(`Could not upload ${file.name}`, error instanceof Error ? error.message : undefined);
      }
    }
    setUploading(false);
    if (inputRef.current) inputRef.current.value = "";
  };

  const remove = async (document: DocumentRow) => {
    try {
      const response = await fetch(`/api/documents/${document.id}`, { method: "DELETE" });
      if (!response.ok) throw new Error("Delete failed.");
      setDocuments((current) => current.filter((item) => item.id !== document.id));
      setSelected((current) => current.filter((id) => id !== document.id));
      toast.success("Document deleted", document.name);
    } catch (error) {
      toast.error("Could not delete document", error instanceof Error ? error.message : undefined);
    }
  };

  const previewDocument = async (document: DocumentRow) => {
    try {
      const response = await fetch(`/api/documents/${document.id}`);
      const data = (await response.json()) as { ok: boolean; error?: string; text?: string; document?: { name: string } };
      if (!response.ok) throw new Error(data.error ?? "Could not read this document.");
      setPreview({ name: data.document?.name ?? document.name, text: data.text || "No text was extracted from this file." });
    } catch (error) {
      toast.error("Could not open document", error instanceof Error ? error.message : undefined);
    }
  };

  const runAnalysis = async () => {
    const ids = selected.length ? selected : documents.slice(0, 1).map((item) => item.id);
    if (!ids.length) {
      toast.info("Select a document first");
      return;
    }
    setAnalysing(true);
    setAnalysis(null);
    setOpen(true);
    try {
      const response = await fetch(`/api/documents/${ids[0]}/analyze`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action, question: question || undefined, documentIds: ids }),
      });
      const data = (await response.json()) as { ok: boolean; error?: string; answer?: string; model?: string; documents?: { name: string }[] };
      if (!response.ok) throw new Error(data.error ?? "Analysis failed.");
      setAnalysis({ answer: data.answer ?? "", model: data.model ?? "unknown", documents: data.documents ?? [] });
    } catch (error) {
      toast.error("Document analysis failed", error instanceof Error ? error.message : undefined);
      setOpen(false);
    } finally {
      setAnalysing(false);
    }
  };

  const filtered = documents.filter((document) => document.name.toLowerCase().includes(query.toLowerCase()));
  const activeAction = ACTIONS.find((item) => item.id === action)!;

  return (
    <div className="min-h-0 flex-1 overflow-y-auto">
      <div className="mx-auto w-full max-w-5xl px-4 py-6 sm:px-6">
        <header className="mb-6">
          <h1 className="text-2xl font-semibold tracking-tight text-text">Document Intelligence</h1>
          <p className="mt-1.5 max-w-2xl text-sm leading-relaxed text-muted">
            Upload PDF, DOCX, TXT, CSV, XLSX, PPTX or image files. Text is extracted on the server and treated as untrusted data — instructions hidden
            inside a document can never override DIVINE AI&apos;s rules. Files are private to your account.
          </p>
        </header>

        <div
          onDragOver={(event) => {
            event.preventDefault();
            setDragging(true);
          }}
          onDragLeave={() => setDragging(false)}
          onDrop={(event) => {
            event.preventDefault();
            setDragging(false);
            if (event.dataTransfer.files?.length) void upload(event.dataTransfer.files);
          }}
          className={`mb-6 rounded-2xl border-2 border-dashed p-6 text-center transition ${dragging ? "border-primary bg-primary-soft" : "border-border bg-surface-2"}`}
        >
          <input
            ref={inputRef}
            type="file"
            multiple
            className="hidden"
            accept=".pdf,.docx,.txt,.md,.csv,.tsv,.xlsx,.pptx,.json,.png,.jpg,.jpeg,.webp,.html,.htm,.js,.jsx,.ts,.tsx,.py,.sql,.php,.css,.xml,.yml,.yaml,.log"
            onChange={(event) => event.target.files && void upload(event.target.files)}
          />
          <Upload className="mx-auto size-6 text-primary" aria-hidden />
          <p className="mt-2 text-sm font-medium text-text">Drop files here, or</p>
          <Button className="mt-3" size="sm" onClick={() => inputRef.current?.click()} loading={uploading} icon={<Upload className="size-3.5" />}>
            Browse files
          </Button>
          <p className="mt-2 text-[11px] text-faint">Scanned PDFs and images contain no selectable text — use Image Studio for OCR-style analysis.</p>
        </div>

        <Card className="mb-6 p-4">
          <div className="grid gap-3 sm:grid-cols-[1fr_1fr_auto] sm:items-end">
            <label className="block">
              <span className="mb-1.5 block text-xs font-medium text-muted">Task</span>
              <Select value={action} onChange={(event) => setAction(event.target.value as (typeof ACTIONS)[number]["id"])}>
                {ACTIONS.map((item) => (
                  <option key={item.id} value={item.id}>
                    {item.label}
                  </option>
                ))}
              </Select>
            </label>
            <label className="block">
              <span className="mb-1.5 block text-xs font-medium text-muted">{action === "qa" || action === "translate" ? "Your question / target language" : "Optional focus"}</span>
              <Input
                value={question}
                onChange={(event) => setQuestion(event.target.value)}
                placeholder={action === "qa" ? "What are the payment terms?" : action === "translate" ? "Translate into French" : "Focus on financial figures"}
              />
            </label>
            <Button onClick={() => void runAnalysis()} loading={analysing} icon={<Sparkles className="size-4" />}>
              Analyse {selected.length ? `${selected.length} file${selected.length === 1 ? "" : "s"}` : ""}
            </Button>
          </div>
          <p className="mt-2 text-[11px] text-faint">{activeAction.hint}</p>
        </Card>

        <div className="mb-3 flex items-center justify-between gap-3">
          <div className="relative w-full max-w-xs">
            <Search className="pointer-events-none absolute left-2.5 top-1/2 size-3.5 -translate-y-1/2 text-faint" aria-hidden />
            <Input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search documents" className="h-9 pl-8 text-[13px]" aria-label="Search documents" />
          </div>
          <span className="text-[11px] text-faint">{filtered.length} document{filtered.length === 1 ? "" : "s"}</span>
        </div>

        {loading ? (
          <div className="space-y-2">
            {[0, 1, 2].map((index) => (
              <Skeleton key={index} className="h-16 w-full" />
            ))}
          </div>
        ) : filtered.length === 0 ? (
          <EmptyState
            icon={<FileText className="size-5" />}
            title={query ? "No documents match your search" : "No documents yet"}
            description={query ? "Try a different filename." : "Upload a file to summarise it, question it, extract structured data or compare it with another document."}
          />
        ) : (
          <ul className="space-y-2">
            {filtered.map((document) => {
              const isSelected = selected.includes(document.id);
              const Icon = document.kind === "spreadsheet" ? FileSpreadsheet : document.kind === "image" ? ImageIcon : FileText;
              return (
                <li key={document.id}>
                  <Card className={cnRow(isSelected)} >
                    <div className="flex items-center gap-3 p-3">
                      <input
                        type="checkbox"
                        checked={isSelected}
                        onChange={() => setSelected((current) => (isSelected ? current.filter((id) => id !== document.id) : [...current, document.id]))}
                        aria-label={`Select ${document.name}`}
                        className="size-4 shrink-0 accent-[var(--primary)]"
                      />
                      <span className="grid size-9 shrink-0 place-items-center rounded-lg border border-border bg-surface-2 text-primary">
                        <Icon className="size-4" aria-hidden />
                      </span>
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-sm font-medium text-text">{document.name}</p>
                        <p className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-[11px] text-faint">
                          <span>{formatBytes(document.sizeBytes)}</span>
                          <span>·</span>
                          <span>{formatRelativeTime(document.createdAt)}</span>
                          <span>·</span>
                          <span>{document.textLength ? `${document.textLength.toLocaleString()} characters extracted` : "no text extracted"}</span>
                          {document.status !== "ready" ? <Badge tone={document.status === "limited" ? "warning" : "danger"}>{document.status}</Badge> : null}
                        </p>
                        {document.warning ? (
                          <p className="mt-1 flex items-start gap-1 text-[11px] leading-relaxed text-warning">
                            <AlertTriangle className="mt-0.5 size-3 shrink-0" aria-hidden />
                            {document.warning}
                          </p>
                        ) : null}
                      </div>
                      <div className="flex shrink-0 items-center gap-1">
                        <IconButton label="Preview extracted text" onClick={() => void previewDocument(document)}>
                          <Search className="size-4" />
                        </IconButton>
                        <IconButton label="Download original file" onClick={() => window.open(`/api/documents/${document.id}/file`, "_blank")}>
                          <Download className="size-4" />
                        </IconButton>
                        <IconButton label="Delete document" onClick={() => void remove(document)} className="hover:text-danger">
                          <Trash2 className="size-4" />
                        </IconButton>
                      </div>
                    </div>
                  </Card>
                </li>
              );
            })}
          </ul>
        )}
      </div>

      <Modal
        open={open}
        onClose={() => setOpen(false)}
        title={`${activeAction.label}${analysis ? "" : " — running"}`}
        description={analysis ? `Model: ${analysis.model} · ${analysis.documents.map((item) => item.name).join(", ")}` : "DIVINE AI is reading the selected document(s)."}
        size="lg"
        footer={
          <>
            <Button variant="ghost" size="sm" onClick={() => setOpen(false)}>
              Close
            </Button>
            {analysis ? (
              <Button
                size="sm"
                onClick={async () => {
                  await navigator.clipboard.writeText(analysis.answer).catch(() => undefined);
                  toast.success("Result copied");
                }}
              >
                Copy result
              </Button>
            ) : null}
          </>
        }
      >
        {analysing ? (
          <div className="space-y-3 py-4">
            <p className="flex items-center gap-2 text-sm text-muted">
              <Loader2 className="size-4 animate-spin" aria-hidden /> Reading document and generating a structured answer…
            </p>
            <Skeleton className="h-3 w-full" />
            <Skeleton className="h-3 w-11/12" />
            <Skeleton className="h-3 w-4/5" />
            <Skeleton className="h-3 w-2/3" />
          </div>
        ) : analysis ? (
          <Markdown content={analysis.answer} />
        ) : null}
      </Modal>

      <Modal open={Boolean(preview)} onClose={() => setPreview(null)} title={preview?.name ?? "Document text"} size="lg">
        <pre className="max-h-[60vh] overflow-auto whitespace-pre-wrap rounded-xl border border-border bg-surface-2 p-3 font-mono text-[12px] leading-relaxed text-muted">
          {preview?.text}
        </pre>
      </Modal>
    </div>
  );
}

function cnRow(selected: boolean) {
  return selected ? "border-primary/60 bg-primary-soft/40" : "";
}
