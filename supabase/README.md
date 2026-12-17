# Supabase deployment path

DIVINE AI's reference build runs on **PostgreSQL + Drizzle ORM** with built-in, server-side session auth, because
Supabase isn't provisioned in the development sandbox. All data access goes through `src/lib/data/*`,
`src/lib/documents/store.ts`, `src/lib/memory/store.ts` and `src/lib/storage/index.ts`, every function of which takes
the owner's `userId` and scopes the query by it, so the backend can be swapped without touching UI or the AI engine.

This folder contains the equivalent **Supabase schema with Row Level Security**:

```
supabase/migrations/20250101000000_divine_ai_schema.sql
```

It is idempotent (re-runnable). It creates all required tables (`profiles`, `conversations`, `messages`, `memories`,
`projects`, `project_files`, `usage_events`, `feedback`, `subscriptions`, `generated_images`, `tool_executions`,
`user_settings`) plus `document_chunks`, `saved_outputs`, `billing_events`, `audit_logs`, `error_logs`, `abuse_reports`,
`app_settings`, with UUID keys, foreign keys, indexes, owner-only RLS policies, a private `user-files` storage bucket
with per-user folder policies, and a trigger that provisions `profiles`/`user_settings` on sign-up.

## Apply it

```bash
# with the Supabase CLI
supabase link --project-ref <ref>
supabase db push
# or paste the file into Supabase → SQL Editor → Run
```

## What still has to be done to run on Supabase

The migration is complete; the **application adapters are not yet switched**. To finish the migration:

1. Replace `src/lib/auth/*` + `src/app/api/auth/*` with `@supabase/ssr` (cookie sessions, email verification and
   password recovery are provided by Supabase Auth; map `getUserFromToken` to `supabase.auth.getUser()`).
2. Point `DATABASE_URL` at the Supabase pooled connection **or** re-implement `src/lib/data/*` with `supabase-js`
   using the user's JWT (so RLS is enforced by the database) and the service-role key for server-only tables
   (`usage_events` writes, `audit_logs`, `app_settings`, `billing_events`).
3. Implement `putObject/getObject/deleteObject` in `src/lib/storage/index.ts` against the `user-files` bucket.
4. Keep `SUPABASE_SERVICE_ROLE_KEY` **server-only** (never a `NEXT_PUBLIC_` variable).

Until then, deploy the app as-is with any managed Postgres (Neon, Supabase Postgres via `DATABASE_URL`, RDS…) and run
`npx drizzle-kit push` to create the schema.
