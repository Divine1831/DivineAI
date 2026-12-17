"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { Archive, FolderKanban, MessageSquare, Plus, Settings2, Trash2 } from "lucide-react";
import { Badge, Button, Card, EmptyState, IconButton, Input, Modal, Textarea } from "@/components/ui";
import { useSession } from "@/hooks/useSession";
import { useToast } from "@/components/toast";
import { cn, formatRelativeTime } from "@/lib/utils";

interface ProjectRow {
  id: string;
  name: string;
  description: string | null;
  instructions: string | null;
  color: string;
  archived: boolean;
  conversationCount: number;
  createdAt: string;
  updatedAt: string;
}

export default function ProjectsPage() {
  const toast = useToast();
  const { user } = useSession();
  const [projects, setProjects] = useState<ProjectRow[]>([]);
  const [maxProjects, setMaxProjects] = useState(2);
  const [loading, setLoading] = useState(true);
  const [showArchived, setShowArchived] = useState(false);
  const [editor, setEditor] = useState<{ id?: string; name: string; description: string; instructions: string; color: string } | null>(null);
  const [saving, setSaving] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState<ProjectRow | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const response = await fetch(`/api/projects?archived=${showArchived}`);
      const data = (await response.json()) as { projects?: ProjectRow[]; maxProjects?: number };
      setProjects(data.projects ?? []);
      setMaxProjects(data.maxProjects ?? 2);
    } catch {
      toast.error("Could not load projects");
    } finally {
      setLoading(false);
    }
  }, [showArchived, toast]);

  useEffect(() => {
    void load();
  }, [load]);

  const save = async () => {
    if (!editor) return;
    setSaving(true);
    try {
      const response = await fetch(editor.id ? `/api/projects/${editor.id}` : "/api/projects", {
        method: editor.id ? "PATCH" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: editor.name,
          description: editor.description || null,
          instructions: editor.instructions || null,
          color: editor.color,
        }),
      });
      const data = (await response.json()) as { ok: boolean; error?: string };
      if (!response.ok) throw new Error(data.error ?? "Could not save project.");
      toast.success(editor.id ? "Project updated" : "Project created");
      setEditor(null);
      await load();
    } catch (error) {
      toast.error("Could not save project", error instanceof Error ? error.message : undefined);
    } finally {
      setSaving(false);
    }
  };

  const toggleArchive = async (project: ProjectRow) => {
    try {
      const response = await fetch(`/api/projects/${project.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ archived: !project.archived }),
      });
      if (!response.ok) throw new Error("Could not update project.");
      await load();
    } catch (error) {
      toast.error("Could not archive project", error instanceof Error ? error.message : undefined);
    }
  };

  const remove = async () => {
    if (!confirmDelete) return;
    try {
      const response = await fetch(`/api/projects/${confirmDelete.id}`, { method: "DELETE" });
      if (!response.ok) throw new Error("Could not delete project.");
      setProjects((current) => current.filter((item) => item.id !== confirmDelete.id));
      toast.success("Project deleted", "Its conversations were kept and detached.");
    } catch (error) {
      toast.error("Could not delete project", error instanceof Error ? error.message : undefined);
    } finally {
      setConfirmDelete(null);
    }
  };

  return (
    <div className="min-h-0 flex-1 overflow-y-auto">
      <div className="mx-auto w-full max-w-5xl px-4 py-6 sm:px-6">
        <header className="mb-6 flex flex-wrap items-start justify-between gap-4">
          <div>
            <h1 className="flex items-center gap-2 text-2xl font-semibold tracking-tight text-text">
              <FolderKanban className="size-5 text-primary" aria-hidden /> Projects
            </h1>
            <p className="mt-1.5 max-w-2xl text-sm leading-relaxed text-muted">
              Group conversations, files and instructions around a goal. Project instructions apply only inside that project — they never leak into
              unrelated conversations.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <Button
              variant="outline"
              size="sm"
              onClick={() => setShowArchived((value) => !value)}
              icon={<Archive className="size-3.5" />}
              className={cn(showArchived && "border-primary/50 text-primary")}
            >
              {showArchived ? "Showing archived" : "Archived"}
            </Button>
            <Button
              size="sm"
              icon={<Plus className="size-4" />}
              disabled={projects.length >= maxProjects}
              onClick={() => setEditor({ name: "", description: "", instructions: "", color: "#6366F1" })}
            >
              New project
            </Button>
          </div>
        </header>

        {projects.length >= maxProjects ? (
          <p className="mb-4 rounded-xl border border-warning/35 bg-warning/8 p-3 text-xs text-warning">
            Your {user?.plan ?? "free"} plan allows up to {maxProjects} projects. Archive one, delete one, or upgrade in Settings → Billing.
          </p>
        ) : null}

        {loading ? (
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {[0, 1, 2].map((index) => (
              <div key={index} className="skeleton h-32 rounded-2xl" />
            ))}
          </div>
        ) : projects.length === 0 ? (
          <EmptyState
            icon={<FolderKanban className="size-5" />}
            title={showArchived ? "No archived projects" : "No projects yet"}
            description="Create a project to keep related conversations, files and instructions together with shared context."
            action={
              <Button size="sm" icon={<Plus className="size-3.5" />} onClick={() => setEditor({ name: "", description: "", instructions: "", color: "#6366F1" })}>
                Create a project
              </Button>
            }
          />
        ) : (
          <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {projects.map((project) => (
              <li key={project.id}>
                <Card className={cn("flex h-full flex-col p-4 transition hover:border-border-strong", project.archived && "opacity-65")}>
                  <div className="flex items-start gap-3">
                    <span className="mt-1 size-2.5 shrink-0 rounded-full" style={{ backgroundColor: project.color }} aria-hidden />
                    <div className="min-w-0 flex-1">
                      <Link href={`/app/projects/${project.id}`} className="block truncate text-sm font-semibold text-text hover:text-primary">
                        {project.name}
                      </Link>
                      {project.description ? <p className="mt-1 line-clamp-2 text-xs leading-relaxed text-muted">{project.description}</p> : null}
                    </div>
                  </div>
                  <div className="mt-3 flex flex-wrap items-center gap-2 text-[11px] text-faint">
                    <Badge tone="neutral">
                      <MessageSquare className="size-3" aria-hidden /> {project.conversationCount}
                    </Badge>
                    {project.instructions ? <Badge tone="primary">instructions</Badge> : null}
                    {project.archived ? <Badge tone="warning">archived</Badge> : null}
                    <span>Updated {formatRelativeTime(project.updatedAt)}</span>
                  </div>
                  <div className="mt-3 flex items-center gap-1 border-t border-border pt-3">
                    <Button variant="outline" size="xs" className="mr-auto" onClick={() => window.location.assign(`/app/projects/${project.id}`)}>
                      Open
                    </Button>
                    <IconButton
                      label="Edit project"
                      onClick={() =>
                        setEditor({
                          id: project.id,
                          name: project.name,
                          description: project.description ?? "",
                          instructions: project.instructions ?? "",
                          color: project.color,
                        })
                      }
                    >
                      <Settings2 className="size-3.5" />
                    </IconButton>
                    <IconButton label={project.archived ? "Unarchive project" : "Archive project"} onClick={() => void toggleArchive(project)}>
                      <Archive className="size-3.5" />
                    </IconButton>
                    <IconButton label="Delete project" className="hover:text-danger" onClick={() => setConfirmDelete(project)}>
                      <Trash2 className="size-3.5" />
                    </IconButton>
                  </div>
                </Card>
              </li>
            ))}
          </ul>
        )}
      </div>

      <Modal
        open={Boolean(editor)}
        onClose={() => setEditor(null)}
        title={editor?.id ? "Edit project" : "New project"}
        description="Instructions are injected into every conversation inside this project."
        footer={
          <>
            <Button variant="ghost" size="sm" onClick={() => setEditor(null)}>
              Cancel
            </Button>
            <Button size="sm" loading={saving} disabled={!editor?.name.trim()} onClick={() => void save()}>
              {editor?.id ? "Save changes" : "Create project"}
            </Button>
          </>
        }
      >
        {editor ? (
          <div className="space-y-3">
            <label className="block">
              <span className="mb-1.5 block text-xs font-medium text-muted">Name</span>
              <Input value={editor.name} onChange={(event) => setEditor({ ...editor, name: event.target.value })} maxLength={160} placeholder="Thesis research" />
            </label>
            <label className="block">
              <span className="mb-1.5 block text-xs font-medium text-muted">Description</span>
              <Input value={editor.description} onChange={(event) => setEditor({ ...editor, description: event.target.value })} maxLength={2000} placeholder="What this project is for" />
            </label>
            <label className="block">
              <span className="mb-1.5 block text-xs font-medium text-muted">Instructions for DIVINE AI</span>
              <Textarea
                value={editor.instructions}
                onChange={(event) => setEditor({ ...editor, instructions: event.target.value })}
                rows={5}
                maxLength={8000}
                placeholder="Always cite sources. Use British English. Keep answers under 400 words."
              />
            </label>
            <label className="flex items-center gap-2 text-xs font-medium text-muted">
              Colour
              <input
                type="color"
                value={editor.color}
                onChange={(event) => setEditor({ ...editor, color: event.target.value })}
                className="size-8 cursor-pointer rounded border border-border bg-transparent"
                aria-label="Project colour"
              />
            </label>
          </div>
        ) : null}
      </Modal>

      <Modal
        open={Boolean(confirmDelete)}
        onClose={() => setConfirmDelete(null)}
        title="Delete project?"
        description={`“${confirmDelete?.name ?? ""}” will be removed. Conversations are kept but detached from the project.`}
        footer={
          <>
            <Button variant="ghost" size="sm" onClick={() => setConfirmDelete(null)}>
              Keep it
            </Button>
            <Button variant="danger" size="sm" onClick={() => void remove()}>
              Delete project
            </Button>
          </>
        }
      >
        <p className="text-xs text-muted">Files uploaded inside this project are deleted with it.</p>
      </Modal>
    </div>
  );
}
