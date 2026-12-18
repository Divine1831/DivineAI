
"use client";

import { useState, type ReactNode } from "react";
import { Menu, X } from "lucide-react";
import { cn } from "@/lib/utils";

export function AppShell({
  sidebar,
  children,
}: {
  sidebar: ReactNode;
  children: ReactNode;
}) {
  const [mobileOpen, setMobileOpen] = useState(false);

  return (
    <div className="flex h-dvh w-full overflow-hidden bg-bg">

      {/* Desktop sidebar */}
      <div className="hidden h-full shrink-0 lg:flex">
        {sidebar}
      </div>

      {/* Mobile sidebar drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-[100] lg:hidden">

          <div
            className="absolute inset-0 bg-[#04070d]/70 backdrop-blur-sm"
            onClick={() => setMobileOpen(false)}
            aria-hidden="true"
          />

          <div className="absolute inset-y-0 left-0 z-[101] w-[86%] max-w-[300px] overflow-hidden bg-surface shadow-2xl">
            {sidebar}
          </div>

          <button
            type="button"
            onClick={() => setMobileOpen(false)}
            aria-label="Close navigation"
            className="absolute right-4 top-4 z-[102] grid size-10 place-items-center rounded-full border border-border bg-surface text-text shadow-lg"
          >
            <X className="size-5" />
          </button>
        </div>
      )}

      {/* Main workspace */}
      <div className="relative flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden">

        {/* Mobile navigation button */}
        <button
          type="button"
          onClick={() => setMobileOpen(true)}
          className={cn(
            "fixed left-4 top-4 z-40 grid size-10 place-items-center",
            "rounded-full border border-border bg-surface text-text",
            "shadow-lg lg:hidden"
          )}
          aria-label="Open navigation"
          aria-expanded={mobileOpen}
        >
          <Menu className="size-5" />
        </button>

        {/* Chat content */}
        <main className="flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden">
          {children}
        </main>

      </div>
    </div>
  );
}
