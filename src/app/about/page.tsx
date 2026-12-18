import Link from "next/link";
import { ArrowRight, Brain, Layers, Lock, Route, ShieldCheck, Wrench } from "lucide-react";
import { SiteHeader } from "@/components/marketing/site-header";
import { SiteFooter } from "@/components/marketing/site-footer";
import { Button, Card } from "@/components/ui";

export const metadata = {
  title: "About",
  description: "What DIVINE AI is, how it is engineered, and what it deliberately does not claim.",
};

const PRINCIPLES = [
  {
    icon: ShieldCheck,
    title: "Honesty over marketing",
    body: "We do not claim DIVINE AI is smarter than any model. It is a platform that uses excellent models well — and it reports accurately when a provider is unreachable, unconfigured or out of credit rather than inventing an answer.",
  },
  {
    icon: Lock,
    title: "Isolation is not optional",
    body: "Every conversation, document, memory, project and generated image is owned by a user id and re-checked on the server for every request. Supabase deployments add Row Level Security so the database enforces it too.",
  },
  {
    icon: Route,
    title: "Provider independence",
    body: "A single adapter interface sits above OpenAI, Anthropic and Gemini. Adding a provider means implementing stream and (optionally) generateImage — nothing else in the product changes.",
  },
  {
    icon: Layers,
    title: "Controlled context",
    body: "Long conversations stay fast by trimming history to a character budget, attaching only relevant memories, and scoping project instructions to their own project.",
  },
  {
    icon: Wrench,
    title: "Tools that can be trusted",
    body: "Every tool has a declared input schema, validation, a permission check, an execution limit and an audit record. A tool that fails tells the model it failed.",
  },
  {
    icon: Brain,
    title: "Memory with consent",
    body: "Memories are created by explicit user action or an explicit request to remember something. Secrets and sensitive personal data are rejected on write, and memory can be paused or erased at any time.",
  },
];

const ARCHITECTURE = [
  { layer: "Frontend", detail: "Next.js App Router, React 19, TypeScript, Tailwind CSS v4, Lucide icons. Dark and light themes, responsive down to small phones, keyboard accessible." },
  { layer: "Application API", detail: "Server route handlers with zod validation, per-user rate limiting, quota enforcement and one error funnel that never leaks secrets or stack traces." },
  { layer: "AI engine", detail: "Provider adapters (OpenAI, Anthropic, Gemini), model registry and router, prompt manager, context manager, streaming manager, tool-calling loop and usage tracker." },
  { layer: "Data", detail: "PostgreSQL through Drizzle ORM: profiles, sessions, conversations, messages, memories, projects, project files, usage events, feedback, subscriptions, generated images, tool executions, platform flags and audit logs." },
  { layer: "Security", detail: "scrypt password hashing, HttpOnly SameSite sessions, HMAC-signed admin sessions, ownership checks, RLS policies for Supabase, prompt-injection wrapping, secret redaction and CSP/security headers." },
];

const ROADMAP = [
  { phase: "Phase 1", title: "Foundation", body: "Design system, landing page, navigation, deployment configuration." },
  { phase: "Phase 2", title: "Accounts", body: "Authentication, profiles, sessions, account settings and deletion." },
  { phase: "Phase 3", title: "Core AI chat", body: "Provider adapter, streaming, history, regenerate, edit, feedback." },
  { phase: "Phase 4", title: "Context", body: "Memory engine, model routing, project workspaces." },
  { phase: "Phase 5", title: "Knowledge work", body: "Research engine with citations, Coding Studio, Document Intelligence." },
  { phase: "Phase 6", title: "Creation", body: "Image Studio, voice input and playback, advanced tools." },
  { phase: "Phase 7", title: "Operations", body: "Usage limits, subscriptions, payment webhooks, admin dashboard." },
  { phase: "Phase 8", title: "Launch", body: "Security and isolation testing, performance, accessibility, public launch." },
];

export default function AboutPage() {
  return (
    <div className="min-h-screen bg-bg">
      <SiteHeader />
      <main className="mx-auto w-full max-w-4xl px-4 py-14 sm:px-6 lg:py-20">
        <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-primary">About</p>
        <h1 className="mt-3 text-[clamp(2rem,4.4vw,3rem)] font-semibold leading-tight tracking-[-0.025em] text-text">
          A serious platform for doing intelligent work
        </h1>
        <p className="mt-5 max-w-3xl text-[15px] leading-relaxed text-muted">
          DIVINE AI is a public artificial intelligence platform for students, developers, business owners, researchers, content creators and
          professionals. It combines a chat workspace with research, coding, document, image, memory and project capabilities — wrapped in the
          authentication, isolation, usage control and administration a public product needs.
        </p>
        <p className="mt-4 max-w-3xl text-[15px] leading-relaxed text-muted">
          Version 1.0 · Tagline: <span className="text-text">Intelligence Without Limits.</span>
        </p>

        <section className="mt-14">
          <h2 className="text-xl font-semibold tracking-tight text-text">Principles</h2>
          <div className="mt-5 grid gap-4 sm:grid-cols-2">
            {PRINCIPLES.map((principle) => (
              <Card key={principle.title} className="p-5">
                <span className="grid size-9 place-items-center rounded-xl border border-border bg-surface-2 text-primary">
                  <principle.icon className="size-4" aria-hidden />
                </span>
                <h3 className="mt-3.5 text-sm font-semibold text-text">{principle.title}</h3>
                <p className="mt-2 text-[13px] leading-relaxed text-muted">{principle.body}</p>
              </Card>
            ))}
          </div>
        </section>

        <section className="mt-14">
          <h2 className="text-xl font-semibold tracking-tight text-text">Architecture</h2>
          <div className="mt-5 overflow-hidden rounded-2xl border border-border">
            {ARCHITECTURE.map((layer, index) => (
              <div key={layer.layer} className={index > 0 ? "border-t border-border bg-surface p-4" : "bg-surface p-4"}>
                <p className="text-[12px] font-semibold uppercase tracking-wider text-primary">{layer.layer}</p>
                <p className="mt-1.5 text-[13px] leading-relaxed text-muted">{layer.detail}</p>
              </div>
            ))}
          </div>
        </section>

        <section className="mt-14">
          <h2 className="text-xl font-semibold tracking-tight text-text">Delivery roadmap</h2>
          <ol className="mt-5 grid gap-3 sm:grid-cols-2">
            {ROADMAP.map((item) => (
              <li key={item.phase}>
                <Card className="p-4">
                  <p className="text-[11px] font-semibold uppercase tracking-wider text-faint">{item.phase}</p>
                  <h3 className="mt-1 text-sm font-semibold text-text">{item.title}</h3>
                  <p className="mt-1.5 text-[12.5px] leading-relaxed text-muted">{item.body}</p>
                </Card>
              </li>
            ))}
          </ol>
        </section>

        <Card className="surface-gradient mt-14 p-7 text-center">
          <h2 className="text-xl font-semibold tracking-tight text-text">Open the workspace</h2>
          <p className="mx-auto mt-2 max-w-lg text-[13px] leading-relaxed text-muted">
            Create an account to start a conversation, run research with citations, or upload a document.
          </p>
          <Link href="/register" className="mt-5 inline-block">
            <Button size="md" icon={<ArrowRight className="size-4" />}>
              Get Started
            </Button>
          </Link>
        </Card>
      </main>
      <SiteFooter />
    </div>
  );
}
