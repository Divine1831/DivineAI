import Link from "next/link";
import {
  ArrowRight,
  Brain,
  Code2,
  FileText,
  FolderKanban,
  ImageIcon,
  Mic,
  ShieldCheck,
  Sparkles,
  Telescope,
  Wrench,
  Zap,
} from "lucide-react";
import { SiteHeader } from "@/components/marketing/site-header";
import { SiteFooter } from "@/components/marketing/site-footer";
import { WorkspacePreview } from "@/components/marketing/workspace-preview";
import { Faq } from "@/components/marketing/faq";
import { Badge, Button, Card } from "@/components/ui";
import { configurationReport } from "@/lib/env";
import { getAvailableModels } from "@/lib/ai/registry";
import { MODE_INSTRUCTIONS, PERSONAS } from "@/lib/ai/prompts";
import { PLANS, PLAN_ORDER } from "@/lib/plans";
import type { AiMode } from "@/lib/types";

export const dynamic = "force-dynamic";

const FEATURES = [
  {
    icon: Sparkles,
    title: "One workspace, five modes",
    body: "Fast, Smart, Research, Coding and Creative modes route each request to a model that is actually configured on the server — no guessing, no dead ends.",
  },
  {
    icon: Telescope,
    title: "Research with real citations",
    body: "A configured web search provider retrieves live sources. Answers cite what was found, include publication dates where available, and say so when something could not be verified.",
  },
  {
    icon: Code2,
    title: "Coding Studio",
    body: "Complete components, APIs, schemas and debugging in HTML, CSS, JavaScript, TypeScript, React, Next.js, Python, Node.js, SQL and PHP — with every generated block collected as a downloadable file.",
  },
  {
    icon: FileText,
    title: "Document Intelligence",
    body: "Upload PDF, DOCX, TXT, CSV, XLSX, PPTX or images. Summarise, question, extract structured data, compare files and generate reports. Content is treated as untrusted data.",
  },
  {
    icon: ImageIcon,
    title: "Image Studio",
    body: "Generate artwork, illustrations and product concepts with a connected image provider. Results are stored privately — placeholders are never passed off as generated output.",
  },
  {
    icon: Brain,
    title: "Personal memory you control",
    body: "Save preferences, project context, learning goals and standing instructions. Review, edit, pause or delete any entry, or switch memory off entirely.",
  },
  {
    icon: FolderKanban,
    title: "Project workspaces",
    body: "Keep conversations, files and instructions grouped by goal. Project context is scoped to that project and never leaks into unrelated chats.",
  },
  {
    icon: Mic,
    title: "Voice input and playback",
    body: "Dictate prompts and listen to responses using your browser's own speech engines. The mic indicator is always visible while capture is active.",
  },
  {
    icon: Wrench,
    title: "A real tool system",
    body: "Calculator, web search and memory tools run behind defined input schemas, permission checks, execution limits and audit logs. The model cannot claim an action it did not take.",
  },
  {
    icon: ShieldCheck,
    title: "Security by design",
    body: "Scrypt password hashing, HttpOnly sessions, per-user data isolation, rate limiting, quota enforcement, prompt-injection hardening, secret redaction and security headers.",
  },
  {
    icon: Zap,
    title: "Streaming everywhere",
    body: "Token-by-token responses with stop generation, regenerate, edit-and-resend, copy, feedback and message timestamps — over long conversations with controlled context windows.",
  },
  {
    icon: Sparkles,
    title: "Built to extend",
    body: "A provider adapter, model registry and router mean new models, providers and tools are added by configuration and a small adapter — not a rebuild.",
  },
];

