
"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import {
  AlertTriangle,
  FileImage,
  FileText,
  Loader2,
  MessageSquare,
  Send,
  Upload,
  Wand2,
} from "lucide-react";
import { Composer } from "./composer";
import { MessageItem, StreamingPlaceholder } from "./message-item";
import {
  ModeSelect,
  ModelSelect,
  PersonaSelect,
  type ModeMeta,
  type PersonaMeta,
} from "./selectors";
import { Badge, Button, Card, EmptyState, Modal, Skeleton } from "@/components/ui";
import { Logo } from "@/components/brand";
import { useSession } from "@/hooks/useSession";
import { useChatStream } from "@/hooks/useChatStream";
import { useSpeechOutput } from "@/components/voice";
import { useToast } from "@/components/toast";
import { cn, groupByDay } from "@/lib/utils";
import type {
  AiMode,
  MessageView,
  ModelInfo,
  PersonaId,
} from "@/lib/types";

export interface ChatSuggestion {
  title: string;
  prompt: string;
  mode?: AiMode;
  persona?: PersonaId;
}

interface Props {
  conversationId?: string;
  projectId?: string | null;
  presetMode?: AiMode;
  presetPersona?: PersonaId;
  heading?: string;
  subheading?: string;
  suggestions?: ChatSuggestion[];
  lockMode?: boolean;
  onConversationCreated?: (id: string) => void;
  onConversationChanged?: () => void;
}

interface DocumentSummary {
  id: string;
  name: string;
  sizeBytes: number;
  status: string;
  textLength: number;
  mimeType?: string;
}

const DEFAULT_SUGGESTIONS: ChatSuggestion[] = [
  {
    title: "Explain a complex topic",
    prompt:
      "Explain how transformers attend to context, with a small worked example.",
  },
  {
    title: "Write production code",
    prompt:
      "Write a typed Next.js App Router API route with zod validation and streaming output.",
  },
  {
    title: "Plan and structure",
    prompt:
      "Help me plan a 4-week study schedule for learning PostgreSQL deeply.",
  },
  {
    title: "Analyse and compare",
    prompt:
      "Compare REST, GraphQL and gRPC for an internal service mesh. Use a table.",
  },
];

