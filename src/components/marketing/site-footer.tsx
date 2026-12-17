import Link from "next/link";
import { Logo } from "@/components/brand";

const COLUMNS = [
  {
    title: "Product",
    links: [
      { href: "/#features", label: "Features" },
      { href: "/#modes", label: "AI modes" },
      { href: "/#models", label: "Models" },
      { href: "/pricing", label: "Pricing" },
      { href: "/app", label: "Workspace" },
    ],
  },
  {
    title: "Workspaces",
    links: [
      { href: "/app/research", label: "AI Research" },
      { href: "/app/coding", label: "Coding Studio" },
      { href: "/app/documents", label: "Document Intelligence" },
      { href: "/app/images", label: "Image Studio" },
      { href: "/app/memory", label: "Memory" },
    ],
  },
  {
    title: "Company",
    links: [
      { href: "/about", label: "About" },
      { href: "/privacy", label: "Privacy Policy" },
      { href: "/terms", label: "Terms of Service" },
      { href: "/admin/login", label: "Administrator" },
    ],
  },
];

export function SiteFooter() {
  return (
    <footer className="border-t border-border bg-bg-secondary">
      <div className="mx-auto w-full max-w-6xl px-4 py-12 sm:px-6">
        <div className="grid gap-10 md:grid-cols-[1.4fr_repeat(3,1fr)]">
          <div>
            <Link href="/" className="flex items-center gap-2.5" aria-label="DIVINE AI home">
              <Logo size={30} />
              <span className="text-[15px] font-semibold tracking-[0.14em] text-text">DIVINE AI</span>
            </Link>
            <p className="mt-3 max-w-xs text-[13px] leading-relaxed text-muted">
              A public artificial intelligence platform for thinking, learning, researching, building and creating — with per-user isolation,
              server-enforced limits and honest reporting of what is configured.
            </p>
            <p className="mt-4 text-[11px] uppercase tracking-[0.16em] text-faint">Intelligence Without Limits</p>
          </div>
          {COLUMNS.map((column) => (
            <nav key={column.title} aria-label={column.title}>
              <h3 className="text-[12px] font-semibold uppercase tracking-wider text-faint">{column.title}</h3>
              <ul className="mt-3 space-y-2">
                {column.links.map((link) => (
                  <li key={link.href}>
                    <Link href={link.href} className="text-[13px] text-muted transition hover:text-text">
                      {link.label}
                    </Link>
                  </li>
                ))}
              </ul>
            </nav>
          ))}
        </div>
        <div className="mt-10 flex flex-col gap-3 border-t border-border pt-6 text-[12px] text-faint sm:flex-row sm:items-center sm:justify-between">
          <p>© {new Date().getFullYear()} DIVINE AI · Version 1.0</p>
          <p className="max-w-xl leading-relaxed">
            AI output can be inaccurate. Verify important information independently, and review generated code before running it.
          </p>
        </div>
      </div>
    </footer>
  );
}