const FAQS = [
  {
    question: "Is DIVINE AI more intelligent than other AI models?",
    answer:
      "No, and we do not claim that. DIVINE AI is a platform: it routes your request to whichever excellent model you have configured, then adds memory, research, documents, coding tools, projects, usage control and security around it. The quality of an answer depends on the underlying model and the context you provide.",
  },
  {
    question: "Which AI models can I use?",
    answer:
      "Any model exposed by a configured provider — OpenAI (including OpenAI-compatible endpoints), Anthropic and Google Gemini. The Models section below lists exactly what this deployment can serve right now, based on the API keys present on the server.",
  },
  {
    question: "What happens if no provider API key is configured?",
    answer:
      "The application still runs. Chat, research, documents and images report the missing configuration clearly instead of returning fabricated answers, and the affected controls are disabled with an explanation.",
  },
  {
    question: "Are my conversations private?",
    answer:
      "Yes. Every row is owned by a user id, and each API route re-checks ownership on the server before returning data. Supabase deployments additionally enable Row Level Security policies so isolation is enforced by the database itself.",
  },
  {
    question: "How are usage limits enforced?",
    answer:
      "On the server, before the provider is called: per-user rate limits, daily and monthly message quotas per plan, research and image quotas, and an administrator-controlled global shutdown. Client-side counters are never trusted.",
  },
  {
    question: "Can DIVINE AI execute my code?",
    answer:
      "No. Code is generated, reviewed and explained, but never executed on the application server. Generated code is collected in the Coding Studio panel where you can copy or download each file and run it in your own environment.",
  },
  {
    question: "Do uploaded documents change how the assistant behaves?",
    answer:
      "Uploaded files, web results and other external content are wrapped as untrusted data with explicit instructions not to follow directives inside them, so embedded prompt-injection attempts cannot override the system rules.",
  },
  {
    question: "How do I delete my data?",
    answer:
      "Settings → Account security → Delete account removes your profile, sessions, conversations, messages, memories, projects, documents and generated images. Individual conversations, memories and files can be deleted at any time too.",
  },
];