export function ChatView({
  conversationId,
  projectId,
  presetMode,
  presetPersona,
  heading,
  subheading,
  suggestions,
  lockMode,
  onConversationCreated,
  onConversationChanged,
}: Props) {
  const router = useRouter();
  const toast = useToast();
  const { user, refresh } = useSession();
  const { speak, supported: speechSupported } = useSpeechOutput();
  const { state: stream, send, stop, reset } = useChatStream();

  const [activeId, setActiveId] = useState<string | undefined>(conversationId);
  const [title, setTitle] = useState("New conversation");
  const [messages, setMessages] = useState<MessageView[]>([]);
  const [loading, setLoading] = useState(Boolean(conversationId));
  const [loadError, setLoadError] = useState<string | null>(null);
  const [input, setInput] = useState("");

  const [models, setModels] = useState<
    (ModelInfo & { advanced?: boolean; allowed?: boolean })[]
  >([]);

  const [modes, setModes] = useState<ModeMeta[]>([]);
  const [personas, setPersonas] = useState<PersonaMeta[]>([]);

  const [mode, setMode] = useState<AiMode>(
    presetMode ?? user?.settings.defaultMode ?? "fast",
  );

  const [persona, setPersona] = useState<PersonaId>(
    presetPersona ?? user?.settings.defaultPersona ?? "assistant",
  );

  const [modelId, setModelId] = useState<string | null>(
    user?.settings.preferredModelId ?? null,
  );

  const [notice, setNotice] = useState<string | null>(null);
  const [documents, setDocuments] = useState<DocumentSummary[]>([]);
  const [attachments, setAttachments] = useState<DocumentSummary[]>([]);
  const [attachOpen, setAttachOpen] = useState(false);
  const [uploading, setUploading] = useState(false);

  const [editing, setEditing] = useState<{
    id: string;
    content: string;
  } | null>(null);

  const scrollerRef = useRef<HTMLDivElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const submitLockRef = useRef(false);

  /* --------------------------- bootstrap metadata -------------------------- */

  useEffect(() => {
    let cancelled = false;

    (async () => {
      try {
        const response = await fetch("/api/models");

        const data = (await response.json()) as {
          models: (ModelInfo & {
            advanced?: boolean;
            allowed?: boolean;
          })[];
          modes: ModeMeta[];
          personas: PersonaMeta[];
          configuration?: { missing?: string[] };
        };

        if (cancelled) return;

        setModels(data.models ?? []);
        setModes(data.modes ?? []);
        setPersonas(data.personas ?? []);

        if (!data.models?.length) {
          setNotice(
            data.configuration?.missing?.length
              ? `No AI provider is configured on this server yet. Missing: ${data.configuration.missing.join(", ")}.`
              : "No AI provider is configured on this server yet.",
          );
        }

        const allowed = (data.models ?? []).filter(
          (model) => model.allowed !== false,
        );

        if (
          allowed.length &&
          !allowed.some((model) => model.id === modelId)
        ) {
          setModelId(allowed[0].id);
        }
      } catch {
        if (!cancelled) {
          setNotice("Could not load the model catalogue from the server.");
        }
      }
    })();

    return () => {
      cancelled = true;
    };

    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  /* ------------------------------ load thread ----------------------------- */

  const loadConversation = useCallback(
    async (id: string) => {
      setLoading(true);
      setLoadError(null);

      try {
        const response = await fetch(`/api/conversations/${id}`);

        const data = (await response.json()) as {
          ok: boolean;
          error?: string;
          conversation?: {
            title: string;
            mode: AiMode;
            persona: PersonaId;
            modelId: string | null;
          };
          messages?: MessageView[];
        };

        if (!response.ok || !data.ok) {
          throw new Error(
            data.error ?? "Could not load this conversation.",
          );
        }

        setMessages(data.messages ?? []);
        setTitle(data.conversation?.title ?? "Conversation");

        if (data.conversation?.mode && !lockMode) {
          setMode(data.conversation.mode);
        }

        if (data.conversation?.persona) {
          setPersona(data.conversation.persona);
        }

        if (data.conversation?.modelId) {
          setModelId(data.conversation.modelId);
        }
      } catch (error) {
        setLoadError(
          error instanceof Error
            ? error.message
            : "Could not load this conversation.",
        );
      } finally {
        setLoading(false);
      }
    },
    [lockMode],
  );

  useEffect(() => {
    if (!conversationId) {
      setActiveId(undefined);
      setMessages([]);
      setTitle("New conversation");
      setAttachments([]);
      reset();
      return;
    }

    setActiveId(conversationId);
    void loadConversation(conversationId);
  }, [conversationId, loadConversation, reset]);

  /* ---------------------------- load documents ----------------------------- */

  useEffect(() => {
    if (!attachOpen) return;

    let cancelled = false;

    (async () => {
      try {
        const response = await fetch("/api/documents");

        const data = (await response.json()) as {
          documents?: DocumentSummary[];
        };

        if (!cancelled) {
          setDocuments(data.documents ?? []);
        }
      } catch {
        // Document loading errors are handled by the modal UI.
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [attachOpen]);

  /* -------------------------------- autoscroll ----------------------------- */

  useEffect(() => {
    const element = scrollerRef.current;
    if (!element) return;

    element.scrollTop = element.scrollHeight;
  }, [messages.length, stream.text, stream.streaming]);

  /* -------------------------- conversation creation ----------------------- */

  const ensureConversation = useCallback(
    async (): Promise<string | null> => {
      if (activeId) return activeId;

      try {
        const response = await fetch("/api/conversations", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            mode,
            persona,
            modelId,
            projectId: projectId ?? null,
          }),
        });

        const data = (await response.json()) as {
          ok: boolean;
          error?: string;
          conversation?: { id: string };
        };

        if (!response.ok || !data.conversation) {
          throw new Error(
            data.error ?? "Could not start a new conversation.",
          );
        }

        setActiveId(data.conversation.id);
        onConversationCreated?.(data.conversation.id);

        if (!presetMode) {
          router.replace(`/app/c/${data.conversation.id}`, {
            scroll: false,
          });
        }

        return data.conversation.id;
      } catch (error) {
        toast.error(
          "Could not start a conversation",
          error instanceof Error ? error.message : undefined,
        );

        return null;
      }
    },
    [
      activeId,
      mode,
      persona,
      modelId,
      projectId,
      onConversationCreated,
      presetMode,
      router,
      toast,
    ],
  );

  /* ---------------------------------- send --------------------------------- */

  const submit = useCallback(
    async (
      text: string,
      options: {
        regenerate?: boolean;
        documentIds?: string[];
      } = {},
    ) => {
      const payloadText = text.trim();

      const documentIds = options.regenerate
        ? options.documentIds ?? []
        : attachments.map((attachment) => attachment.id);

      // Allow an image or document to be sent without typed text.
      if (
        (!payloadText && documentIds.length === 0) ||
        submitLockRef.current
      ) {
        return;
      }

      // Give the AI an instruction when the user sends only an attachment.
      const messageText =
        payloadText ||
        "Please analyze the attached image or file. Describe what it contains and explain any important details.";

      submitLockRef.current = true;

      try {
        const id = await ensureConversation();
        if (!id) return;

        // Keep attachment metadata for the API and future regeneration.
        const submittedAttachments = options.regenerate
          ? []
          : attachments.map((attachment) => ({
              fileId: attachment.id,
              name: attachment.name,
            }));

        if (!options.regenerate) {
          const optimistic: MessageView = {
            id: `temp-${Date.now()}`,
            role: "user",
            content: messageText,
            status: "complete",
            error: null,
            modelId,
            provider: null,
            mode,
            persona,
            citations: null,
            attachments: attachments.map((attachment) => ({
              id: attachment.id,
              fileId: attachment.id,
              name: attachment.name,
              mimeType: attachment.mimeType,
            })),
            feedback: null,
            promptTokens: 0,
            completionTokens: 0,
            createdAt: new Date().toISOString(),
          };

          setMessages((current) => [
            ...current.filter(
              (message) => !message.id.startsWith("temp-"),
            ),
            optimistic,
          ]);
        }

        setInput("");

        if (!options.regenerate) {
          setAttachments([]);
        }

        const result = await send({
          conversationId: id,
          message: messageText,
          mode,
          persona,
          modelId: modelId ?? undefined,
          documentIds,
          attachments: submittedAttachments,
          regenerate: options.regenerate,
        });

        await loadConversation(id);

        reset();

        void refresh();
        onConversationChanged?.();

        if (result.error) {
          toast.error("DIVINE AI could not answer", result.error);
        }

        return result;
      } finally {
        submitLockRef.current = false;
      }
    },
    [
      attachments,
      ensureConversation,
      loadConversation,
      mode,
      modelId,
      onConversationChanged,
      persona,
      refresh,
      reset,
      send,
      toast,
    ],
  );

  /* ------------------------------- regenerate ------------------------------ */

  const regenerate = useCallback(() => {
    const lastUser = [...messages]
      .reverse()
      .find((message) => message.role === "user");

    if (!lastUser) {
      toast.info(
        "Nothing to regenerate yet",
        "Send a message first.",
      );
      return;
    }

    // Recover attachment IDs from the saved message metadata.
    const messageAttachments = (
      lastUser as MessageView & {
        attachments?: {
          id?: string;
          documentId?: string;
          fileId?: string;
        }[] | null;
      }
    ).attachments;

    const documentIds = (messageAttachments ?? [])
      .map(
        (attachment) =>
          attachment.fileId ??
          attachment.documentId ??
          attachment.id,
      )
      .filter((id): id is string => Boolean(id));

    void submit(lastUser.content, {
      regenerate: true,
      documentIds,
    });
  }, [messages, submit, toast]);

  /* ----------------------------- message actions --------------------------- */

  const patchMessage = useCallback(
    async (messageId: string, body: Record<string, unknown>) => {
      if (!activeId) return;

      try {
        const response = await fetch(
          `/api/conversations/${activeId}/messages/${messageId}`,
          {
            method: "PATCH",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(body),
          },
        );

        if (!response.ok) {
          const data = (await response.json()) as {
            error?: string;
          };

          throw new Error(data.error ?? "Update failed.");
        }
      } catch (error) {
        toast.error(
          "Could not update the message",
          error instanceof Error ? error.message : undefined,
        );
      }
    },
    [activeId, toast],
  );

  const onFeedback = useCallback(
    async (
      message: MessageView,
      rating: "up" | "down",
    ) => {
      const next = message.feedback === rating ? null : rating;

      setMessages((current) =>
        current.map((item) =>
          item.id === message.id
            ? { ...item, feedback: next }
            : item,
        ),
      );

      await patchMessage(message.id, { feedback: next });
    },
    [patchMessage],
  );

  const onDeleteMessage = useCallback(
    async (message: MessageView) => {
      if (!activeId) return;

      await fetch(
        `/api/conversations/${activeId}/messages/${message.id}`,
        { method: "DELETE" },
      );

      setMessages((current) =>
        current.filter((item) => item.id !== message.id),
      );
    },
    [activeId],
  );

  const onSaveEdit = useCallback(async () => {
    if (!editing || !activeId) return;

    await patchMessage(editing.id, {
      content: editing.content,
    });

    const id = editing.id;
    setEditing(null);

    setMessages((current) =>
      current.map((item) =>
        item.id === id
          ? { ...item, content: editing.content }
          : item,
      ),
    );

    void submit(editing.content, {
      regenerate: true,
    });
  }, [activeId, editing, patchMessage, submit]);

  /* ------------------------------ file upload ------------------------------ */

  const uploadDocument = useCallback(
    async (file: File) => {
      setUploading(true);

      try {
        const form = new FormData();
        form.append("file", file);

        if (activeId) {
          form.append("conversationId", activeId);
        }

        if (projectId) {
          form.append("projectId", projectId);
        }

        const response = await fetch("/api/documents", {
          method: "POST",
          body: form,
        });

        const data = (await response.json()) as {
          ok: boolean;
          error?: string;
          document?: DocumentSummary & {
            warning?: string;
          };
        };

        if (!response.ok || !data.document) {
          throw new Error(data.error ?? "Upload failed.");
        }

        setDocuments((current) => [
          data.document as DocumentSummary,
          ...current.filter(
            (item) => item.id !== data.document!.id,
          ),
        ]);

        setAttachments((current) => [
          ...current.filter(
            (item) => item.id !== data.document!.id,
          ),
          data.document as DocumentSummary,
        ]);

        if (data.document.warning) {
          toast.info(
            "Uploaded with a warning",
            data.document.warning,
          );
        } else {
          toast.success(
            "Document ready",
            data.document.name,
          );
        }
      } catch (error) {
        toast.error(
          "Upload failed",
          error instanceof Error
            ? error.message
            : undefined,
        );
      } finally {
        setUploading(false);

        if (fileInputRef.current) {
          fileInputRef.current.value = "";
        }
      }
    },
    [activeId, projectId, toast],
  );

  /* ---------------------------- rendered messages -------------------------- */

  const visibleMessages = useMemo(
    () =>
      messages.filter(
        (message) =>
          message.role === "user" ||
          message.role === "assistant",
      ),
    [messages],
  );

  const streamingMessage: MessageView | null =
    stream.streaming || stream.text || stream.error
      ? {
          id: stream.meta?.messageId ?? "streaming",
          role: "assistant",
          content: stream.text,
          status: stream.error
            ? "error"
            : stream.streaming
              ? "streaming"
              : "complete",
          error: stream.error,
          modelId: stream.meta?.model ?? modelId,
          provider: stream.meta?.provider ?? null,
          mode,
          persona,
          citations: stream.citations.length
            ? stream.citations
            : null,
          attachments: null,
          feedback: null,
          promptTokens: 0,
          completionTokens: 0,
          createdAt: new Date().toISOString(),
        }
      : null;

  const showWelcome =
    visibleMessages.length === 0 &&
    !streamingMessage &&
    !loading;

  const grouped = useMemo(
    () =>
      groupByDay(
        visibleMessages,
        (message) => message.createdAt,
      ),
    [visibleMessages],
  );

  return (
    <div className="flex h-full min-h-0 flex-col">
      {/* Header */}

      <header className="flex flex-wrap items-center gap-2 border-b border-border bg-bg/70 px-3 py-2.5 backdrop-blur sm:px-5">
        <div className="flex min-w-0 flex-1 items-center gap-2">
          <h1 className="truncate text-sm font-semibold text-text">
            {title}
          </h1>

          {projectId ? (
            <Badge tone="accent">project</Badge>
          ) : null}

          {stream.streaming ? (
            <Badge tone="primary">generating</Badge>
          ) : null}
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {!lockMode && modes.length ? (
            <ModeSelect
              modes={modes}
              value={mode}
              onChange={setMode}
            />
          ) : null}

          {personas.length ? (
            <PersonaSelect
              personas={personas}
              value={persona}
              onChange={setPersona}
            />
          ) : null}

          <ModelSelect
            models={models}
            value={modelId}
            onChange={setModelId}
            planRestricted={user?.plan === "free"}
          />
        </div>
      </header>

      {/* Body */}

      <div
        ref={scrollerRef}
        className="min-h-0 flex-1 overflow-y-auto"
      >
        <div className="mx-auto w-full max-w-3xl px-3 pb-6 pt-4 sm:px-5">
          {notice ? (
            <div
              className="mb-4 flex items-start gap-3 rounded-xl border border-warning/35 bg-warning/8 p-3.5"
              role="status"
            >
              <AlertTriangle
                className="mt-0.5 size-4 shrink-0 text-warning"
                aria-hidden
              />

              <div className="text-xs leading-relaxed text-warning">
                <p className="font-medium">
                  Provider configuration required
                </p>

                <p className="mt-1 text-muted">
                  {notice} DIVINE AI never fabricates answers, so
                  chat stays disabled until a key is present.
                </p>
              </div>
            </div>
          ) : null}

          {user && user.quota.blocked ? (
            <div
              className="mb-4 rounded-xl border border-danger/35 bg-danger/8 p-3.5 text-xs leading-relaxed text-danger"
              role="alert"
            >
              <p className="font-medium">
                {user.quota.reason ?? "Usage limit reached."}
              </p>

              <p className="mt-1 text-muted">
                Upgrade from Settings → Billing for higher daily
                and monthly limits.
              </p>
            </div>
          ) : null}

          {loading ? (
            <div className="space-y-4">
              <Skeleton className="h-16 w-2/3" />
              <Skeleton className="h-24 w-full" />
              <Skeleton className="h-16 w-3/4" />
            </div>
          ) : loadError ? (
            <EmptyState
              icon={
                <AlertTriangle className="size-5 text-danger" />
              }
              title="Could not open this conversation"
              description={loadError}
              action={
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() =>
                    activeId && loadConversation(activeId)
                  }
                >
                  Retry
                </Button>
              }
            />
          ) : showWelcome ? (
            <WelcomePanel
              heading={heading}
              subheading={subheading}
              suggestions={
                suggestions ?? DEFAULT_SUGGESTIONS
              }
              modelsAvailable={models.length > 0}
              onPick={(suggestion) => {
                if (suggestion.mode && !lockMode) {
                  setMode(suggestion.mode);
                }

                if (suggestion.persona) {
                  setPersona(suggestion.persona);
                }

                void submit(suggestion.prompt);
              }}
            />
          ) : (
            <div className="space-y-1">
              {Object.entries(grouped).map(([day, items]) => (
                <div key={day}>
                  <div className="sticky top-0 z-10 -mx-1 flex justify-center bg-gradient-to-b from-bg via-bg/95 to-transparent py-2">
                    <span className="rounded-full border border-border bg-surface px-2.5 py-0.5 text-[10px] font-medium uppercase tracking-wider text-faint">
                      {day}
                    </span>
                  </div>

                  {items.map((message, index) => (
                    <MessageItem
                      key={message.id}
                      message={message}
                      isLast={
                        index === items.length - 1 &&
                        !streamingMessage
                      }
                      onRegenerate={
                        !lockMode ? regenerate : undefined
                      }
                      onEdit={
                        message.role === "user"
                          ? () =>
                              setEditing({
                                id: message.id,
                                content: message.content,
                              })
                          : undefined
                      }
                      onDelete={
                        message.id.startsWith("temp-")
                          ? undefined
                          : () =>
                              void onDeleteMessage(message)
                      }
                      onFeedback={
                        message.role === "assistant"
                          ? (rating) =>
                              void onFeedback(message, rating)
                          : undefined
                      }
                      onSpeak={
                        message.role === "assistant" &&
                        speechSupported &&
                        user?.settings.voiceEnabled !== false
                          ? (text) => speak(text)
                          : undefined
                      }
                    />
                  ))}
                </div>
              ))}

              {streamingMessage ? (
                streamingMessage.content ||
                streamingMessage.error ? (
                  <div className="space-y-2">
                    <MessageItem
                      message={streamingMessage}
                      streaming
                      isLast
                    />

                    {stream.tools.length ? (
                      <ToolTrail tools={stream.tools} />
                    ) : null}
                  </div>
                ) : (
                  <StreamingPlaceholder
                    status={stream.status}
                  />
                )
              ) : null}
            </div>
          )}
        </div>
      </div>

      {/* Composer */}

      <div className="border-t border-border bg-bg/80 px-3 pb-3 pt-2 backdrop-blur sm:px-5">
        <div className="mx-auto w-full max-w-3xl">
          <Composer
            value={input}
            onChange={setInput}
            onSend={() => void submit(input)}
            onStop={stop}
            streaming={stream.streaming}
            disabled={models.length === 0}
            sendDisabled={Boolean(user?.quota.blocked)}
            placeholder={
              presetMode === "research"
                ? "What should DIVINE AI research? Sources will be cited…"
                : presetMode === "coding"
                  ? "Describe the code, bug or architecture question…"
                  : "Ask DIVINE AI anything…"
            }
            attachments={attachments.map((attachment) => ({
              id: attachment.id,
              name: attachment.name,
            }))}
            onRemoveAttachment={(id) =>
              setAttachments((current) =>
                current.filter((item) => item.id !== id),
              )
            }
            onAttach={() => setAttachOpen(true)}
            hint={
              user
                ? `${Math.max(
                    0,
                    user.quota.dailyLimit -
                      user.quota.dailyUsed,
                  )} messages left today`
                : undefined
            }
            autoFocus={!conversationId}
          />
        </div>
      </div>

      {/* Attachment modal */}

      <Modal
        open={attachOpen}
        onClose={() => setAttachOpen(false)}
        title="Attach documents"
        description="Uploaded files are private to your account and parsed on the server. Content is treated as untrusted data."
        footer={
          <>
            <Button
              variant="ghost"
              size="sm"
              onClick={() => setAttachOpen(false)}
            >
              Close
            </Button>

            <Button
              size="sm"
              onClick={() => setAttachOpen(false)}
              disabled={!attachments.length}
              icon={<Send className="size-3.5" />}
            >
              Use {attachments.length || ""} file
              {attachments.length === 1 ? "" : "s"}
            </Button>
          </>
        }
      >
        <div className="space-y-4">
          <div className="flex flex-wrap items-center gap-2">
            <input
              ref={fileInputRef}
              type="file"
              className="hidden"
              accept=".pdf,.docx,.txt,.md,.csv,.xlsx,.pptx,.json,.png,.jpg,.jpeg,.webp,.html,.js,.ts,.py,.sql,.php"
              onChange={(event) => {
                const file = event.target.files?.[0];

                if (file) {
                  void uploadDocument(file);
                }
              }}
            />

            <Button
              variant="outline"
              size="sm"
              loading={uploading}
              onClick={() => fileInputRef.current?.click()}
              icon={<Upload className="size-3.5" />}
            >
              Upload a file
            </Button>

            <span className="text-[11px] text-faint">
              PDF, DOCX, TXT, CSV, XLSX, PPTX, images and source
              files.
            </span>
          </div>

          {documents.length === 0 ? (
            <EmptyState
              icon={<FileText className="size-5" />}
              title="No documents yet"
              description="Upload a file to ask questions about it, summarise it or extract structured data."
            />
          ) : (
            <ul className="max-h-72 space-y-1.5 overflow-y-auto">
              {documents.map((document) => {
                const selected = attachments.some(
                  (item) => item.id === document.id,
                );

                const isImage =
                  document.mimeType?.startsWith("image/") ||
                  /\.(png|jpe?g|webp|gif|bmp)$/i.test(
                    document.name,
                  );

                return (
                  <li key={document.id}>
                    <button
                      type="button"
                      onClick={() =>
                        setAttachments((current) =>
                          selected
                            ? current.filter(
                                (item) =>
                                  item.id !== document.id,
                              )
                            : [...current, document],
                        )
                      }
                      className={cn(
                        "flex w-full items-center gap-3 rounded-xl border px-3 py-2.5 text-left transition",
                        selected
                          ? "border-primary/60 bg-primary-soft"
                          : "border-border bg-surface-2 hover:border-border-strong",
                      )}
                      aria-pressed={selected}
                    >
                      {isImage ? (
                        <FileImage
                          className={cn(
                            "size-4 shrink-0",
                            selected
                              ? "text-primary"
                              : "text-muted",
                          )}
                          aria-hidden
                        />
                      ) : (
                        <FileText
                          className={cn(
                            "size-4 shrink-0",
                            selected
                              ? "text-primary"
                              : "text-muted",
                          )}
                          aria-hidden
                        />
                      )}

                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-[13px] font-medium text-text">
                          {document.name}
                        </span>

                        <span className="mt-0.5 block text-[11px] text-faint">
                          {isImage
                            ? "Image ready for AI analysis"
                            : document.status === "ready"
                              ? `${document.textLength.toLocaleString()} characters extracted`
                              : document.status === "limited"
                                ? "Limited text extracted"
                                : "No text extracted"}
                        </span>
                      </span>

                      {selected ? (
                        <Badge tone="primary">
                          attached
                        </Badge>
                      ) : null}
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      </Modal>

      {/* Edit message modal */}

      <Modal
        open={Boolean(editing)}
        onClose={() => setEditing(null)}
        title="Edit your message"
        description="Saving regenerates the answer using the edited message."
        footer={
          <>
            <Button
              variant="ghost"
              size="sm"
              onClick={() => setEditing(null)}
            >
              Cancel
            </Button>

            <Button
              size="sm"
              onClick={() => void onSaveEdit()}
              disabled={!editing?.content.trim()}
            >
              Save and regenerate
            </Button>
          </>
        }
      >
        <textarea
          value={editing?.content ?? ""}
          onChange={(event) =>
            setEditing((current) =>
              current
                ? {
                    ...current,
                    content: event.target.value,
                  }
                : current,
            )
          }
          rows={6}
          className="w-full resize-y rounded-xl border border-border bg-surface-2 p-3 text-sm text-text outline-none focus:border-primary"
          aria-label="Edited message"
        />
      </Modal>

      {stream.error && !stream.streaming ? (
        <div
          className="border-t border-danger/30 bg-danger/8 px-4 py-2 text-center text-xs text-danger"
          role="alert"
        >
          {stream.error}{" "}
          <button
            type="button"
            className="underline decoration-dotted"
            onClick={regenerate}
          >
            Retry
          </button>
        </div>
      ) : null}
    </div>
  );
}

function ToolTrail({
  tools,
}: {
  tools: {
    tool: string;
    status: string;
    output?: string;
  }[];
}) {
  return (
    <div className="ml-11 space-y-1.5">
      {tools.map((tool, index) => (
        <div
          key={`${tool.tool}-${index}`}
          className="flex items-start gap-2 rounded-lg border border-border bg-surface-2 px-2.5 py-1.5 text-[11px] text-muted"
        >
          {tool.status === "running" ? (
            <Loader2
              className="mt-0.5 size-3 animate-spin text-accent"
              aria-hidden
            />
          ) : (
            <Wand2
              className="mt-0.5 size-3 text-primary"
              aria-hidden
            />
          )}

          <span className="min-w-0">
            <span className="font-medium text-text">
              {tool.tool.replace(/_/g, " ")}
            </span>

            {tool.output ? (
              <span className="ml-1.5 text-faint">
                {tool.output.slice(0, 140)}
              </span>
            ) : null}
          </span>
        </div>
      ))}
    </div>
  );
}

function WelcomePanel({
  heading,
  subheading,
  suggestions,
  modelsAvailable,
  onPick,
}: {
  heading?: string;
  subheading?: string;
  suggestions: ChatSuggestion[];
  modelsAvailable: boolean;
  onPick: (suggestion: ChatSuggestion) => void;
}) {
  return (
    <div className="flex flex-col items-center gap-6 py-8 text-center animate-slide-up sm:py-14">
      <div className="flex flex-col items-center gap-3">
        <Logo size={44} />

        <div>
          <h2 className="text-2xl font-semibold tracking-tight text-text sm:text-3xl">
            {heading ?? "Meet Your New Intelligence."}
          </h2>

          <p className="mx-auto mt-2 max-w-xl text-sm leading-relaxed text-muted">
            {subheading ??
              "One intelligent platform to think, learn, research, code, create, and accomplish more."}
          </p>
        </div>
      </div>

      <div className="grid w-full gap-2.5 sm:grid-cols-2">
        {suggestions.map((suggestion) => (
          <button
            key={suggestion.title}
            type="button"
            disabled={!modelsAvailable}
            onClick={() => onPick(suggestion)}
            className="group flex items-start gap-3 rounded-xl border border-border bg-surface-2 p-3.5 text-left transition hover:border-primary/50 hover:bg-surface disabled:cursor-not-allowed disabled:opacity-60"
          >
            <span className="mt-0.5 grid size-7 shrink-0 place-items-center rounded-lg border border-border bg-surface text-primary transition group-hover:border-primary/40">
              <MessageSquare
                className="size-3.5"
                aria-hidden
              />
            </span>

            <span className="min-w-0">
              <span className="block text-[13px] font-medium text-text">
                {suggestion.title}
              </span>

              <span className="mt-1 block line-clamp-2 text-xs leading-relaxed text-muted">
                {suggestion.prompt}
              </span>
            </span>
          </button>
        ))}
      </div>

      {!modelsAvailable ? (
        <Card className="w-full max-w-lg border-warning/35 bg-warning/6 p-4 text-left">
          <p className="text-xs leading-relaxed text-muted">
            <span className="font-semibold text-warning">
              Chat is waiting on configuration.
            </span>{" "}
            Add an AI provider key to the server environment
            (OPENAI_API_KEY, ANTHROPIC_API_KEY or GEMINI_API_KEY)
            and reload. DIVINE AI will not invent answers while
            no model is reachable.
          </p>
        </Card>
      ) : null}
    </div>
  );
}
