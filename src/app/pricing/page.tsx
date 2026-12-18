import Link from "next/link";
import { Check, Minus } from "lucide-react";
import { SiteHeader } from "@/components/marketing/site-header";
import { SiteFooter } from "@/components/marketing/site-footer";
import { Badge, Button, Card } from "@/components/ui";
import { PLANS, PLAN_ORDER } from "@/lib/plans";
import { paystackConfig } from "@/lib/env";
import { formatBytes } from "@/lib/utils";

export const metadata = { title: "Pricing" };
export const dynamic = "force-dynamic";

function configuredAmount(plan: string) {
  const raw = process.env[`PAYSTACK_AMOUNT_${plan.toUpperCase()}`];
  const amount = raw ? Number.parseInt(raw, 10) : Number.NaN;
  return Number.isFinite(amount) && amount > 0 ? amount : null;
}

const COMPARISON: { label: string; value: (planId: (typeof PLAN_ORDER)[number]) => string | boolean }[] = [
  { label: "Messages per day", value: (id) => String(PLANS[id].dailyMessages) },
  { label: "Messages per month", value: (id) => String(PLANS[id].monthlyMessages) },
  { label: "AI Research queries per day", value: (id) => String(PLANS[id].researchPerDay) },
  { label: "Image generations per day", value: (id) => String(PLANS[id].imagesPerDay) },
  { label: "Document uploads per day", value: (id) => String(PLANS[id].documentUploadsPerDay) },
  { label: "Maximum upload size", value: (id) => formatBytes(PLANS[id].maxUploadBytes) },
  { label: "Projects", value: (id) => String(PLANS[id].maxProjects) },
  { label: "Conversation history", value: (id) => (PLANS[id].historyDays ? `${PLANS[id].historyDays} days` : "Unlimited") },
  { label: "Fast & Creative modes", value: () => true },
  { label: "Smart & Coding modes", value: (id) => PLANS[id].modes.includes("coding") },
  { label: "Research mode with citations", value: (id) => PLANS[id].modes.includes("research") },
  { label: "Advanced models (when configured)", value: (id) => id === "pro" || id === "business" },
  { label: "Personal memory", value: () => true },
  { label: "Voice input & playback", value: () => true },
  { label: "Administrative controls", value: (id) => id === "business" },
  { label: "Audit logging", value: (id) => id === "business" },
];

export default function PricingPage() {
  return (
    <div className="min-h-screen bg-bg">
      <SiteHeader />
      <main className="mx-auto w-full max-w-6xl px-4 py-14 sm:px-6 lg:py-20">
        <div className="max-w-2xl">
          <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-primary">Pricing</p>
          <h1 className="mt-3 text-[clamp(2rem,4.4vw,3rem)] font-semibold leading-tight tracking-[-0.025em] text-text">
            Plans built around real usage limits
          </h1>
          <p className="mt-4 text-[15px] leading-relaxed text-muted">
            Public AI platforms have to control provider cost. Every plan here maps directly to server-enforced daily and monthly allowances,
            model access and workspace capabilities. Nothing is throttled behind a hidden switch.
          </p>
        </div>

        {!paystackConfig.secretKey ? (
          <Card className="mt-8 border-warning/35 bg-warning/6 p-4 text-[13px] leading-relaxed text-muted">
            <span className="font-semibold text-warning">Payments are not active on this deployment.</span> The subscription architecture is fully
            implemented — plan gating, quotas, checkout initialisation and a signature-verified Paystack webhook — but no price is advertised and no
            account is charged until <code className="rounded bg-surface-3 px-1 py-0.5 font-mono text-[12px]">PAYSTACK_SECRET_KEY</code> and{" "}
            <code className="rounded bg-surface-3 px-1 py-0.5 font-mono text-[12px]">PAYSTACK_AMOUNT_&lt;PLAN&gt;</code> values are configured.
          </Card>
        ) : null}

        <div className="mt-10 grid gap-4 md:grid-cols-2 lg:grid-cols-4">
          {PLAN_ORDER.map((id) => {
            const plan = PLANS[id];
            const amount = configuredAmount(id);
            return (
              <Card key={id} className={id === "pro" ? "border-primary/50 shadow-[0_24px_60px_-30px_var(--primary)]" : undefined}>
                <div className="flex h-full flex-col p-5">
                  <div className="flex items-center justify-between gap-2">
                    <h2 className="text-sm font-semibold uppercase tracking-wider text-text">{plan.name}</h2>
                    {id === "pro" ? <Badge tone="primary">most capable</Badge> : null}
                  </div>
                  <p className="mt-2 text-[12px] leading-relaxed text-muted">{plan.tagline}</p>
                  <p className="mt-4 text-2xl font-semibold tracking-tight text-text">
                    {id === "free" ? "Free" : amount ? `${(amount / 100).toFixed(2)}` : "Price not set"}
                    {id !== "free" && amount ? <span className="ml-1 text-xs font-normal text-faint">{process.env.PAYSTACK_CURRENCY ?? "NGN"}/month</span> : null}
                  </p>
                  <ul className="mt-5 flex-1 space-y-2">
                    {plan.features.map((feature) => (
                      <li key={feature} className="flex gap-2 text-[12.5px] leading-relaxed text-muted">
                        <Check className="mt-0.5 size-3.5 shrink-0 text-success" aria-hidden />
                        {feature}
                      </li>
                    ))}
                  </ul>
                  <Link href={id === "free" ? "/register" : "/register"} className="mt-6 block">
                    <Button variant={id === "pro" ? "primary" : "outline"} size="sm" className="w-full">
                      {id === "free" ? "Start free" : `Choose ${plan.name}`}
                    </Button>
                  </Link>
                  <p className="mt-2 text-center text-[11px] text-faint">
                    {id === "free" ? "No payment details required." : "Activated after server-verified payment."}
                  </p>
                </div>
              </Card>
            );
          })}
        </div>

        <div className="mt-16">
          <h2 className="text-xl font-semibold tracking-tight text-text">Compare every limit</h2>
          <div className="mt-5 overflow-x-auto rounded-2xl border border-border">
            <table className="w-full min-w-[640px] border-collapse text-left text-[13px]">
              <thead className="bg-surface-2 text-[11px] uppercase tracking-wider text-faint">
                <tr>
                  <th className="px-4 py-3 font-medium">Capability</th>
                  {PLAN_ORDER.map((id) => (
                    <th key={id} className="px-4 py-3 font-medium">
                      {PLANS[id].name}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-border bg-surface">
                {COMPARISON.map((row) => (
                  <tr key={row.label}>
                    <td className="px-4 py-3 text-muted">{row.label}</td>
                    {PLAN_ORDER.map((id) => {
                      const value = row.value(id);
                      return (
                        <td key={id} className="px-4 py-3 text-text">
                          {typeof value === "boolean" ? (
                            value ? (
                              <Check className="size-4 text-success" aria-label="Included" />
                            ) : (
                              <Minus className="size-4 text-faint" aria-label="Not included" />
                            )
                          ) : (
                            value
                          )}
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="mt-4 text-[12px] leading-relaxed text-faint">
            Quotas reset daily and monthly based on server time. When a limit is reached you receive an accurate message rather than a silent failure,
            and an administrator can pause the whole platform from the dashboard in an emergency.
          </p>
        </div>
      </main>
      <SiteFooter />
    </div>
  );
}
