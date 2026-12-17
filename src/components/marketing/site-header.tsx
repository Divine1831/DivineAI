"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Menu, Moon, Sun, X } from "lucide-react";
import { Logo } from "@/components/brand";
import { Button } from "@/components/ui";
import { useSession } from "@/hooks/useSession";
import { useTheme } from "@/hooks/useTheme";
import { cn } from "@/lib/utils";

const LINKS = [
  { href: "/#features", label: "Features" },
  { href: "/#models", label: "Models" },
  { href: "/pricing", label: "Pricing" },
  { href: "/about", label: "About" },
];

export function SiteHeader() {
  const pathname = usePathname();
  const { user, loading } = useSession();
  const { theme, setTheme } = useTheme();
  const [scrolled, setScrolled] = useState(false);
  const [open, setOpen] = useState(false);

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 8);
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  useEffect(() => setOpen(false), [pathname]);

  return (
    <header
      className={cn(
        "sticky top-0 z-50 w-full border-b transition-all duration-200",
        scrolled ? "glass border-border" : "border-transparent bg-transparent",
      )}
    >
      <div className="mx-auto flex h-16 w-full max-w-6xl items-center gap-3 px-4 sm:px-6">
        <Link href="/" className="flex items-center gap-2.5" aria-label="DIVINE AI home">
          <Logo size={30} />
          <span className="flex flex-col leading-none">
            <span className="text-[15px] font-semibold tracking-[0.14em] text-text">DIVINE AI</span>
            <span className="mt-1 hidden text-[9px] uppercase tracking-[0.18em] text-faint sm:block">Intelligence Without Limits</span>
          </span>
        </Link>

        <nav className="ml-6 hidden items-center gap-1 md:flex" aria-label="Main">
          {LINKS.map((link) => (
            <Link
              key={link.href}
              href={link.href}
              className="rounded-lg px-3 py-2 text-[13px] font-medium text-muted transition hover:bg-surface-3/60 hover:text-text"
            >
              {link.label}
            </Link>
          ))}
        </nav>

        <div className="ml-auto flex items-center gap-2">
          <button
            type="button"
            onClick={() => setTheme(theme === "dark" ? "light" : "dark")}
            aria-label={theme === "dark" ? "Switch to light mode" : "Switch to dark mode"}
            className="grid size-9 place-items-center rounded-lg text-muted transition hover:bg-surface-3 hover:text-text"
          >
            {theme === "dark" ? <Sun className="size-4" /> : <Moon className="size-4" />}
          </button>

          {!loading && user ? (
            <Button size="sm" onClick={() => window.location.assign("/app")}>
              Open workspace
            </Button>
          ) : (
            <>
              <Link href="/login" className="hidden text-[13px] font-medium text-muted transition hover:text-text sm:inline">
                Login
              </Link>
              <Link href="/register">
                <Button size="sm">Get Started</Button>
              </Link>
            </>
          )}

          <button
            type="button"
            onClick={() => setOpen((value) => !value)}
            aria-label={open ? "Close menu" : "Open menu"}
            aria-expanded={open}
            className="grid size-9 place-items-center rounded-lg text-muted transition hover:bg-surface-3 hover:text-text md:hidden"
          >
            {open ? <X className="size-4" /> : <Menu className="size-4" />}
          </button>
        </div>
      </div>

      {open ? (
        <div className="border-t border-border bg-bg px-4 py-3 md:hidden animate-slide-up">
          <nav className="flex flex-col" aria-label="Mobile">
            {LINKS.map((link) => (
              <Link key={link.href} href={link.href} className="rounded-lg px-2 py-2.5 text-sm font-medium text-muted transition hover:bg-surface-3 hover:text-text">
                {link.label}
              </Link>
            ))}
            <Link href="/login" className="rounded-lg px-2 py-2.5 text-sm font-medium text-muted transition hover:bg-surface-3 hover:text-text">
              Login
            </Link>
          </nav>
        </div>
      ) : null}
    </header>
  );
}
