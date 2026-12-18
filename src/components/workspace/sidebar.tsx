
"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  Archive,
  ChevronsLeft,
  Code2,
  FileText,
  FolderKanban,
  ImageIcon,
  LogOut,
  Menu,
  Moon,
  MoreHorizontal,
  Pencil,
  Pin,
  PinOff,
  Plus,
  Search,
  Settings as SettingsIcon,
  Shield,
  Sun,
  Telescope,
  Brain,
  Trash2,
  X,
} from "lucide-react";
import { Logo } from "@/components/brand";
import { Badge, Button, IconButton, Input, Meter, Modal } from "@/components/ui";
import { useSession } from "@/hooks/useSession";
import { useTheme } from "@/hooks/useTheme";
import { useToast } from "@/components/toast";
import { cn, groupByDay, initials } from "@/lib/utils";
import type { ConversationSummary } from "@/lib/types";

const NAV = [
  { href: "/app", label: "New Chat", icon: Plus, exact: true },
  { href: "/app/research", label: "AI Research", icon: Telescope },
  { href: "/app/coding", label: "Coding Studio", icon: Code2 },
  { href: "/app/documents", label: "Document Intelligence", icon: FileText },
  { href: "/app/images", label: "Image Studio", icon: ImageIcon },
  { href: "/app/projects", label: "Projects", icon: FolderKanban },
  { href: "/app/memory", label: "Memory", icon: Brain },
  { href: "/app/settings", label: "Settings", icon: SettingsIcon },
];

