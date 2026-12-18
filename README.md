# DIVINE AI 1.0 — *Intelligence Without Limits.*

A production-oriented, multi-user public AI platform: chat workspace, AI research with
citations, coding studio, document intelligence, image studio, personal memory, project
workspaces, voice, usage control, subscriptions and an administration dashboard — on a
provider-independent AI engine.

This repository is a complete Next.js (App Router) + PostgreSQL (Drizzle ORM) application.
It contains **no mocked AI responses**: when a provider key is missing the API returns an
accurate error and the UI explains exactly which variable to set.

---

## 1. What is implemented

| Area | Status | Where |
| --- | --- | --- |
| Landing page, features, modes, models, pricing, FAQ, footer | ✅ | `src/app/page.tsx`, `src/components/marketing/*` |
| Privacy Policy, Terms of Service, About | ✅ | `src/app/privacy`, `src/app/terms`, `src/app/about` |
| Design system (dark + light, responsive, a11y, skeletons, empty/error states) | ✅ | `src/app/globals.css`, `src/components/ui.tsx` |
| Registration, login, logout, email verification, password recovery, session persistence, account deletion | ✅ | `src/app/api/auth/route.ts`, `src/lib/security/*` |
| Protected workspace, collapsible sidebar, mobile drawer, conversation search / rename / pin / archive / delete | ✅ | `src/app/app/layout.tsx`, `src/components/workspace/sidebar.tsx` |
| Streaming chat, Markdown + syntax highlighting, copy, regenerate, edit-and-resend, stop, feedback, timestamps, citations | ✅ | `src/app/api/chat/route.ts`, `src/components/chat/*` |
| Provider adapters (OpenAI / OpenAI-compatible, Anthropic, Gemini), model registry, model router, prompt manager, context manager, streaming manager, tool loop, usage tracker, error mapper | ✅ | `src/lib/ai/**` |
| Five modes (Fast, Smart, Research, Coding, Creative) and eight working styles | ✅ | `src/lib/ai/prompts.ts` |
| Personal memory engine (categories, relevance retrieval, per-user isolation, secret rejection, global on/off) | ✅ | `src/lib/memory/index.ts`, `src/app/api/memories/**` |
| AI Research engine with real web search (Tavily / Serper / Brave) and numbered citations with publication dates | ✅ | `src/lib/ai/tools/web-search.ts`, `src/app/app/research` |
| Coding Studio: generation, review, debugging, syntax highlighting, multi-file snippet panel, per-file download | ✅ | `src/app/app/coding/page.tsx` |
| Document Intelligence: PDF, DOCX, TXT, MD, CSV, XLSX, PPTX, images, source files — summarise, Q&A, extract, report, translate, compare, download, delete | ✅ | `src/lib/documents/**`, `src/app/api/documents/**` |
| Image Studio: generation via OpenAI or Gemini, private storage, library, viewer, download, delete | ✅ | `src/app/api/images/**`, `src/app/app/images` |
| Voice: dictation + read-aloud via the browser's Web Speech engines, visible mic indicator, voice and speed selection | ✅ | `src/components/voice.tsx` |
| Project workspaces (name, description, instructions, conversations, files, archive, delete, scoped context) | ✅ | `src/app/api/projects/**`, `src/app/app/projects/**` |
| Tool execution system: declared schemas, validation, permission checks, per-plan gating, limits, audit records | ✅ | `src/lib/ai/tools/index.ts` |
| Database schema + Supabase migration with Row Level Security | ✅ | `src/db/schema.ts`, `supabase/migrations/0001_init.sql` |
| Subscription architecture (free/starter/pro/business) + Paystack checkout and signature-verified webhook | ✅ | `src/lib/plans.ts`, `src/app/api/subscriptions`, `src/app/api/webhooks/paystack` |
| Usage management: per-user rate limits, daily/monthly quotas, token + cost tracking, global emergency shutdown | ✅ | `src/lib/usage/quota.ts`, `src/lib/security/rate-limit.ts` |
| Admin dashboard: users, activity, provider health, model availability, error log, audit trail, plan/status changes, feature flags | ✅ | `src/app/admin/page.tsx`, `src/app/api/admin/route.ts` |
| Security: scrypt hashing, HttpOnly sessions, HMAC admin sessions, ownership checks, RLS, CSP + headers, prompt-injection hardening, secret redaction, audit logging | ✅ | `src/lib/security/**`, `next.config.ts` |
| Error handling: one funnel mapping provider auth, credits, rate limits, timeouts, validation, DB and upload failures to safe messages | ✅ | `src/lib/http.ts`, `src/lib/ai/providers/types.ts` |
| Performance: pagination, context budgeting, streaming, indexed queries, lazy client bundles | ✅ | throughout |
| Automated tests (42 unit + API integration + database/RLS integration) | ✅ | `tests/**` |

