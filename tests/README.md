# DIVINE AI — test suite

Two layers of automated tests, both using Node's built-in test runner (no extra
dependencies).

## Unit tests — real source modules, no server or database required

```bash
node --experimental-strip-types --test "tests/unit/*.test.mjs"
```

| File | Covers |
| --- | --- |
| `unit/calculator.test.mjs` | Expression evaluation, precedence, functions, error handling, and proof that the calculator is **not** a JavaScript evaluator (no `eval`/`Function` escape). |
| `unit/security.test.mjs` | Prompt-injection scanning, control-token stripping, untrusted-content wrapping, secret redaction, redirect guard, scrypt password hashing, constant-time comparison, token generation, password policy. |
| `unit/prompts-plans.test.mjs` | DIVINE AI personality, all five mode instruction sets, all eight working styles, memory/project/document context injection, document context budgeting, plan limits and mode gating. |
| `unit/validation.test.mjs` | Every zod schema: registration, login, chat, memory, project, settings, tool calls, document analysis, image requests, admin flags, plus the 400-shaped error contract and formatting helpers. |

## Integration tests — run against a live server and database

Start the app first (`npm run dev`, or `npm run build && npm start`), then:

```bash
# API surface: auth, isolation, limits, documents, tools, billing, admin
BASE_URL=http://127.0.0.1:3000 node --test tests/integration/api.test.mjs

# Database: migration applied, RLS enabled, constraints, cascades, isolation
DATABASE_URL=postgresql://postgres:postgres@127.0.0.1:5432/app_db \
  node --test tests/integration/database.test.mjs
```

Both files skip every test automatically when the target is unreachable, so they
are safe to leave in CI.

### What the API suite asserts

1. `/api/health` and `/api/status` report database and provider state truthfully.
2. Security headers (`X-Content-Type-Options`, `X-Frame-Options`, CSP) are served.
3. Signup creates user + profile + settings + free subscription; duplicate email → 409; weak password → 400.
4. Login issues an HttpOnly session; a wrong password issues nothing.
5. Logout invalidates the session.
6. Password recovery: honest behaviour when no SMTP provider is configured, token-based reset works, and the old password stops working. Expired/bogus tokens are rejected.
7. Every protected route returns 401 without a session.
8. Conversation lifecycle: create, list, search, rename, pin, archive, delete.
9. **Cross-user isolation**: a second account gets 404 (not 403) for another user's conversation, memory and project — read, update and delete — and never sees them in list responses.
10. Chat streams real SSE events when a provider is configured, and returns an accurate `503 provider_not_configured` error when it is not. **No simulated answers.**
11. Messages are persisted with the correct roles.
12. Memories: create/update/toggle/delete, and rejection of secret-shaped content.
13. Documents: multipart upload, text extraction, authenticated download, invalid extension rejection, cross-user 404, deletion removing the stored bytes.
14. Projects: scoped conversations, archive, delete (conversations survive, project files do not).
15. Tools: calculator executes correctly, unknown tools are rejected by validation, failing tools report `status: "error"` rather than silently succeeding.
16. Usage: server-side quota snapshot consistent with the plan.
17. Rate limiting: repeated failed logins eventually return 429 with `retryAfterMs`.
18. Subscriptions: plans expose limits without invented prices; checkout returns `503 payments_not_configured` until Paystack credentials exist.
19. Paystack webhook: unsigned and forged-signature requests are rejected.
20. Admin API: anonymous and normal-user access return 403; bad admin credentials are rejected.
21. Settings: persisted and reflected in the session payload; out-of-range values rejected.
22. Account deletion: password-confirmed, removes the account, kills the session.

### What the database suite asserts

* All 16 tables from the migration exist.
* Row Level Security is enabled on every user-owned table.
* Owner-scoped policies exist when running on Supabase (where `auth.uid()` is available).
* Unique constraints on email, session token hash, memory title and payment reference.
* Indexes for the hot query paths (conversation history, message ordering, usage aggregation).
* Foreign keys to `users` cascade, so account deletion cannot orphan rows.
* No secret-shaped columns; passwords only exist as `password_hash`.
* Platform flags are seeded with safe defaults (shutdown off, signups on).
* A live SQL-level cross-user isolation check.

## Pre-launch checklist

Do not launch publicly until these pass:

- [ ] `node --experimental-strip-types --test "tests/unit/*.test.mjs"` — all green.
- [ ] `node --test tests/integration/database.test.mjs` — RLS enabled on every user table.
- [ ] `node --test tests/integration/api.test.mjs` — cross-user isolation and rate limiting green.
- [ ] Chat verified end-to-end with at least one real provider key.
- [ ] `ADMIN_USERNAME` / `ADMIN_PASSWORD` / `ADMIN_SESSION_SECRET` set and rotated.
- [ ] `SESSION_SECRET` set to a long random value.