export function Sidebar({ onNavigate }: { onNavigate?: () => void }) {
  const pathname = usePathname();
  const router = useRouter();
  const { user, signOut } = useSession();
  const { theme, setTheme } = useTheme();
  const toast = useToast();

  const [conversations, setConversations] = useState<ConversationSummary[]>([]);
  const [query, setQuery] = useState("");
  const [loading, setLoading] = useState(true);
  const [collapsed, setCollapsed] = useState(false);
  const [menuFor, setMenuFor] = useState<string | null>(null);
  const [renaming, setRenaming] = useState<{ id: string; title: string } | null>(null);
  const [confirmDelete, setConfirmDelete] = useState<ConversationSummary | null>(null);
  const [showArchived, setShowArchived] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);

  const load = useCallback(
    async (search = query, archived = showArchived) => {
      setLoading(true);

      try {
        const params = new URLSearchParams();

        if (search) params.set("search", search);
        if (archived) params.set("archived", "true");

        const response = await fetch(`/api/conversations?${params.toString()}`);

        if (!response.ok) {
          throw new Error("Could not fetch conversations.");
        }

        const data = (await response.json()) as {
          conversations?: ConversationSummary[];
        };

        setConversations(data.conversations ?? []);
      } catch {
        toast.error("Could not load conversations");
      } finally {
        setLoading(false);
      }
    },
    [query, showArchived, toast],
  );

  useEffect(() => {
    void load("", showArchived);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [showArchived]);

  useEffect(() => {
    const timer = setTimeout(() => void load(query, showArchived), 250);

    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [query]);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        document.getElementById("conversation-search")?.focus();
      }
    };

    window.addEventListener("keydown", onKey);

    return () => window.removeEventListener("keydown", onKey);
  }, []);

  useEffect(() => {
    const onClick = (event: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(event.target as Node)) {
        setMenuFor(null);
      }
    };

    document.addEventListener("mousedown", onClick);

    return () => document.removeEventListener("mousedown", onClick);
  }, []);

  const grouped = useMemo(
    () => groupByDay(conversations, (item) => item.lastMessageAt),
    [conversations],
  );

  const patch = async (id: string, body: Record<string, unknown>) => {
    try {
      const response = await fetch(`/api/conversations/${id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });

      if (!response.ok) {
        const data = (await response.json()) as { error?: string };
        throw new Error(data.error ?? "Update failed.");
      }

      await load(query, showArchived);
    } catch (error) {
      toast.error(
        "Could not update conversation",
        error instanceof Error ? error.message : undefined,
      );
    }
  };

  const remove = async () => {
    if (!confirmDelete) return;

    try {
      const response = await fetch(`/api/conversations/${confirmDelete.id}`, {
        method: "DELETE",
      });

      if (!response.ok) throw new Error("Delete failed.");

      setConversations((current) =>
        current.filter((item) => item.id !== confirmDelete.id),
      );

      toast.success("Conversation deleted");

      if (pathname === `/app/c/${confirmDelete.id}`) {
        router.push("/app");
      }
    } catch (error) {
      toast.error(
        "Could not delete conversation",
        error instanceof Error ? error.message : undefined,
      );
    } finally {
      setConfirmDelete(null);
    }
  };

  const quota = user?.quota;

  return (
    <aside
      className={cn(
        "flex h-full min-h-0 w-full shrink-0 flex-col overflow-hidden border-r border-border bg-bg-secondary transition-[width] duration-200",
        collapsed ? "sm:w-[68px]" : "sm:w-[286px]",
      )}
      aria-label="Workspace navigation"
    >
      {/* BRAND */}
      <div
        className={cn(
          "flex shrink-0 items-center gap-2 px-3 py-3",
          collapsed && "justify-center px-0",
        )}
      >
        <Link
          href="/app"
          onClick={onNavigate}
          className="flex min-w-0 items-center gap-2.5"
          aria-label="DIVINE AI home"
        >
          <Logo size={28} />

          {!collapsed ? (
            <span className="min-w-0">
              <span className="block truncate text-[13px] font-semibold tracking-[0.14em] text-text">
                DIVINE AI
              </span>
              <span className="block truncate text-[10px] uppercase tracking-[0.16em] text-faint">
                Intelligence Without Limits
              </span>
            </span>
          ) : null}
        </Link>

        <div className="ml-auto flex items-center gap-1">
          {!collapsed ? (
            <IconButton
              label="Collapse sidebar"
              onClick={() => setCollapsed(true)}
              className="hidden sm:inline-flex"
            >
              <ChevronsLeft className="size-4" />
            </IconButton>
          ) : (
            <IconButton
              label="Expand sidebar"
              onClick={() => setCollapsed(false)}
              className="hidden sm:inline-flex"
            >
              <ChevronsLeft className="size-4 rotate-180" />
            </IconButton>
          )}
        </div>
      </div>

      {!collapsed ? (
        <>
          {/* NEW CHAT */}
          <div className="shrink-0 px-3">
            <Button
              className="w-full"
              size="sm"
              icon={<Plus className="size-4" />}
              onClick={() => {
                router.push("/app");
                onNavigate?.();
              }}
            >
              New Chat
            </Button>
          </div>

          {/* SEARCH */}
          <div className="shrink-0 px-3 pt-3">
            <div className="relative">
              <Search
                className="pointer-events-none absolute left-2.5 top-1/2 size-3.5 -translate-y-1/2 text-faint"
                aria-hidden
              />

              <Input
                id="conversation-search"
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                placeholder="Search conversations  ⌘K"
                className="h-9 pl-8 text-[13px]"
                aria-label="Search conversations"
              />
            </div>
          </div>

          {/* MAIN NAVIGATION */}
          <nav
            className="mt-3 shrink-0 space-y-0.5 px-2"
            aria-label="Workspaces"
          >
            {NAV.map((item) => {
              const active = item.exact
                ? pathname === item.href
                : pathname.startsWith(item.href);

              const Icon = item.icon;

              return (
                <Link
                  key={item.href}
                  href={item.href}
                  onClick={onNavigate}
                  aria-current={active ? "page" : undefined}
                  className={cn(
                    "flex min-h-10 items-center gap-2.5 rounded-lg px-2.5 py-2 text-[13px] font-medium transition",
                    active
                      ? "bg-primary-soft text-text"
                      : "text-muted hover:bg-surface-3/60 hover:text-text",
                  )}
                >
                  <Icon
                    className={cn(
                      "size-4 shrink-0",
                      active ? "text-primary" : "text-faint",
                    )}
                    aria-hidden
                  />
                  <span className="truncate">{item.label}</span>
                </Link>
              );
            })}

            {user?.role === "admin" ? (
              <Link
                href="/admin"
                onClick={onNavigate}
                className="flex min-h-10 items-center gap-2.5 rounded-lg px-2.5 py-2 text-[13px] font-medium text-muted transition hover:bg-surface-3/60 hover:text-text"
              >
                <Shield className="size-4 shrink-0 text-faint" aria-hidden />
                Admin Dashboard
              </Link>
            ) : null}
          </nav>

          {/* CHAT HISTORY */}
          <div className="mt-3 flex min-h-[180px] flex-1 flex-col overflow-hidden border-t border-border pt-2">
            <div className="flex shrink-0 items-center justify-between gap-2 px-4 pb-2">
              <h2 className="truncate text-[11px] font-bold uppercase tracking-wider text-text">
                {showArchived ? "Archived chats" : "Recent conversations"}
              </h2>

              <button
                type="button"
                onClick={() => setShowArchived((value) => !value)}
                className={cn(
                  "inline-flex min-h-9 shrink-0 items-center gap-1 rounded-md px-1.5 py-1 text-[11px] font-medium text-muted transition hover:bg-surface-3 hover:text-text",
                  showArchived && "text-primary",
                )}
                aria-pressed={showArchived}
              >
                <Archive className="size-3" aria-hidden />
                {showArchived ? "Recent" : "Archived"}
              </button>
            </div>

            <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-2 pb-3">
              {loading ? (
                <ul className="space-y-1.5 px-1">
                  {[0, 1, 2, 3].map((index) => (
                    <li key={index} className="skeleton h-9 rounded-lg" />
                  ))}
                </ul>
              ) : conversations.length === 0 ? (
                <div className="px-3 py-6 text-center">
                  <Archive className="mx-auto mb-2 size-5 text-faint" />

                  <p className="text-xs font-medium text-muted">
                    {query
                      ? `No conversations match "${query}".`
                      : showArchived
                        ? "No archived conversations."
                        : "No conversations yet."}
                  </p>

                  {!query && !showArchived ? (
                    <p className="mt-1 text-[11px] text-faint">
                      Your chats will appear here automatically.
                    </p>
                  ) : null}
                </div>
              ) : (
                Object.entries(grouped).map(([day, items]) => (
                  <div key={day} className="mb-3">
                    <p className="px-2.5 py-2 text-[10px] font-semibold uppercase tracking-wider text-faint">
                      {day}
                    </p>

                    <ul className="space-y-1">
                      {items.map((conversation) => {
                        const active =
                          pathname === `/app/c/${conversation.id}`;

                        return (
                          <li
                            key={conversation.id}
                            className="group relative"
                          >
                            <Link
                              href={`/app/c/${conversation.id}`}
                              onClick={onNavigate}
                              title={conversation.title}
                              className={cn(
                                "flex min-h-10 items-center gap-2 rounded-lg border border-transparent py-2 pl-2.5 pr-9 text-[13px] font-medium transition",
                                active
                                  ? "border-primary/20 bg-primary-soft text-text"
                                  : "text-text hover:border-border hover:bg-surface-3",
                                conversation.archived && "opacity-60",
                              )}
                            >
                              {conversation.pinned ? (
                                <Pin
                                  className="size-3 shrink-0 text-primary"
                                  aria-label="Pinned"
                                />
                              ) : null}

                              <span className="min-w-0 flex-1 truncate">
                                {conversation.title || "New conversation"}
                              </span>
                            </Link>

                            <button
                              type="button"
                              onClick={() =>
                                setMenuFor(
                                  menuFor === conversation.id
                                    ? null
                                    : conversation.id,
                                )
                              }
                              aria-label={`Actions for ${conversation.title}`}
                              className="absolute right-1.5 top-1/2 -translate-y-1/2 rounded-md p-2 text-muted transition hover:bg-surface hover:text-text sm:opacity-0 sm:group-hover:opacity-100"
                              data-open={menuFor === conversation.id}
                            >
                              <MoreHorizontal className="size-3.5" />
                            </button>

                            {menuFor === conversation.id ? (
                              <div
                                ref={menuRef}
                                className="absolute right-1 top-8 z-50 w-44 overflow-hidden rounded-xl border border-border bg-surface p-1 shadow-[0_20px_50px_-20px_rgba(2,6,23,0.9)]"
                                role="menu"
                              >
                                <MenuItem
                                  icon={conversation.pinned ? PinOff : Pin}
                                  label={conversation.pinned ? "Unpin" : "Pin"}
                                  onClick={() => {
                                    setMenuFor(null);
                                    void patch(conversation.id, {
                                      pinned: !conversation.pinned,
                                    });
                                  }}
                                />

                                <MenuItem
                                  icon={Pencil}
                                  label="Rename"
                                  onClick={() => {
                                    setMenuFor(null);
                                    setRenaming({
                                      id: conversation.id,
                                      title: conversation.title,
                                    });
                                  }}
                                />

                                <MenuItem
                                  icon={Archive}
                                  label={
                                    conversation.archived
                                      ? "Unarchive"
                                      : "Archive"
                                  }
                                  onClick={() => {
                                    setMenuFor(null);
                                    void patch(conversation.id, {
                                      archived: !conversation.archived,
                                    });
                                  }}
                                />

                                <MenuItem
                                  icon={Trash2}
                                  label="Delete"
                                  tone="danger"
                                  onClick={() => {
                                    setMenuFor(null);
                                    setConfirmDelete(conversation);
                                  }}
                                />
                              </div>
                            ) : null}
                          </li>
                        );
                      })}
                    </ul>
                  </div>
                ))
              )}
            </div>
          </div>

          {/* USER ACCOUNT AND USAGE */}
          <div className="shrink-0 border-t border-border bg-bg-secondary px-3 py-3 pb-[max(12px,env(safe-area-inset-bottom))]">
            {quota ? (
              <div className="mb-3 space-y-2">
                <Meter
                  label={`Daily messages · ${quota.plan}`}
                  value={quota.dailyUsed}
                  max={quota.dailyLimit}
                  tone={
                    quota.dailyUsed / Math.max(1, quota.dailyLimit) > 0.85
                      ? "danger"
                      : "primary"
                  }
                />

                <Link
                  href="/app/settings"
                  onClick={onNavigate}
                  className="text-[11px] text-faint underline-offset-2 hover:text-accent hover:underline"
                >
                  Manage plan and usage
                </Link>
              </div>
            ) : null}

            <div className="flex items-center gap-2">
              <span className="grid size-8 shrink-0 place-items-center rounded-full border border-border bg-surface-3 text-[11px] font-semibold text-muted">
                {initials(user?.displayName ?? user?.name, user?.email)}
              </span>

              <div className="min-w-0 flex-1">
                <p className="truncate text-[13px] font-medium text-text">
                  {user?.displayName ?? user?.name ?? user?.email}
                </p>

                <p className="flex items-center gap-1 truncate text-[11px] text-faint">
                  {user?.email}
                  {user?.emailVerified ? null : (
                    <Badge tone="warning">unverified</Badge>
                  )}
                </p>
              </div>

              <IconButton
                label={
                  theme === "dark"
                    ? "Switch to light mode"
                    : "Switch to dark mode"
                }
                onClick={() =>
                  setTheme(theme === "dark" ? "light" : "dark")
                }
              >
                {theme === "dark" ? (
                  <Sun className="size-4" />
                ) : (
                  <Moon className="size-4" />
                )}
              </IconButton>

              <IconButton
                label="Sign out"
                onClick={async () => {
                  await signOut();
                  router.push("/");
                }}
              >
                <LogOut className="size-4" />
              </IconButton>
            </div>
          </div>
        </>
      ) : (
        <nav
          className="mt-2 flex flex-col items-center gap-1 px-2"
          aria-label="Collapsed navigation"
        >
          {NAV.map((item) => {
            const Icon = item.icon;

            const active = item.exact
              ? pathname === item.href
              : pathname.startsWith(item.href);

            return (
              <Link
                key={item.href}
                href={item.href}
                title={item.label}
                aria-label={item.label}
                onClick={onNavigate}
                className={cn(
                  "grid size-10 place-items-center rounded-lg transition",
                  active
                    ? "bg-primary-soft text-primary"
                    : "text-muted hover:bg-surface-3 hover:text-text",
                )}
              >
                <Icon className="size-4" aria-hidden />
              </Link>
            );
          })}
        </nav>
      )}

      {/* RENAME DIALOG */}
      <Modal
        open={Boolean(renaming)}
        onClose={() => setRenaming(null)}
        title="Rename conversation"
        footer={
          <>
            <Button
              variant="ghost"
              size="sm"
              onClick={() => setRenaming(null)}
            >
              Cancel
            </Button>

            <Button
              size="sm"
              disabled={!renaming?.title.trim()}
              onClick={async () => {
                if (!renaming) return;

                await patch(renaming.id, {
                  title: renaming.title.trim(),
                });

                setRenaming(null);
              }}
            >
              Save
            </Button>
          </>
        }
      >
        <Input
          value={renaming?.title ?? ""}
          onChange={(event) =>
            setRenaming((current) =>
              current
                ? { ...current, title: event.target.value }
                : current,
            )
          }
          maxLength={200}
          aria-label="Conversation title"
        />
      </Modal>

      {/* DELETE DIALOG */}
      <Modal
        open={Boolean(confirmDelete)}
        onClose={() => setConfirmDelete(null)}
        title="Delete conversation?"
        description={`"${confirmDelete?.title ?? ""}" and all of its messages will be permanently removed. This cannot be undone.`}
        footer={
          <>
            <Button
              variant="ghost"
              size="sm"
              onClick={() => setConfirmDelete(null)}
            >
              Keep it
            </Button>

            <Button
              variant="danger"
              size="sm"
              onClick={() => void remove()}
            >
              Delete permanently
            </Button>
          </>
        }
      >
        <p className="text-xs leading-relaxed text-muted">
          Documents, memories and projects are stored separately and are not
          deleted with a conversation.
        </p>
      </Modal>
    </aside>
  );
}

function MenuItem({
  icon: Icon,
  label,
  onClick,
  tone,
}: {
  icon: typeof Pin;
  label: string;
  onClick: () => void;
  tone?: "danger";
}) {
  return (
    <button
      type="button"
      role="menuitem"
      onClick={onClick}
      className={cn(
        "flex min-h-10 w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-[13px] transition hover:bg-surface-3",
        tone === "danger"
          ? "text-danger hover:bg-danger/10"
          : "text-muted hover:text-text",
      )}
    >
      <Icon className="size-3.5" aria-hidden />
      {label}
    </button>
  );
}

/** Responsive mobile shell: hamburger opens the sidebar in a drawer. */
export function MobileSidebar({
  children,
}: {
  children: React.ReactNode;
}) {
  const [open, setOpen] = useState(false);

  useEffect(() => {
    if (!open) return;

    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpen(false);
    };

    window.addEventListener("keydown", onKeyDown);

    return () => {
      document.body.style.overflow = previousOverflow;
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [open]);

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="fixed left-4 top-4 z-50 grid size-11 place-items-center rounded-xl border border-border bg-surface text-text shadow-lg lg:hidden"
        aria-label="Open navigation"
        aria-expanded={open}
        aria-controls="mobile-navigation-drawer"
      >
        <Menu className="size-5" />
      </button>

      {open ? (
        <div className="fixed inset-0 z-[100] lg:hidden">
          <button
            type="button"
            className="absolute inset-0 size-full bg-black/65 backdrop-blur-sm"
            onClick={() => setOpen(false)}
            aria-label="Close navigation"
          />

          <div
            id="mobile-navigation-drawer"
            className="absolute inset-y-0 left-0 w-[88%] max-w-[340px] overflow-hidden shadow-2xl"
          >
            <div className="h-full w-full">
              {children}
            </div>
          </div>

          <button
            type="button"
            onClick={() => setOpen(false)}
            className="absolute right-4 top-4 z-[101] grid size-10 place-items-center rounded-full border border-white/20 bg-surface text-text"
            aria-label="Close navigation"
          >
            <X className="size-5" />
          </button>
        </div>
      ) : null}
    </>
  );
}
