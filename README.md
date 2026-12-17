# DIVINE AI — Intelligence Without Limits

A multi-user, provider-independent AI workspace: streaming chat, research with citations, coding studio, document
intelligence, image studio, memory, projects, voice, usage controls, subscriptions and an admin dashboard.

> **Honest status.** Everything below is implemented and wired to real backends. Anything that needs an external
> account (AI keys, web search, image provider, email, Paystack) is **off until you configure it** and the UI says
> so. No AI responses, search results, citations, images or payments are ever simulated.

## Stack

| Layer | Choice |
|---|---|
| Frontend | Next.js 16 (App Router), React 19, TypeScript, Tailwind CSS 4, lucide-react |
| Backend | Next.js route handlers (Node runtime), NDJSON streaming, Zod validation |
| Database | PostgreSQL via Drizzle ORM (`src/db/schema.ts`) — Supabase migration with RLS in `supabase/` |
| Auth | Server-side sessions (httpOnly cookie, hashed tokens), scrypt password hashing |
| AI | Adapters for OpenAI-compatible APIs, Anthropic, Google Gemini (plain `fetch`, no SDK lock-in) |
| Markdown | react-markdown + remark-gfm + rehype-highlight |
| Files | `jszip` (DOCX/XLSX/PPTX), `unpdf` (PDF) |
| Tests | Vitest |

Pinned/installed dependency list: see `package.json` (`zod`, `lucide-react`, `react-markdown`, `remark-gfm`,
`rehype-highlight`, `highlight.js`, `jszip`, `unpdf`, `vitest`).

## Supabase vs. what ships

The sandbox this was built in provides local PostgreSQL, not Supabase. The app therefore ships with Postgres +
Drizzle + built-in auth. A complete idempotent Supabase schema with Row Level Security and storage policies is in
`supabase/migrations/`, and `supabase/README.md` lists exactly what to swap to run fully on Supabase Auth/Storage.
Cross-user isolation is enforced today in the data layer (every accessor requires `userId`) and verified by tests.

## Getting started

```bash
cp .env.example .env        # fill in only what you need
npm install
npx drizzle-kit push        # creates the schema
npm run dev                 # http://localhost:3000
npx vitest run              # automated tests (needs DATABASE_URL)
```

Minimum to chat: set `OPENAI_API_KEY` **and** `OPENAI_MODEL` (or the Anthropic / Gemini equivalents).
Only models you list are ever offered — nothing is hardcoded.

## Environment variables

See `.env.example` for the full annotated list. Highlights:

| Variable | Purpose |
|---|---|
| `DATABASE_URL` | Postgres connection |
| `OPENAI_API_KEY`, `OPENAI_MODEL`, `OPENAI_MODELS`, `OPENAI_BASE_URL` | OpenAI or any OpenAI-compatible API. `OPENAI_MODELS=a,b:advanced` marks advanced-tier models |
| `ANTHROPIC_API_KEY`, `ANTHROPIC_MODEL(S)`, `ANTHROPIC_MAX_TOKENS` | Anthropic |
| `GEMINI_API_KEY`, `GEMINI_MODEL(S)` | Google Gemini (no tool-calling in this adapter) |
| `DIVINE_MODEL_FAST/SMART/RESEARCH/CODING/CREATIVE` | Pin a mode to `provider:model` |
| `WEB_SEARCH_PROVIDER` (`tavily`\|`brave`), `WEB_SEARCH_API_KEY` | Enables Research mode |
| `IMAGE_PROVIDER_API_KEY`, `IMAGE_MODEL` | Enables image generation/editing (OpenAI Images API) |
| `RESEND_API_KEY`, `EMAIL_FROM` | Verification + password-reset email |
| `REQUIRE_EMAIL_VERIFICATION` | Block login until the email is verified |
| `PAYSTACK_SECRET_KEY`, `PAYSTACK_PLAN_*`, `PAYSTACK_AMOUNT_*` | Subscriptions (prices live in Paystack) |
| `MODEL_PRICING_JSON` | USD per 1M tokens, enables cost tracking |
| `ADMIN_USERNAME`, `ADMIN_PASSWORD`, `ADMIN_SESSION_SECRET` | Enables `/admin` (secret ≥ 16 chars) |

All secrets are read server-side only. `DEV_SHOW_EMAIL_LINKS` is ignored in production.

## Architecture

```
src/
  app/                    routes: landing, (auth), (legal), app/* workspace, admin/*, api/*
  components/             ui primitives, chat, landing, documents, images, memory, projects, settings, admin
  hooks/                  useSpeech (recognition + synthesis)
  lib/
    ai/                   types, registry, router, prompts, context, search, engine, tools/, providers/
    auth/                 password, session, tokens + email
    security/             http (api wrappers, CSRF origin check), rate-limit, sanitize, audit, admin session
    usage/                plans, limits (quotas), tracker (tokens + cost)
    memory/ documents/ storage/ images/ billing/ settings/ data/ admin/
  db/                     Drizzle schema + client
supabase/                 migration + RLS + migration notes
tests/                    Vitest suites
```