### Explicitly *not* included (external dependency or deliberate safety choice)

* **SMTP delivery.** Recovery/verification emails need a transport. `deliverEmail()` returns
  `false` when `SMTP_HOST`/`SMTP_USER` are unset, and the API tells the user exactly that
  (in non-production it also returns the token so the flow can be completed). Wire an SMTP
  relay or Resend/SES in `src/app/api/auth/route.ts → deliverEmail`.
* **Code execution.** No user code ever runs on the application server. Adding it requires an
  isolated sandbox (Firecracker/gVisor container with CPU, memory, filesystem and network
  limits). Until then DIVINE AI never claims code was tested.
* **Embeddings / vector RAG.** The optional path for very large document collections.
  `project_files.text_content` plus the budgeted context manager cover current workloads; a
  `pgvector` table and an embedding step can be added without schema churn elsewhere.
* **Team seats / shared projects.** The Business plan is defined and enforced; multi-seat
  sharing needs an `org_members` table and a policy review.
* **Real prices.** No price is invented. `PAYSTACK_AMOUNT_<PLAN>` (minor units) unlocks checkout.

---

## 2. Stack

* **Next.js 16** (App Router, Turbopack build) · **React 19** · **TypeScript 5.9** (strict)
* **Tailwind CSS v4** (`@theme inline` tokens, class-based dark mode) · **Lucide** icons
* **Drizzle ORM 0.45** + **pg** on **PostgreSQL** (Supabase-compatible)
* **zod** validation · **react-markdown** + **remark-gfm** + **rehype-highlight**
* **pdf-parse 2**, **mammoth**, **jszip** for document extraction
* Node's built-in test runner for tests (no test framework dependency)

Dependencies are declared in `package.json` and installed with `npm install`.

---

## 3. Getting started

```bash
npm install
cp .env.example .env          # then edit .env
# local database:
psql "$DATABASE_URL" -f supabase/migrations/0001_init.sql   # full schema + RLS + seeds
# or, when iterating on src/db/schema.ts:
npx drizzle-kit push
npm run dev                   # http://localhost:3000
```

Production:

```bash
npm run build
npm start
```

The app boots with an **empty `.env`** — only `DATABASE_URL` is required. Everything else is
optional and gates the feature it powers.

---

## 4. Configuration

Full template with comments: [`.env.example`](.env.example). Highlights:

| Variable | Purpose |
| --- | --- |
| `DATABASE_URL` | PostgreSQL connection string (required). |
| `OPENAI_API_KEY`, `OPENAI_BASE_URL`, `OPENAI_MODEL`, `OPENAI_FAST_MODEL`, `OPENAI_SMART_MODEL`, `OPENAI_VISION_MODEL`, `OPENAI_IMAGE_MODEL` | OpenAI (or any OpenAI-compatible endpoint: OpenRouter, Groq, Azure, local llama.cpp). |
| `ANTHROPIC_API_KEY`, `ANTHROPIC_FAST_MODEL`, `ANTHROPIC_SMART_MODEL` | Anthropic Claude. |
| `GEMINI_API_KEY`, `GEMINI_FAST_MODEL`, `GEMINI_SMART_MODEL`, `GEMINI_IMAGE_MODEL` | Google Gemini. |
| `WEB_SEARCH_PROVIDER` (`tavily`\|`serper`\|`brave`), `WEB_SEARCH_API_KEY` | Research mode. |
| `IMAGE_PROVIDER`, `IMAGE_PROVIDER_API_KEY` | Image Studio. |
| `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, `SUPABASE_STORAGE_BUCKET` | Supabase auth/storage integration. The service role key is **server-only**. |
| `PAYSTACK_SECRET_KEY`, `NEXT_PUBLIC_PAYSTACK_PUBLIC_KEY`, `PAYSTACK_CURRENCY`, `PAYSTACK_AMOUNT_STARTER/PRO/BUSINESS` | Payments. |
| `ADMIN_USERNAME`, `ADMIN_PASSWORD`, `ADMIN_SESSION_SECRET`, `ADMIN_EMAILS` | Admin dashboard. `ADMIN_EMAILS` promotes accounts to the admin role at registration. |
| `SESSION_SECRET`, `SESSION_DAYS`, `RATE_LIMIT_MAX`, `RATE_LIMIT_WINDOW_MS`, `MAX_UPLOAD_BYTES`, `REQUIRE_EMAIL_VERIFICATION` | Session + abuse controls. |
| `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASSWORD`, `SMTP_WEBHOOK_URL` | Email delivery. |
| `AI_CONTEXT_MESSAGES`, `AI_CONTEXT_CHAR_BUDGET`, `AI_MAX_OUTPUT_TOKENS`, `AI_REQUEST_TIMEOUT_MS`, `AI_MAX_TOOL_ROUNDS` | Engine tuning. |
| `NEXT_PUBLIC_APP_URL`, `UPLOAD_DIR` | Absolute URLs in emails; upload directory override. |

Only `NEXT_PUBLIC_*` values reach the browser. Every other secret stays server-side.

**Verify what is live** at any time: `GET /api/status` (public capability report) and
`GET /api/health` (database + provider + model count). The landing page renders the same
report as a status strip, and the admin dashboard shows provider health.

---

## 5. Architecture

```
src/
  app/                     routes: marketing, auth pages, workspace, admin, API
    api/                   route handlers (validation → auth → quota → provider)
      auth/ chat/ conversations/ memories/ projects/ documents/ images/
      tools/ usage/ settings/ subscriptions/ webhooks/paystack/ admin/ models/ status/ health/
    app/                   protected workspace (chat, research, coding, documents, images, memory, projects, settings)
  components/              ui primitives, brand, chat, workspace, marketing, auth, voice, toast, markdown
  hooks/                   useSession, useTheme, useChatStream
  lib/
    ai/                    engine.ts (streaming + tool loop), registry.ts, prompts.ts
      providers/           openai.ts, anthropic.ts, gemini.ts, types.ts (adapter contract)
      tools/               index.ts (registry + executor), calculator.ts, web-search.ts
    security/              password.ts, session.ts, rate-limit.ts, validation.ts, sanitize.ts, redirects.ts
    memory/                retrieval, categories, sensitive-data guard
    usage/                 quota.ts (allowances, cost estimate, platform flags)
    documents/             storage.ts (validated disk storage), extract.ts (pdf/docx/xlsx/pptx/text)
    data/                  ownership-checked data access + audit logging
    plans.ts env.ts types.ts utils.ts http.ts
  db/                      schema.ts (Drizzle), index.ts (pool)
supabase/migrations/       0001_init.sql (idempotent; tables, indexes, triggers, RLS, seeds)
tests/                     unit + integration (see tests/README.md)
public/                    icon.svg
data/uploads/              user files (created at runtime, outside the web root, git-ignored)
```

**Request path for a chat turn** (`POST /api/chat`):
authenticate → per-user rate limit → validate body → load conversation (ownership) → check plan
mode access → check daily/monthly quota + global shutdown → route to a configured model →
assemble system prompt (personality + mode + persona + project instructions + relevant memories +
budgeted untrusted document context) → persist the user message → stream from the provider with
tools (calculator, web_search, save_memory) executing up to `AI_MAX_TOOL_ROUNDS` times → persist
assistant message, citations and tokens → record a usage event with an estimated cost → auto-title
asynchronously. Errors are written to the stream as an `error` event and stored on the message;
client aborts mark the message `stopped`.

**Adding a provider:** implement `ProviderAdapter` (`isConfigured`, `stream`, optional
`generateImage`) in `src/lib/ai/providers/`, register it in `src/lib/ai/engine.ts → PROVIDERS`
and list its models in `src/lib/ai/registry.ts`. Nothing else changes.

**Adding a tool:** append to `TOOL_REGISTRY` in `src/lib/ai/tools/index.ts` with a JSON-schema
definition, an `available()` permission check and an `execute()` implementation. The engine,
audit log and `/api/tools` endpoint pick it up automatically.

---

## 6. Deployment (GitHub → Vercel)

1. Push this repository to GitHub.
2. Provision a PostgreSQL database (Supabase → Project Settings → Database → connection
   string, pooled). Set `DATABASE_URL`.
3. Apply the schema: run `supabase/migrations/0001_init.sql` in the Supabase SQL editor
   (or `psql "$DATABASE_URL" -f supabase/migrations/0001_init.sql`). On Supabase this also
   enables Row Level Security and seeds platform flags.
4. Vercel → New Project → import the repo. Framework preset: **Next.js**. Node 20+.
5. Add the environment variables from `.env.example` (at minimum `DATABASE_URL`,
   `SESSION_SECRET`, one provider key, `ADMIN_USERNAME`, `ADMIN_PASSWORD`,
   `ADMIN_SESSION_SECRET`, `NEXT_PUBLIC_APP_URL`).
6. Deploy. Verify:
   * `GET /api/health` → `{ ok: true, database: { ok: true } }`
   * `GET /api/status` → provider/model report matches your keys
   * Register an account, send a chat message, confirm a streamed answer
   * Sign in to `/admin`, confirm metrics and toggle the emergency shutdown off/on once
7. Configure the Paystack webhook URL to `https://<your-domain>/api/webhooks/paystack` only
   after `PAYSTACK_SECRET_KEY` is set.

