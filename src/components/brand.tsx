import { cn } from "@/lib/utils";

/** DIVINE AI brand mark: a faceted "D" formed by an ascending light beam. */
export function Logo({ className, size = 32 }: { className?: string; size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 40 40" fill="none" className={cn("shrink-0", className)} role="img" aria-label="DIVINE AI logo">
      <defs>
        <linearGradient id="divine-a" x1="6" y1="34" x2="34" y2="6" gradientUnits="userSpaceOnUse">
          <stop stopColor="#6366F1" />
          <stop offset="0.55" stopColor="#38BDF8" />
          <stop offset="1" stopColor="#A5B4FC" />
        </linearGradient>
        <linearGradient id="divine-b" x1="20" y1="30" x2="20" y2="8" gradientUnits="userSpaceOnUse">
          <stop stopColor="#F8FAFC" stopOpacity="0.95" />
          <stop offset="1" stopColor="#F8FAFC" stopOpacity="0.25" />
        </linearGradient>
      </defs>
      <rect x="1.25" y="1.25" width="37.5" height="37.5" rx="11" fill="#0B1120" stroke="url(#divine-a)" strokeOpacity="0.55" strokeWidth="1.5" />
      <path d="M12 29V11h6.6c5.2 0 8.6 3.4 8.6 9s-3.4 9-8.6 9H12Z" fill="url(#divine-a)" fillOpacity="0.16" />
      <path d="M12 29V11h6.6c5.2 0 8.6 3.4 8.6 9s-3.4 9-8.6 9H12Z" stroke="url(#divine-a)" strokeWidth="2" strokeLinejoin="round" />
      <path d="M16.6 24.4V15.6h2.2c2.6 0 4.2 1.7 4.2 4.4s-1.6 4.4-4.2 4.4h-2.2Z" fill="url(#divine-b)" />
      <circle cx="29.4" cy="11.2" r="1.9" fill="#38BDF8" />
    </svg>
  );
}

export function Wordmark({ className, showTagline = false }: { className?: string; showTagline?: boolean }) {
  return (
    <span className={cn("flex items-center gap-2.5", className)}>
      <Logo size={30} />
      <span className="flex flex-col leading-none">
        <span className="text-[15px] font-semibold tracking-[0.14em] text-text">DIVINE AI</span>
        {showTagline ? <span className="mt-1 text-[10px] tracking-[0.18em] text-faint uppercase">Intelligence Without Limits</span> : null}
      </span>
    </span>
  );
}

export function GlowOrb({ className }: { className?: string }) {
  return (
    <div className={cn("pointer-events-none absolute rounded-full blur-3xl", className)} aria-hidden>
      <div className="size-full rounded-full bg-[radial-gradient(circle_at_30%_30%,rgba(99,102,241,0.55),rgba(56,189,248,0.18)_45%,transparent_70%)]" />
    </div>
  );
}