### AI engine
`registry` (only configured models) → `router` (mode, plan allowance, vision, explicit choice, env overrides) →
`prompts` (personas × modes, security rules) → `context` (token-budgeted window) → `engine` (research pipeline +
tool loop) → `providers/*` (streaming adapters). `POST /api/chat` streams NDJSON events:
`meta, status, sources, delta, tool, done, error`. Stop = client abort → upstream abort → partial reply saved.

### Research
Plan queries (model) → search (Tavily/Brave) → de-dupe/number sources → ground the answer with `[n]` citations that
are validated client-side against the real source list. If search fails, the model is told it has no sources and must
say the answer is unverified.

### Tools
`calculator`, `get_datetime`, `search_documents`, `read_document`, `analyze_table` (exact stats), `web_search`
(research mode). Each has a Zod schema, JSON schema, permission class, timeout, per-request call limit, output cap and a
`tool_executions` audit row. `external` permission tools (email, calendar) are **not implemented**; the permission gate
exists but nothing is exposed. There is **no code execution**; the AI is instructed never to claim code was run.

### Security
httpOnly + SameSite cookies, hashed session tokens, per-IP and per-account login throttling, same-origin (CSRF) check on
all mutations, strict CSP and security headers (`next.config.ts`), Zod validation everywhere, magic-byte file validation,
zip-bomb guard, private file storage served only through ownership-checked routes, prompt-injection fencing
(`<untrusted_*>` blocks, tag escaping), secret redaction in logs, audit log, signed admin cookies (HMAC, constant-time
checks), Paystack HMAC-SHA512 webhook verification + server-side transaction verification + idempotent events.

### Usage & cost control
Per-plan daily/monthly request + token limits, research/image/advanced-model sub-limits, checked **on the server before
any provider call**; provider failures don't consume allowance; admin-editable limits; global emergency shutdown and
feature flags; per-event token + cost tracking. The in-memory rate limiter is per-instance — back
`lib/security/rate-limit.ts` with Redis/Upstash when running multiple instances. DB quotas are cross-instance.

## Tests

`npx vitest run` — 57 tests: password hashing and policy, sessions/logout, one-time tokens (password recovery),
admin session signing, model registry/routing, context trimming, prompt rules, calculator safety, SSE streaming, provider
error mapping, retry policy, tool loop, citation validation, rate limiting, CSRF, sensitive-data detection, Paystack
signatures, file validation, DOCX/PPTX/XLSX extraction, table statistics, usage limits & shutdown, and **cross-user
isolation** for conversations, messages, memories, projects, files and retrieval.

Before a public launch also run an end-to-end pass with real provider keys, and (if you adopt Supabase) add RLS tests
that run as two authenticated JWTs.

## Deploying (Vercel)

1. Push to GitHub (`.env` is git-ignored).
2. Create a managed Postgres (Neon / Supabase / RDS); set `DATABASE_URL`; run `npx drizzle-kit push` once.
3. Import the repo in Vercel, add the environment variables from `.env.example` (server-side only), set `APP_URL` to
   your domain, and deploy.
4. **Storage:** the default driver writes to local disk, which is ephemeral on Vercel. Implement the three functions in
   `src/lib/storage/index.ts` for Supabase Storage / S3 before enabling uploads in production.
5. Paystack: point the webhook to `https://<domain>/api/billing/webhook`.

Deployment has **not** been performed from this environment, so no hosted deployment is claimed.

## Roadmap status

| Phase | Status |
|---|---|
| 1 Foundation, design system, landing | Done |
| 2 Auth, profiles, settings, account deletion | Done (built-in auth; Supabase swap documented) |
| 3 Chat, provider adapters, streaming, history | Done |
| 4 Memory, routing, projects | Done |
| 5 Research, coding studio, documents | Done (lexical retrieval via Postgres FTS; embeddings are an optional extension) |
| 6 Image studio, voice, tools | Done (calendar/email/code-execution intentionally not connected) |
| 7 Usage limits, subscriptions, admin | Done (Paystack; Business team features marked *planned*) |
| 8 Security tests, a11y, optimisation | Automated tests done; needs live-key E2E + external pen-test before launch |

## Known limitations
- Team workspaces/shared projects (Business plan) are architecture-only and labelled "planned".
- Gemini adapter doesn't support tool calling; Gemini chats still work.
- Voice input relies on the browser's Web Speech API (not available in every browser).
- Scanned PDFs have no text layer; use Image Studio → Extract text on page images.
