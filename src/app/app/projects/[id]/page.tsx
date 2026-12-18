"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { ArrowLeft, FileText, FolderKanban, MessageSquare, Plus } from "lucide-react";
import { Badge, Button, Card, EmptyState, Modal, Skeleton } from "@/components/ui";
import { ChatView } from "@/components/chat/chat-view";
import { useToast } from "@/components/toast";
import { formatRelativeTime } from "@/lib/utils";
import type { ConversationSummary } from "@/lib/types";

interface ProjectDetail {
  id: string;
  name: string;
  description: string | null;
  instructions: string | null;
  color: string;
  archived: boolean;
  updatedAt: string;
}
interface DocumentRow {
  id: string;
  name: string;
  sizeBytes: number;
  status: string;
  textLength: number;
}

export default function ProjectDetailPage() {
  const params = useParams<{ id: string }>();
  const id = params?.id ?? "";
  const router = useRouter();
  const toast = useToast();
  const [project, setProject] = useState<ProjectDetail | null>(null);
  const [conversations, setConversations] = useState<ConversationSummary[]>([]);
  const [documents, setDocuments] = useState<DocumentRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [activeConversation, setActiveConversation] = useState<string | null>(null);
  const [showInstructions, setShowInstructions] = useState(false);

  const load = useCallback(async () => {
    if (!id) return;
    setLoading(true);
    try {
      const response = await fetch(`/api/projects/${id}`);
      const data = (await response.json()) as {
        ok: boolean;
        error?: string;
        project?: ProjectDetail;
        conversations?: ConversationSummary[];
        documents?: DocumentRow[];
      };
      if (!response.ok) throw new Error(data.error ?? "Could not load this project.");
      setProject(data.project ?? null);
      setConversations(data.conversations ?? []);
      setDocuments(data.documents ?? []);
    } catch (error) {
      toast.error("Could not load project", error instanceof Error ? error.message : undefined);
      router.push("/app/projects");
    } finally {
      setLoading(false);
    }
  }, [id, router, toast]);

  useEffect(() => {
    void load();
  }, [load]);

  if (loading) {
    return (
      <div className="mx-auto w-full max-w-5xl space-y-4 px-4 py-8 sm:px-6">
        <Skeleton className="h-8 w-64" />
        <Skeleton className="h-40 w-full" />
        <Skeleton className="h-40 w-full" />
      </div>
    );
  }

  if (!project) return null;

  return (
    <div className="flex h-full min-h-0 flex-col overflow-y-auto">
      <div className="mx-auto w-full max-w-5xl px-4 py-6 sm:px-6">
        <Link href="/app/projects" className="mb-4 inline-flex items-center gap-1.5 text-xs text-muted transition hover:text-text">
          <ArrowLeft className="size-3.5" aria-hidden /> All projects
        </Link>

        <header className="mb-5 flex flex-wrap items-start justify-between gap-4">
          <div className="flex items-start gap-3">
            <span className="mt-1.5 size-3 rounded-full" style={{ backgroundColor: project.color }} aria-hidden />
            <div>
              <h1 className="text-2xl font-semibold tracking-tight text-text">{project.name}</h1>
              {project.description ? <p className="mt-1 max-w-2xl text-sm leading-relaxed text-muted">{project.description}</p> : null}
              <p className="mt-1.5 flex flex-wrap items-center gap-2 text-[11px] text-faint">
                <Badge tone="neutral">
                  <MessageSquare className="size-3" aria-hidden /> {conversations.length}
                </Badge>
                <Badge tone="neutral">
                  <FileText className="size-3" aria-hidden /> {documents.length}
                </Badge>
                {project.archived ? <Badge tone="warning">archived</Badge> : null}
                <span>Updated {formatRelativeTime(project.updatedAt)}</span>
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            {project.instructions ? (
              <Button variant="outline" size="sm" onClick={() => setShowInstructions(true)}>
                View instructions
              </Button>
            ) : null}
            <Button size="sm" icon={<Plus className="size-4" />} onClick={() => setActiveConversation(null)}>
              New project chat
            </Button>
          </div>
        </header>

        <Card className="mb-5 p-4">
          <h2 className="mb-3 flex items-center gap-2 text-sm font-semibold text-text">
            <FolderKanban className="size-4 text-primary" aria-hidden /> Project workspace
          </h2>
          <div className="overflow-hidden rounded-xl border border-border">
            <div className="h-[560px]">
              <ChatView
                key={activeConversation ?? "new"}
                conversationId={activeConversation ?? undefined}
                projectId={project.id}
                heading={`Working in “${project.name}”`}
                subheading={
                  project.instructions
                    ? "Project instructions are applied to every answer in this workspace."
                    : "Conversations created here stay inside this project and inherit its context."
                }
                onConversationCreated={(newId) => setActiveConversation(newId)}
                onConversationChanged={() => void load()}
              />
            </div>
          </div>
        </Card>

        <section className="mb-5">
          <h2 className="mb-2 text-sm font-semibold text-text">Conversations in this project</h2>
          {conversations.length === 0 ? (
            <EmptyState icon={<MessageSquare className="size-5" />} title="No conversations yet" description="Start one in the workspace above." />
          ) : (
            <ul className="grid gap-2 sm:grid-cols-2">
              {conversations.map((conversation) => (
                <li key={conversation.id}>
                  <Card className="flex items-center justify-between gap-3 p-3">
                    <div className="min-w-0">
                      <Link href={`/app/c/${conversation.id}`} className="block truncate text-[13px] font-medium text-text hover:text-primary">
                        {conversation.title}
                      </Link>
                      <p className="mt-0.5 text-[11px] text-faint">
                        {conversation.messageCount} messages · {formatRelativeTime(conversation.lastMessageAt)}
                      </p>
                    </div>
                    <Button variant="ghost" size="xs" onClick={() => setActiveConversation(conversation.id)}>
                      Open here
                    </Button>
                  </Card>
                </li>
              ))}
            </ul>
          )}
        </section>

        <section>
          <h2 className="mb-2 text-sm font-semibold text-text">Project files</h2>
          {documents.length === 0 ? (
            <EmptyState
              icon={<FileText className="size-5" />}
              title="No files in this project"
              description="Attach documents from the chat composer — they are linked to this project automatically."
            />
          ) : (
            <ul className="space-y-2">
              {documents.map((document) => (
                <li key={document.id}>
                  <Card className="flex items-center gap-3 p-3">
                    <FileText className="size-4 shrink-0 text-muted" aria-hidden />
                    <span className="min-w-0 flex-1 truncate text-[13px] text-text">{document.name}</span>
                    <span className="text-[11px] text-faint">
                      {document.status} · {document.textLength.toLocaleString()} chars
                    </span>
                  </Card>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>

      <Modal open={showInstructions} onClose={() => setShowInstructions(false)} title="Project instructions" size="md">
        <p className="whitespace-pre-wrap text-sm leading-relaxed text-muted">{project.instructions}</p>
        <p className="mt-3 text-[11px] text-faint">
          These instructions apply only to conversations inside “{project.name}”. They are never used elsewhere in your account.
        </p>
      </Modal>
    </div>
  );
}
