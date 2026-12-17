import Link from "next/link";
import { Compass } from "lucide-react";
import { Logo } from "@/components/brand";
import { Button } from "@/components/ui";

export const metadata = { title: "Page not found" };

export default function NotFound() {
  return (
    <div className="surface-gradient flex min-h-[100dvh] flex-col items-center justify-center gap-6 px-6 text-center">
      <Logo size={44} />
      <div>
        <p className="text-[11px] font-semibold uppercase tracking-[0.2em] text-primary">404</p>
        <h1 className="mt-2 text-3xl font-semibold tracking-tight text-text">This page does not exist</h1>
        <p className="mx-auto mt-3 max-w-md text-sm leading-relaxed text-muted">
          The link may be outdated, or the resource belongs to another account. Private data is never exposed across accounts.
        </p>
      </div>
      <div className="flex flex-wrap justify-center gap-3">
        <Link href="/">
          <Button variant="outline" icon={<Compass className="size-4" />}>
            Back to home
          </Button>
        </Link>
        <Link href="/app">
          <Button>Open workspace</Button>
        </Link>
      </div>
    </div>
  );
}