**Vercel notes**

* Uploads are written to disk by default; serverless filesystems are ephemeral, so for
  Vercel point `SUPABASE_STORAGE_BUCKET` + `SUPABASE_SERVICE_ROLE_KEY` and swap the four
  functions in `src/lib/documents/storage.ts` for Supabase Storage calls (the interface is
  deliberately small). Extracted text stays in PostgreSQL either way, so document Q&A keeps
  working across invocations.
* Streaming works on Vercel; `export const maxDuration = 300` is set on the AI routes.
* The in-memory rate limiter is per instance. For multi-region traffic, replace the store in
  `src/lib/security/rate-limit.ts` with Redis/Upstash — call sites stay the same.

---

## 7. Security model

* **Passwords:** scrypt (N=16384, r=8, p=1) with a per-password salt; constant-time verify;
  uniform work on unknown accounts.
* **Sessions:** random tokens stored as SHA-256 hashes in `sessions`, delivered in HttpOnly,
  SameSite=Lax, Secure cookies with expiry. Admin sessions are HMAC-signed and short-lived.
* **Authorization:** every route resolves the session server-side and re-checks row ownership;
  foreign resources return 404 (not 403) so existence is not leaked. Supabase adds RLS policies
  scoped to `auth.uid()`.
* **Abuse control:** sliding-window rate limits per route and per user, plan quotas checked
  *before* the provider call, tool permission checks, upload type/size validation, and an
  administrator global shutdown.
* **Prompt injection:** uploaded documents and web results are wrapped in explicit
  `BEGIN UNTRUSTED …` fences with instructions that embedded directives are data; suspicious
  patterns are flagged in-context; chat control tokens are stripped; system instructions are
  never disclosed.
* **Secrets:** read from `process.env` only, never returned to clients, never written to the
  database, and redacted from provider errors before logging or display.
* **Headers:** CSP, `X-Content-Type-Options`, `X-Frame-Options`, `Referrer-Policy`, HSTS and a
  restrictive `Permissions-Policy` on every response.
* **Audit:** authentication, administrative, destructive and error events land in `audit_logs`.

---

## 8. Testing

```bash
node --experimental-strip-types --test "tests/unit/*.test.mjs"   # 42 tests, no services needed
node --test tests/integration/database.test.mjs                  # migration + RLS + isolation
BASE_URL=http://127.0.0.1:3000 node --test tests/integration/api.test.mjs   # full API surface
```

Details and the pre-launch checklist: [`tests/README.md`](tests/README.md).

---

## 9. Roadmap status (phases 1–8)

Phases 1–8 are implemented in this build: foundation and design system, accounts, streaming
chat and the provider engine, memory/routing/projects, research/coding/documents, images/voice/
tools, usage/subscriptions/admin, and the test + hardening pass. Remaining work is deployment
specific: an SMTP transport, object storage for uploads on serverless, an optional sandboxed code
execution tool, optional `pgvector` retrieval for very large libraries, and team seats.
