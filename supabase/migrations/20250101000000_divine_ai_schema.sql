-- DIVINE AI — Supabase schema + Row Level Security.
-- Idempotent: safe to run repeatedly (create ... if not exists / drop policy if exists).
--
-- NOTE: this is the Supabase deployment path. The application code in this repository ships with a
-- Postgres + Drizzle data layer and its own session auth (see supabase/README.md). This migration mirrors
-- the same data model on Supabase Auth (auth.users) and enforces ownership with RLS so that, once the
-- data layer is pointed at Supabase, a user can only ever reach their own rows even if app code has a bug.

create extension if not exists pgcrypto;

-- ───────── Identity ─────────
create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  email text not null,
  display_name text,
  status text not null default 'active' check (status in ('active','suspended')),
  email_verified_at timestamptz,
  last_seen_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create unique index if not exists profiles_email_key on public.profiles (lower(email));

create table if not exists public.user_settings (
  user_id uuid primary key references public.profiles(id) on delete cascade,
  memory_enabled boolean not null default true,
  default_mode text not null default 'smart',
  default_persona text not null default 'assistant',
  theme text not null default 'dark',
  voice_name text,
  voice_rate real not null default 1,
  auto_speak boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- Create a profile + settings row whenever a Supabase Auth user signs up.
create or replace function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into public.profiles (id, email, display_name, email_verified_at)
  values (new.id, new.email, new.raw_user_meta_data->>'name', new.email_confirmed_at)
  on conflict (id) do nothing;
  insert into public.user_settings (user_id) values (new.id) on conflict do nothing;
  return new;
end $$;
drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created after insert on auth.users for each row execute function public.handle_new_user();

-- ───────── Workspace ─────────
create table if not exists public.projects (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  name text not null,
  description text not null default '',
  instructions text not null default '',
  archived boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists projects_user_idx on public.projects (user_id, archived);

create table if not exists public.conversations (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  project_id uuid references public.projects(id) on delete set null,
  title text not null default 'New chat',
  mode text not null default 'smart',
  persona text not null default 'assistant',
  pinned boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  last_message_at timestamptz not null default now()
);
create index if not exists conversations_user_recent_idx on public.conversations (user_id, last_message_at desc);
create index if not exists conversations_project_idx on public.conversations (project_id);

create table if not exists public.messages (
  id uuid primary key default gen_random_uuid(),
  conversation_id uuid not null references public.conversations(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  role text not null check (role in ('user','assistant')),
  content text not null default '',
  attachments jsonb not null default '[]',
  sources jsonb not null default '[]',
  tool_calls jsonb not null default '[]',
  provider text, model text,
  status text not null default 'complete' check (status in ('complete','stopped','error')),
  tokens_in integer not null default 0,
  tokens_out integer not null default 0,
  created_at timestamptz not null default now()
);
create index if not exists messages_conversation_idx on public.messages (conversation_id, created_at);
create index if not exists messages_user_idx on public.messages (user_id);

create table if not exists public.feedback (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  message_id uuid not null references public.messages(id) on delete cascade,
  rating smallint not null check (rating in (-1, 1)),
  comment text,
  created_at timestamptz not null default now(),
  unique (user_id, message_id)
);

create table if not exists public.memories (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  project_id uuid references public.projects(id) on delete cascade,
  category text not null default 'preferences',
  content text not null check (char_length(content) <= 600),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists memories_user_idx on public.memories (user_id, category);

create table if not exists public.saved_outputs (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  project_id uuid not null references public.projects(id) on delete cascade,
  title text not null, content text not null,
  created_at timestamptz not null default now()
);
create index if not exists saved_outputs_project_idx on public.saved_outputs (project_id);

-- ───────── Files, images ─────────
create table if not exists public.project_files (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  project_id uuid references public.projects(id) on delete set null,
  name text not null, mime_type text not null,
  kind text not null default 'document' check (kind in ('document','image')),
  size_bytes bigint not null,
  storage_key text not null,            -- path inside the private 'user-files' bucket: <user_id>/<uuid>
  extracted_text text, text_chars integer not null default 0,
  status text not null default 'ready', error text,
  created_at timestamptz not null default now()
);
create index if not exists project_files_user_idx on public.project_files (user_id, created_at);
create index if not exists project_files_project_idx on public.project_files (project_id);

create table if not exists public.document_chunks (
  id uuid primary key default gen_random_uuid(),
  file_id uuid not null references public.project_files(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  idx integer not null, content text not null
);
create index if not exists document_chunks_file_idx on public.document_chunks (file_id, idx);
create index if not exists document_chunks_fts_idx on public.document_chunks using gin (to_tsvector('english', content));
-- Optional RAG upgrade: create extension vector; alter table document_chunks add column embedding vector(1536);

create table if not exists public.generated_images (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  prompt text not null, kind text not null default 'generated',
  provider text not null, model text not null,
  storage_key text not null, mime_type text not null default 'image/png',
  created_at timestamptz not null default now()
);
create index if not exists generated_images_user_idx on public.generated_images (user_id, created_at);

-- ───────── Tools, usage, billing ─────────
create table if not exists public.tool_executions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  conversation_id uuid references public.conversations(id) on delete set null,
  tool_name text not null, input jsonb not null default '{}', output_summary text,
  status text not null check (status in ('ok','error','denied')),
  duration_ms integer not null default 0,
  created_at timestamptz not null default now()
);
create index if not exists tool_executions_user_idx on public.tool_executions (user_id, created_at);

create table if not exists public.usage_events (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  kind text not null, mode text, provider text, model text,
  advanced boolean not null default false,
  tokens_in integer not null default 0, tokens_out integer not null default 0,
  cost_usd numeric(12,6),
  status text not null default 'ok', error_code text, latency_ms integer,
  created_at timestamptz not null default now()
);
create index if not exists usage_events_user_idx on public.usage_events (user_id, created_at);
create index if not exists usage_events_created_idx on public.usage_events (created_at);

create table if not exists public.subscriptions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null unique references public.profiles(id) on delete cascade,
  plan text not null default 'free' check (plan in ('free','starter','pro','business')),
  status text not null default 'active' check (status in ('active','canceled','past_due')),
  provider text not null default 'manual',
  provider_reference text, provider_customer_code text, provider_subscription_code text,
  current_period_end timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.billing_events (
  id uuid primary key default gen_random_uuid(),
  provider text not null, event_key text not null, type text not null,
  user_id uuid references public.profiles(id) on delete set null,
  payload jsonb not null default '{}',
  created_at timestamptz not null default now(),
  unique (provider, event_key)
);

-- ───────── Operations (service-role only) ─────────
create table if not exists public.audit_logs (id uuid primary key default gen_random_uuid(), user_id uuid references public.profiles(id) on delete set null, action text not null, meta jsonb not null default '{}', created_at timestamptz not null default now());
create table if not exists public.error_logs (id uuid primary key default gen_random_uuid(), user_id uuid references public.profiles(id) on delete set null, scope text not null, code text not null, message text not null, meta jsonb not null default '{}', created_at timestamptz not null default now());
create table if not exists public.abuse_reports (id uuid primary key default gen_random_uuid(), reporter_id uuid references public.profiles(id) on delete set null, message_id uuid references public.messages(id) on delete set null, message_excerpt text, reason text not null, details text, status text not null default 'open', created_at timestamptz not null default now(), resolved_at timestamptz);
create table if not exists public.app_settings (key text primary key, value jsonb not null, updated_at timestamptz not null default now());
create index if not exists audit_logs_created_idx on public.audit_logs (created_at);
create index if not exists error_logs_created_idx on public.error_logs (created_at);
create index if not exists abuse_reports_status_idx on public.abuse_reports (status, created_at);

-- ───────── Row Level Security ─────────
-- Owner-only (read + write) tables.
do $$
declare t text;
begin
  foreach t in array array['user_settings','projects','conversations','messages','feedback','memories','saved_outputs','project_files','document_chunks','generated_images'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('drop policy if exists %I on public.%I', t || '_owner', t);
    execute format('create policy %I on public.%I for all to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid())', t || '_owner', t);
  end loop;
end $$;

-- Read-only for the owner; writes happen only through the server (service role bypasses RLS).
do $$
declare t text;
begin
  foreach t in array array['tool_executions','usage_events','subscriptions'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('drop policy if exists %I on public.%I', t || '_owner_read', t);
    execute format('create policy %I on public.%I for select to authenticated using (user_id = auth.uid())', t || '_owner_read', t);
  end loop;
end $$;

alter table public.profiles enable row level security;
drop policy if exists profiles_self_read on public.profiles;
create policy profiles_self_read on public.profiles for select to authenticated using (id = auth.uid());
drop policy if exists profiles_self_update on public.profiles;
create policy profiles_self_update on public.profiles for update to authenticated using (id = auth.uid()) with check (id = auth.uid() and status = 'active');

-- Integrity: a conversation's messages must belong to the same user as the conversation.
create or replace function public.enforce_message_owner() returns trigger language plpgsql as $$
begin
  if not exists (select 1 from public.conversations c where c.id = new.conversation_id and c.user_id = new.user_id) then
    raise exception 'message owner must match conversation owner';
  end if;
  return new;
end $$;
drop trigger if exists messages_owner_check on public.messages;
create trigger messages_owner_check before insert or update on public.messages for each row execute function public.enforce_message_owner();

-- Service-role-only tables: RLS on with NO policies = no access for anon/authenticated.
alter table public.billing_events enable row level security;
alter table public.audit_logs enable row level security;
alter table public.error_logs enable row level security;
alter table public.abuse_reports enable row level security;
alter table public.app_settings enable row level security;

-- ───────── Storage: private bucket, per-user folders ─────────
insert into storage.buckets (id, name, public) values ('user-files', 'user-files', false) on conflict (id) do nothing;
drop policy if exists "user-files owner" on storage.objects;
create policy "user-files owner" on storage.objects for all to authenticated
  using (bucket_id = 'user-files' and (storage.foldername(name))[1] = auth.uid()::text)
  with check (bucket_id = 'user-files' and (storage.foldername(name))[1] = auth.uid()::text);
