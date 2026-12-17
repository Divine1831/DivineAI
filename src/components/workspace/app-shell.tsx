"use client";

import { useState, type ReactNode } from "react";
import { Menu, X } from "lucide-react";
import { cn } from "@/lib/utils";

/**
 * Two-column workspace shell.
 * Desktop: persistent (collapsible) sidebar. Mobile: slide-over drawer.
 */
export function AppShell({ sidebar, children }: { sidebar: ReactNode; children: ReactNode }) {
  const [mobileOpen, setMobileOpen] = useState(false);

  return (
    <div className="flex h-[100dvh] w-full overflow-hidden bg-bg">
      <div className="hidden lg:flex">{sidebar}</div>

      {mobileOpen ? (
        <div className="fixed inset-0 z-50 lg:hidden">
          <div className="absolute inset-0 bg-[#04070d]/70 backdrop-blur-sm animate-fade-in" onClick={() => setMobileOpen(false)} aria-hidden />
          <div className="absolute inset-y-0 left-0 w-[86%] max-w-[300px] animate-slide-up">{sidebar}</div>
          <button
            type="button"
            onClick={() => setMobileOpen(false)}
            aria-label="Close navigation"
            className="absolute right-4 top-4 grid size-9 place-items-center rounded-full border border-border bg-surface text-muted"
          >
            <X className="size-4" />
          </button>
        </div>
      ) : null}

      <div className="flex min-w-0 flex-1 flex-col">
        <button
          type="button"
          onClick={() => setMobileOpen(true)}
          className={cn(
            "fixed bottom-5 right-5 z-40 grid size-12 place-items-center rounded-full border border-border bg-surface text-text",
            "shadow-[0_16px_40px_-12px_rgba(2,6,23,0.85)] lg:hidden",
          )}
          aria-label="Open navigation"
          aria-expanded={mobileOpen}
        >
          <Menu className="size-5" />
        </button>
        <main className="flex min-h-0 flex-1 flex-col">{children}</main>
      </div>
    </div>
  );
}
