"use client";

import { useCallback, useEffect, useState } from "react";
import { Brain, Pencil, Plus, Search, Trash2 } from "lucide-react";
import { Badge, Button, Card, EmptyState, IconButton, Input, Modal, Select, Textarea, Toggle } from "@/components/ui";
import { useSession } from "@/hooks/useSession";
import { useToast } from "@/components/toast";
import { cn, formatRelativeTime } from "@/lib/utils";

interface MemoryRow {
  id: string;
  title: string;
  content: string;
  category: string;
  source: string;
  enabled: boolean;
  useCount: number;
  lastUsedAt: string | null;
  createdAt: string;
}
interface Category {
  id: string;
  label: string;
  hint: string;
}

const FALLBACK_CATEGORIES: Category[] = [
  { id: "preference", label: "Preferences", hint: "Answer style, tone, tools." },
  { id: "project", label: "Projects", hint: "What you are building." },
  { id: "learning-goal", label: "Learning goals", hint: "Subjects and targets." },
  { id: "instruction", label: "Important instructions", hint: "Standing rules." },
  { id: "writing-style", label: "Writing preferences", hint: "Voice and structure." },
  { id: "workflow", label: "Useful workflows", hint: "Repeatable processes." },
];

export default function MemoryPage() {
  const toast = useToast();
  const { user, refresh } = useSession();
  const [memories, setMemories] = useState<MemoryRow[]>([]);
  const [categories, setCategories] = useState<Category[]>(FALLBACK_CATEGORIES);
  const [loading, setLoading] = useState(true);
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState("all");
  const [editor, setEditor] = useState<{ id?: string; title: string; content: string; category: string } | null>(null);
  const [saving, setSaving] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState<MemoryRow | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams();
      if (query) params.set("search", query);
      if (category !== "all") params.set("category", category);
      const response = await fetch(`/api/memories?${params.toString()}`);
      const data = (await response.json()) as { memories?: MemoryRow[]; categories?: Category[] };
      setMemories(data.memories ?? []);
      if (data.categories?.length) setCategories(data.categories as Category[]);
    } catch {
      toast.error("Could not load memories");
    } finally {
      setLoading(false);
    }
  }, [category, query, toast]);

  useEffect(() => {
    const timer = setTimeout(() => void load(), query ? 250 : 0);
    return () => clearTimeout(timer);
  }, [load, query]);

  const save = async () => {
    if (!editor) return;
    setSaving(true);
    try {
      const response = await fetch(editor.id ? `/api/memories/${editor.id}` : "/api/memories", {
        method: editor.id ? "PATCH" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ title: editor.title, content: editor.content, category: editor.category }),
      });
      const data = (await response.json()) as { ok: boolean; error?: string };
      if (!response.ok) throw new Error(data.error ?? "Could not save memory.");
      toast.success(editor.id ? "Memory updated" : "Memory saved");
      setEditor(null);
      await load();
    } catch (error) {
      toast.error("Could not save memory", error instanceof Error ? error.message : undefined);
    } finally {
      setSaving(false);
    }
  };

  const toggleEnabled = async (memory: MemoryRow) => {
    const next = !memory.enabled;
    setMemories((current) => current.map((item) => (item.id === memory.id ? { ...item, enabled: next } : item)));
    try {
      const response = await fetch(`/api/memories/${memory.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ enabled: next }),
      });
      if (!response.ok) throw new Error("Update failed.");
    } catch {
      setMemories((current) => current.map((item) => (item.id === memory.id ? { ...item, enabled: !next } : item)));
      toast.error("Could not update this memory");
    }
  };

  const remove = async () => {
    if (!confirmDelete) return;
    try {
      const response = await fetch(`/api/memories/${confirmDelete.id}`, { method: "DELETE" });
      if (!response.ok) throw new Error("Delete failed.");
      setMemories((current) => current.filter((item) => item.id !== confirmDelete.id));
      toast.success("Memory deleted");
    } catch (error) {
      toast.error("Could not delete memory", error instanceof Error ? error.message : undefined);
    } finally {
      setConfirmDelete(null);
    }
  };

  const toggleGlobalMemory = async (value: boolean) => {
    try {
      const response = await fetch("/api/settings", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ memoryEnabled: value }),
      });
      if (!response.ok) throw new Error("Could not update memory setting.");
      await refresh();
      toast.success(value ? "Memory enabled" : "Memory disabled", value ? "Relevant memories will be added to context." : "No memories will be used in any conversation.");
    } catch (error) {
      toast.error("Could not change memory setting", error instanceof Error ? error.message : undefined);
    }
  };

  const grouped = categories
    .map((item) => ({ ...item, items: memories.filter((memory) => memory.category === item.id) }))
    .filter((group) => group.items.length > 0);

  return (
    <div className="min-h-0 flex-1 overflow-y-auto">
      <div className="mx-auto w-full max-w-4xl px-4 py-6 sm:px-6">
        <header className="mb-6 flex flex-wrap items-start justify-between gap-4">
          <div>
            <h1 className="flex items-center gap-2 text-2xl font-semibold tracking-tight text-text">
              <Brain className="size-5 text-primary" aria-hidden /> Personal Memory
            </h1>
            <p className="mt-1.5 max-w-2xl text-sm leading-relaxed text-muted">
              Memories are private to your account and only the relevant ones are added to a conversation. DIVINE AI never stores memories silently,
              and credentials or sensitive personal data are rejected outright.
            </p>
          </div>
          <Button size="sm" icon={<Plus className="size-4" />} onClick={() => setEditor({ title: "", content: "", category: "preference" })}>
            Add memory
          </Button>
        </header>

        <Card className="mb-5 px-4 py-2">
          <Toggle
            checked={user?.memoryEnabled ?? true}
            onChange={(value) => void toggleGlobalMemory(value)}
            label="Use memory in conversations"
            description="When disabled, no memory is read or written for any conversation."
          />
        </Card>

        <div className="mb-4 flex flex-wrap items-center gap-2">
          <div className="relative w-full max-w-xs">
            <Search className="pointer-events-none absolute left-2.5 top-1/2 size-3.5 -translate-y-1/2 text-faint" aria-hidden />
            <Input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search memories" className="h-9 pl-8 text-[13px]" aria-label="Search memories" />
          </div>
          <Select value={category} onChange={(event) => setCategory(event.target.value)} className="h-9 w-auto text-[13px]" aria-label="Filter by category">
            <option value="all">All categories</option>
            {categories.map((item) => (
              <option key={item.id} value={item.id}>
                {item.label}
              </option>
            ))}
          </Select>
          <span className="text-[11px] text-faint">{memories.length} memor{memories.length === 1 ? "y" : "ies"}</span>
        </div>

        {loading ? (
          <div className="space-y-2">
            {[0, 1, 2].map((index) => (
              <div key={index} className="skeleton h-20 w-full rounded-xl" />
            ))}
          </div>
        ) : memories.length === 0 ? (
          <EmptyState
            icon={<Brain className="size-5" />}
            title={query || category !== "all" ? "No memories match this filter" : "No memories saved yet"}
            description={
              query || category !== "all"
                ? "Clear the search or choose another category."
                : "Save preferences, project context, learning goals or standing instructions so DIVINE AI can personalise future answers."
            }
            action={
              <Button size="sm" variant="outline" icon={<Plus className="size-3.5" />} onClick={() => setEditor({ title: "", content: "", category: "preference" })}>
                Add your first memory
              </Button>
            }
          />
        ) : (
          <div className="space-y-6">
            {grouped.map((group) => (
              <section key={group.id}>
                <div className="mb-2 flex items-baseline justify-between gap-3">
                  <h2 className="text-[13px] font-semibold text-text">{group.label}</h2>
                  <span className="text-[11px] text-faint">{group.hint}</span>
                </div>
                <ul className="space-y-2">
                  {group.items.map((memory) => (
                    <li key={memory.id}>
                      <Card className={cn("p-3.5 transition", !memory.enabled && "opacity-60")}>
                        <div className="flex items-start justify-between gap-3">
                          <div className="min-w-0">
                            <p className="flex flex-wrap items-center gap-2 text-sm font-medium text-text">
                              {memory.title}
                              {memory.source === "ai" ? <Badge tone="accent">suggested by AI</Badge> : null}
                              {!memory.enabled ? <Badge tone="neutral">paused</Badge> : null}
                            </p>
                            <p className="mt-1 whitespace-pre-wrap text-[13px] leading-relaxed text-muted">{memory.content}</p>
                            <p className="mt-2 text-[11px] text-faint">
                              Updated {formatRelativeTime(memory.createdAt)}
                              {memory.useCount ? ` · used ${memory.useCount}×` : ""}
                              {memory.lastUsedAt ? ` · last used ${formatRelativeTime(memory.lastUsedAt)}` : ""}
                            </p>
                          </div>
                          <div className="flex shrink-0 items-center gap-1">
                            <IconButton label={memory.enabled ? "Pause memory" : "Resume memory"} onClick={() => void toggleEnabled(memory)}>
                              <span className={cn("size-2 rounded-full", memory.enabled ? "bg-success" : "bg-faint")} />
                            </IconButton>
                            <IconButton
                              label="Edit memory"
                              onClick={() => setEditor({ id: memory.id, title: memory.title, content: memory.content, category: memory.category })}
                            >
                              <Pencil className="size-3.5" />
                            </IconButton>
                            <IconButton label="Delete memory" className="hover:text-danger" onClick={() => setConfirmDelete(memory)}>
                              <Trash2 className="size-3.5" />
                            </IconButton>
                          </div>
                        </div>
                      </Card>
                    </li>
                  ))}
                </ul>
              </section>
            ))}
          </div>
        )}
      </div>

      <Modal
        open={Boolean(editor)}
        onClose={() => setEditor(null)}
        title={editor?.id ? "Edit memory" : "Add memory"}
        description="Stored privately under your account. Never include passwords, API keys or other secrets."
        footer={
          <>
            <Button variant="ghost" size="sm" onClick={() => setEditor(null)}>
              Cancel
            </Button>
            <Button size="sm" loading={saving} disabled={!editor?.title.trim() || !editor?.content.trim()} onClick={() => void save()}>
              {editor?.id ? "Save changes" : "Save memory"}
            </Button>
          </>
        }
      >
        {editor ? (
          <div className="space-y-3">
            <label className="block">
              <span className="mb-1.5 block text-xs font-medium text-muted">Title</span>
              <Input
                value={editor.title}
                onChange={(event) => setEditor({ ...editor, title: event.target.value })}
                placeholder="Prefers concise answers"
                maxLength={200}
              />
            </label>
            <label className="block">
              <span className="mb-1.5 block text-xs font-medium text-muted">Category</span>
              <Select value={editor.category} onChange={(event) => setEditor({ ...editor, category: event.target.value })}>
                {categories.map((item) => (
                  <option key={item.id} value={item.id}>
                    {item.label}
                  </option>
                ))}
              </Select>
            </label>
            <label className="block">
              <span className="mb-1.5 block text-xs font-medium text-muted">Content</span>
              <Textarea value={editor.content} onChange={(event) => setEditor({ ...editor, content: event.target.value })} rows={5} maxLength={4000} />
            </label>
          </div>
        ) : null}
      </Modal>

      <Modal
        open={Boolean(confirmDelete)}
        onClose={() => setConfirmDelete(null)}
        title="Delete memory?"
        description={`“${confirmDelete?.title ?? ""}” will be removed permanently.`}
        footer={
          <>
            <Button variant="ghost" size="sm" onClick={() => setConfirmDelete(null)}>
              Keep it
            </Button>
            <Button variant="danger" size="sm" onClick={() => void remove()}>
              Delete
            </Button>
          </>
        }
      >
        <p className="text-xs text-muted">This does not affect your conversations or documents.</p>
      </Modal>
    </div>
  );
}