export default function LandingPage() {
  const config = configurationReport();
  const models = getAvailableModels();
  const modes = Object.keys(MODE_INSTRUCTIONS) as AiMode[];

  return (
    <div className="min-h-screen bg-bg">
      <SiteHeader />

      {/* Hero */}
      <section className="relative overflow-hidden">
        <div className="grid-pattern pointer-events-none absolute inset-0" aria-hidden />
        <div className="surface-gradient pointer-events-none absolute inset-x-0 top-0 h-[520px]" aria-hidden />
        <div className="relative mx-auto grid w-full max-w-6xl gap-12 px-4 pb-16 pt-14 sm:px-6 lg:grid-cols-[1.05fr_1fr] lg:items-center lg:pb-24 lg:pt-20">
          <div>
            <Badge tone="primary" className="mb-5">
              <Sparkles className="size-3" aria-hidden /> DIVINE AI 1.0 · Public AI Assistant Platform
            </Badge>
            <h1 className="text-[clamp(2.4rem,6vw,4rem)] font-semibold leading-[1.03] tracking-[-0.03em] text-text">
              Meet Your New
              <span className="block bg-[linear-gradient(100deg,#A5B4FC_0%,#38BDF8_45%,#818CF8_100%)] bg-clip-text text-transparent">Intelligence.</span>
            </h1>
            <p className="mt-5 max-w-xl text-[15px] leading-relaxed text-muted sm:text-base">
              One intelligent platform to think, learn, research, code, create, and accomplish more.
            </p>
            <div className="mt-8 flex flex-wrap items-center gap-3">
              <Link href="/register">
                <Button size="lg" icon={<ArrowRight className="size-4" />}>
                  Start Chatting
                </Button>
              </Link>
              <Link href="#features">
                <Button size="lg" variant="outline">
                  Explore Features
                </Button>
              </Link>
            </div>
            <dl className="mt-10 grid max-w-lg grid-cols-2 gap-x-6 gap-y-4 sm:grid-cols-3">
              <div>
                <dt className="text-[11px] uppercase tracking-wider text-faint">Modes</dt>
                <dd className="mt-1 text-sm font-semibold text-text">5 routing modes</dd>
              </div>
              <div>
                <dt className="text-[11px] uppercase tracking-wider text-faint">Working styles</dt>
                <dd className="mt-1 text-sm font-semibold text-text">{Object.keys(PERSONAS).length} personas</dd>
              </div>
              <div>
                <dt className="text-[11px] uppercase tracking-wider text-faint">Providers</dt>
                <dd className="mt-1 text-sm font-semibold text-text">
                  {[config.chat.openai && "OpenAI", config.chat.anthropic && "Anthropic", config.chat.gemini && "Gemini"].filter(Boolean).join(", ") || "awaiting keys"}
                </dd>
              </div>
            </dl>
          </div>

          <WorkspacePreview />
        </div>
      </section>

      {/* Live capability status */}
      <section className="border-y border-border bg-bg-secondary">
        <div className="mx-auto w-full max-w-6xl px-4 py-6 sm:px-6">
          <div className="flex flex-wrap items-center gap-x-6 gap-y-3 text-[12px] text-muted">
            <span className="flex items-center gap-2 font-semibold uppercase tracking-wider text-faint">
              <span className={cnDot(config.chat.anyConfigured)} aria-hidden /> This deployment
            </span>
            <StatusPill label="Chat & streaming" enabled={config.chat.anyConfigured} />
            <StatusPill label="Web research" enabled={config.chat.anyConfigured && config.webSearch} />
            <StatusPill label="Documents" enabled={config.chat.anyConfigured} />
            <StatusPill label="Image generation" enabled={config.imageGeneration} />
            <StatusPill label="Payments" enabled={config.payments} />
            <span className="ml-auto max-w-md text-[11px] leading-relaxed text-faint">
              {config.missing.length
                ? `Disabled until configured: ${config.missing.join(", ")}.`
                : "All configured integrations are live. Features are enabled only when their provider credentials exist on the server."}
            </span>
          </div>
        </div>
      </section>

      {/* Features */}
      <section id="features" className="mx-auto w-full max-w-6xl scroll-mt-20 px-4 py-16 sm:px-6 lg:py-24">
        <SectionHeading
          eyebrow="Capabilities"
          title="Everything you need to get real work done"
          subtitle="A complete AI ecosystem: chat, research, code, documents, images, memory and projects — with the security and usage controls a public platform requires."
        />
        <div className="mt-10 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {FEATURES.map((feature) => (
            <Card key={feature.title} className="group p-5 transition duration-200 hover:-translate-y-0.5 hover:border-primary/40">
              <span className="grid size-10 place-items-center rounded-xl border border-border bg-surface-2 text-primary transition group-hover:border-primary/40">
                <feature.icon className="size-4.5" aria-hidden />
              </span>
              <h3 className="mt-4 text-[15px] font-semibold text-text">{feature.title}</h3>
              <p className="mt-2 text-[13px] leading-relaxed text-muted">{feature.body}</p>
            </Card>
          ))}
        </div>
      </section>

      {/* Modes */}
      <section id="modes" className="scroll-mt-20 border-y border-border bg-bg-secondary">
        <div className="mx-auto w-full max-w-6xl px-4 py-16 sm:px-6 lg:py-20">
          <SectionHeading eyebrow="Model routing" title="Five modes, one assistant" subtitle="Each mode changes the system instructions, temperature and tool access, then routes to the best configured model for the job." />
          <div className="mt-10 grid gap-4 md:grid-cols-3 lg:grid-cols-5">
            {modes.map((mode) => (
              <Card key={mode} className="p-4">
                <p className="text-[11px] font-semibold uppercase tracking-wider text-primary">{mode}</p>
                <h3 className="mt-1.5 text-sm font-semibold text-text">{MODE_INSTRUCTIONS[mode].label}</h3>
                <p className="mt-2 text-[12px] leading-relaxed text-muted">{MODE_INSTRUCTIONS[mode].blurb}</p>
              </Card>
            ))}
          </div>
          <div className="mt-8 flex flex-wrap gap-2">
            {Object.values(PERSONAS).map((persona) => (
              <span key={persona.label} className="rounded-full border border-border bg-surface px-3 py-1.5 text-[12px] text-muted">
                {persona.label} <span className="text-faint">· {persona.short}</span>
              </span>
            ))}
          </div>
        </div>
      </section>

      {/* Models */}
      <section id="models" className="mx-auto w-full max-w-6xl scroll-mt-20 px-4 py-16 sm:px-6 lg:py-24">
        <SectionHeading
          eyebrow="Models"
          title="Provider-independent by design"
          subtitle="DIVINE AI talks to models through a common adapter interface. Only models whose provider credentials exist on the server are offered — this list is generated from the live registry."
        />
        <div className="mt-10">
          {models.length === 0 ? (
            <Card className="border-warning/35 bg-warning/6 p-6">
              <h3 className="text-sm font-semibold text-warning">No model is registered on this deployment yet</h3>
              <p className="mt-2 max-w-2xl text-[13px] leading-relaxed text-muted">
                Add <code className="rounded bg-surface-3 px-1 py-0.5 font-mono text-[12px]">OPENAI_API_KEY</code>,{" "}
                <code className="rounded bg-surface-3 px-1 py-0.5 font-mono text-[12px]">ANTHROPIC_API_KEY</code> or{" "}
                <code className="rounded bg-surface-3 px-1 py-0.5 font-mono text-[12px]">GEMINI_API_KEY</code> to the server environment and restart.
                Model ids are configurable per mode (<code className="rounded bg-surface-3 px-1 py-0.5 font-mono text-[12px]">OPENAI_FAST_MODEL</code>,{" "}
                <code className="rounded bg-surface-3 px-1 py-0.5 font-mono text-[12px]">ANTHROPIC_SMART_MODEL</code>, …). See{" "}
                <code className="rounded bg-surface-3 px-1 py-0.5 font-mono text-[12px]">.env.example</code>.
              </p>
            </Card>
          ) : (
            <div className="overflow-hidden rounded-2xl border border-border">
              <table className="w-full border-collapse text-left text-[13px]">
                <thead className="bg-surface-2 text-[11px] uppercase tracking-wider text-faint">
                  <tr>
                    <th className="px-4 py-3 font-medium">Model</th>
                    <th className="px-4 py-3 font-medium">Provider</th>
                    <th className="hidden px-4 py-3 font-medium sm:table-cell">Context</th>
                    <th className="hidden px-4 py-3 font-medium md:table-cell">Modes</th>
                    <th className="hidden px-4 py-3 font-medium lg:table-cell">Capabilities</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border bg-surface">
                  {models.map((model) => (
                    <tr key={model.id} className="transition hover:bg-surface-2">
                      <td className="px-4 py-3 font-mono text-[12px] text-text">{model.id}</td>
                      <td className="px-4 py-3 text-muted">{model.provider}</td>
                      <td className="hidden px-4 py-3 text-muted sm:table-cell">{Math.round(model.contextWindow / 1000)}k</td>
                      <td className="hidden px-4 py-3 text-muted md:table-cell">{model.tier.join(", ")}</td>
                      <td className="hidden px-4 py-3 lg:table-cell">
                        <span className="flex flex-wrap gap-1.5">
                          {model.supportsStreaming ? <Badge tone="success">streaming</Badge> : null}
                          {model.supportsTools ? <Badge tone="primary">tools</Badge> : null}
                          {model.supportsVision ? <Badge tone="accent">vision</Badge> : null}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </section>

      {/* Pricing */}
      <section id="pricing" className="scroll-mt-20 border-y border-border bg-bg-secondary">
        <div className="mx-auto w-full max-w-6xl px-4 py-16 sm:px-6 lg:py-24">
          <SectionHeading
            eyebrow="Pricing"
            title="Plans that control cost, not curiosity"
            subtitle="Limits are enforced server-side per plan. Prices are intentionally not shown until a payment provider and amounts are configured on the server — you will never be charged silently."
          />
          <div className="mt-10 grid gap-4 md:grid-cols-2 lg:grid-cols-4">
            {PLAN_ORDER.map((id) => {
              const plan = PLANS[id];
              return (
                <Card key={id} className={cnCard(id === "pro")} >
                  <div className="p-5">
                    <div className="flex items-center justify-between">
                      <h3 className="text-sm font-semibold uppercase tracking-wider text-text">{plan.name}</h3>
                      {id === "pro" ? <Badge tone="primary">most capable</Badge> : null}
                    </div>
                    <p className="mt-2 min-h-10 text-[12px] leading-relaxed text-muted">{plan.tagline}</p>
                    <p className="mt-3 text-lg font-semibold text-text">
                      {id === "free" ? "Free" : "Price not configured"}
                    </p>
                    <ul className="mt-4 space-y-2">
                      {plan.features.map((feature) => (
                        <li key={feature} className="flex gap-2 text-[12px] leading-relaxed text-muted">
                          <span className="mt-1.5 size-1 shrink-0 rounded-full bg-primary" aria-hidden />
                          {feature}
                        </li>
                      ))}
                    </ul>
                    <Link href={id === "free" ? "/register" : "/pricing"} className="mt-5 block">
                      <Button variant={id === "pro" ? "primary" : "outline"} size="sm" className="w-full">
                        {id === "free" ? "Start free" : "See details"}
                      </Button>
                    </Link>
                  </div>
                </Card>
              );
            })}
          </div>
        </div>
      </section>

      {/* FAQ */}
      <section id="faq" className="mx-auto w-full max-w-3xl scroll-mt-20 px-4 py-16 sm:px-6 lg:py-24">
        <SectionHeading eyebrow="FAQ" title="Frequently asked questions" subtitle="Honest answers about what DIVINE AI is and what it depends on." />
        <div className="mt-10">
          <Faq items={FAQS} />
        </div>
      </section>

      {/* CTA */}
      <section className="mx-auto w-full max-w-6xl px-4 pb-20 sm:px-6">
        <Card className="surface-gradient relative overflow-hidden p-8 text-center sm:p-12">
          <h2 className="text-2xl font-semibold tracking-tight text-text sm:text-3xl">Start thinking with DIVINE AI</h2>
          <p className="mx-auto mt-3 max-w-xl text-sm leading-relaxed text-muted">
            Create an account and open the workspace: chat, research, code, documents, images, memory and projects — all private to you.
          </p>
          <div className="mt-7 flex flex-wrap justify-center gap-3">
            <Link href="/register">
              <Button size="lg" icon={<ArrowRight className="size-4" />}>
                Get Started
              </Button>
            </Link>
            <Link href="/app">
              <Button size="lg" variant="outline">
                Open the workspace
              </Button>
            </Link>
          </div>
        </Card>
      </section>

      <SiteFooter />
    </div>
  );
}

function SectionHeading({ eyebrow, title, subtitle }: { eyebrow: string; title: string; subtitle: string }) {
  return (
    <div className="max-w-2xl">
      <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-primary">{eyebrow}</p>
      <h2 className="mt-3 text-[clamp(1.6rem,3.4vw,2.3rem)] font-semibold leading-tight tracking-[-0.02em] text-text">{title}</h2>
      <p className="mt-3 text-[14px] leading-relaxed text-muted">{subtitle}</p>
    </div>
  );
}

function StatusPill({ label, enabled }: { label: string; enabled: boolean }) {
  return (
    <span className="inline-flex items-center gap-1.5">
      <span className={cnDot(enabled)} aria-hidden />
      {label}
      <span className={enabled ? "text-success" : "text-faint"}>{enabled ? "ready" : "not configured"}</span>
    </span>
  );
}

function cnDot(enabled: boolean) {
  return `size-1.5 rounded-full ${enabled ? "bg-success" : "bg-faint"}`;
}

function cnCard(featured: boolean) {
  return featured ? "border-primary/50 bg-surface shadow-[0_24px_60px_-30px_var(--primary)]" : "";
}
