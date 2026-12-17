-- =============================================================================
-- DIVINE AI 1.0 — initial schema + Row Level Security
-- Target: Supabase PostgreSQL (also valid on plain PostgreSQL 13+).
--
-- This migration mirrors `src/db/schema.ts` (Drizzle) exactly. It is written to
-- be applied safely and repeatedly: every statement uses IF NOT EXISTS and every
-- policy is dropped before it is created.
--
--   psql "$DATABASE_URL" -f supabase/migrations/0001_init.sql
--   # or: supabase db push / apply through the Supabase SQL editor
--
-- Security model
--   * The Next.js server connects with the service role (or a dedicated role) and
--     performs its own ownership checks in `src/lib/data/*`.
--   * RLS below is the second line of defence: if a client ever talks to PostgREST
--     directly with a user JWT, it can only touch its own rows.
--   * `auth.uid()` is Supabase-specific. On plain PostgreSQL the policies are
--     created but inert unless a `request.jwt.claims` setting is provided.
-- =============================================================================

create extension if not exists pgcrypto;

-- ---------------------------------------------------------------- users
create table if not exists public.users (
  id                   uuid primary key default gen_random_uuid(),
  email                varchar(320) not null,
  password_hash        text,
  name                 varchar(120),
  role                 varchar(24)  not null default 'user',
  email_verified       boolean      not null default false,
  verification_token   text,
  verification_expires timestamptz,
  reset_token          text,
  reset_expires        timestamptz,
  status               varchar(24)  not null default 'active',
  last_login_at        timestamptz,
  created_at           timestamptz  not null default now(),
  updated_at           timestamptz  not null default now()
);
create unique index if not exists users_email_key on public.users (email);
create index if not exists users_role_idx on public.users (role);
create index if not exists users_status_idx on public.users (status);

-- ------------------------------------------------------------- sessions
create table if not exists public.sessions (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid not null references public.users(id) on delete cascade,
  token_hash varchar(128) not null,
  expires_at timestamptz not null,
  user_agent text,
  ip_address varchar(64),
  created_at timestamptz not null default now()
);
create unique index if not exists sessions_token_hash_key on public.sessions (token_hash);
create index if not exists sessions_user_id_idx on public.sessions (user_id);
create index if not exists sessions_expires_at_idx on public.sessions (expires_at);

-- ------------------------------------------------------------- profiles
create table if not exists public.profiles (
  user_id       uuid primary key references public.users(id) on delete cascade,
  display_name  varchar(120),
  avatar_url    text,
  bio           text,
  occupation    varchar(120),
  plan          varchar(24) not null default 'free',
  memory_enabled boolean    not null default true,
  theme         varchar(12) not null default 'dark',
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);
create index if not exists profiles_plan_idx on public.profiles (plan);

-- -------------------------------------------------------- user_settings
create table if not exists public.user_settings (
  user_id             uuid primary key references public.users(id) on delete cascade,
  default_mode        varchar(32) not null default 'fast',
  default_persona     varchar(48) not null default 'assistant',
  preferred_model_id  varchar(120),
  temperature         numeric     not null default 0.7,
  stream_responses    boolean     not null default true,
  voice_enabled       boolean     not null default false,
  voice_name          varchar(120),
  speech_rate         numeric     not null default 1,
  auto_title          boolean     not null default true,
  data_retention_days integer     not null default 365,
  created_at          timestamptz not null default now(),
  updated_at          timestamptz not null default now()
);

-- ------------------------------------------------------------- projects
create table if not exists public.projects (
  id           uuid primary key default gen_random_uuid(),
  user_id      uuid not null references public.users(id) on delete cascade,
  name         varchar(160) not null,
  description  text,
  instructions text,
  color        varchar(24) not null default '#6366F1',
  archived     boolean     not null default false,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now()
);
create index if not exists projects_user_id_idx on public.projects (user_id, archived);

-- -------------------------------------------------------- conversations
create table if not exists public.conversations (
  id              uuid primary key default gen_random_uuid(),
  user_id         uuid not null references public.users(id) on delete cascade,
  project_id      uuid references public.projects(id) on delete set null,
  title           varchar(200) not null default 'New conversation',
  mode            varchar(32) not null default 'fast',
  persona         varchar(48) not null default 'assistant',
  model_id        varchar(120),
  pinned          boolean not null default false,
  archived        boolean not null default false,
  message_count   integer not null default 0,
  last_message_at timestamptz not null default now(),
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now()
);
create index if not exists conversations_user_updated_idx on public.conversations (user_id, updated_at desc);
create index if not exists conversations_user_project_idx on public.conversations (user_id, project_id);
create index if not exists conversations_title_idx on public.conversations (user_id, pinned);

-- ------------------------------------------------------------- messages
create table if not exists public.messages (
  id                uuid primary key default gen_random_uuid(),
  conversation_id   uuid not null references public.conversations(id) on delete cascade,
  user_id           uuid not null references public.users(id) on delete cascade,
  role              varchar(16) not null,
  content           text not null default '',
  parent_id         uuid,
  mode              varchar(32),
  persona           varchar(48),
  model_id          varchar(120),
  provider          varchar(32),
  status            varchar(16) not null default 'complete',
  error             text,
  prompt_tokens     integer not null default 0,
  completion_tokens integer not null default 0,
  citations         jsonb,
  attachments       jsonb,
  feedback          varchar(8),
  created_at        timestamptz not null default now()
);
create index if not exists messages_conversation_created_idx on public.messages (conversation_id, created_at);
create index if not exists messages_user_id_idx on public.messages (user_id);
create index if not exists messages_status_idx on public.messages (status);

-- ------------------------------------------------------------- memories
create table if not exists public.memories (
  id           uuid primary key default gen_random_uuid(),
  user_id      uuid not null references public.users(id) on delete cascade,
  category     varchar(48) not null default 'preference',
  title        varchar(200) not null,
  content      text not null,
  source       varchar(16) not null default 'user',
  enabled      boolean not null default true,
  use_count    integer not null default 0,
  last_used_at timestamptz,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now()
);
create index if not exists memories_user_category_idx on public.memories (user_id, category);
create unique index if not exists memories_user_title_key on public.memories (user_id, title);

-- -------------------------------------------------------- project_files
create table if not exists public.project_files (
  id               uuid primary key default gen_random_uuid(),
  user_id          uuid not null references public.users(id) on delete cascade,
  project_id       uuid references public.projects(id) on delete cascade,
  conversation_id  uuid references public.conversations(id) on delete set null,
  name             varchar(255) not null,
  mime_type        varchar(160) not null,
  size_bytes       integer not null default 0,
  checksum         varchar(64),
  storage_path     text,
  kind             varchar(24) not null default 'document',
  status           varchar(24) not null default 'ready',
  text_content     text,
  text_length      integer not null default 0,
  meta             jsonb,
  extraction_error text,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now()
);
create index if not exists project_files_user_idx on public.project_files (user_id, created_at desc);
create index if not exists project_files_project_idx on public.project_files (project_id);

-- --------------------------------------------------------- usage_events
create table if not exists public.usage_events (
  id                  uuid primary key default gen_random_uuid(),
  user_id             uuid not null references public.users(id) on delete cascade,
  kind                varchar(32) not null,
  provider            varchar(32),
  model_id            varchar(120),
  conversation_id     uuid,
  prompt_tokens       integer not null default 0,
  completion_tokens   integer not null default 0,
  estimated_cost_usd  numeric(12,6) not null default 0,
  status              varchar(24) not null default 'ok',
  duration_ms         integer,
  error_message       text,
  created_at          timestamptz not null default now()
);
create index if not exists usage_events_user_created_idx on public.usage_events (user_id, created_at desc);
create index if not exists usage_events_kind_idx on public.usage_events (kind, created_at desc);

-- ------------------------------------------------------------- feedback
create table if not exists public.feedback (
  id              uuid primary key default gen_random_uuid(),
  user_id         uuid not null references public.users(id) on delete cascade,
  message_id      uuid references public.messages(id) on delete cascade,
  conversation_id uuid,
  rating          varchar(8) not null,
  comment         text,
  created_at      timestamptz not null default now()
);
create index if not exists feedback_user_idx on public.feedback (user_id, created_at desc);

-- -------------------------------------------------------- subscriptions
create table if not exists public.subscriptions (
  id                  uuid primary key default gen_random_uuid(),
  user_id             uuid not null references public.users(id) on delete cascade,
  plan                varchar(24) not null default 'free',
  status              varchar(24) not null default 'active',
  provider            varchar(24) not null default 'none',
  provider_reference  varchar(160),
  amount              integer,
  currency            varchar(8) not null default 'USD',
  current_period_end  timestamptz,
  cancel_at_period_end boolean not null default false,
  created_at          timestamptz not null default now(),
  updated_at          timestamptz not null default now()
);
create index if not exists subscriptions_user_idx on public.subscriptions (user_id);
create unique index if not exists subscriptions_provider_ref_key on public.subscriptions (provider, provider_reference);

-- ----------------------------------------------------- generated_images
create table if not exists public.generated_images (
  id               uuid primary key default gen_random_uuid(),
  user_id          uuid not null references public.users(id) on delete cascade,
  conversation_id  uuid,
  prompt           text not null,
  revised_prompt   text,
  provider         varchar(32) not null,
  model_id         varchar(120) not null,
  size             varchar(24),
  mime_type        varchar(64) not null default 'image/png',
  storage_path     text not null,
  bytes            integer not null default 0,
  status           varchar(24) not null default 'ready',
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now()
);
create index if not exists generated_images_user_idx on public.generated_images (user_id, created_at desc);

-- ---------------------------------------------------- tool_executions
create table if not exists public.tool_executions (
  id              uuid primary key default gen_random_uuid(),
  user_id         uuid not null references public.users(id) on delete cascade,
  conversation_id uuid,
  tool            varchar(64) not null,
  input           jsonb,
  output          jsonb,
  status          varchar(24) not null default 'ok',
  duration_ms     integer,
  error_message   text,
  created_at      timestamptz not null default now()
);
create index if not exists tool_executions_user_idx on public.tool_executions (user_id, created_at desc);

-- ----------------------------------------------------- platform_flags
create table if not exists public.platform_flags (
  key        varchar(64) primary key,
  value      jsonb not null,
  updated_by uuid,
  updated_at timestamptz not null default now()
);

-- -------------------------------------------------------- audit_logs
create table if not exists public.audit_logs (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid,
  action     varchar(96) not null,
  entity     varchar(64),
  entity_id  varchar(96),
  ip_address varchar(64),
  user_agent text,
  meta       jsonb,
  created_at timestamptz not null default now()
);
create index if not exists audit_logs_action_idx on public.audit_logs (action, created_at desc);
create index if not exists audit_logs_user_idx on public.audit_logs (user_id, created_at desc);

-- ---------------------------------------------------------------------
-- updated_at trigger (keeps timestamps honest without app-level code)
-- ---------------------------------------------------------------------
create or replace function public.touch_updated_at()
returns trigger language plpgsql as $$
begin
  new.updated_at = now();
  return new;
end $$;

do $$
declare t text;
begin
  foreach t in array array['users','profiles','user_settings','projects','conversations','memories','project_files','subscriptions','generated_images']
  loop
    execute format('drop trigger if exists %I on public.%I', t || '_touch_updated_at', t);
    execute format('create trigger %I before update on public.%I for each row execute function public.touch_updated_at()', t || '_touch_updated_at', t);
  end loop;
end $$;

-- ---------------------------------------------------------------------
-- Row Level Security
--   Owner-only access for every user-owned table. The application server uses
--   the service role (which bypasses RLS) and additionally re-checks ownership
--   in application code.
-- ---------------------------------------------------------------------
alter table public.users            enable row level security;
alter table public.sessions         enable row level security;
alter table public.profiles         enable row level security;
alter table public.user_settings    enable row level security;
alter table public.projects         enable row level security;
alter table public.conversations    enable row level security;
alter table public.messages         enable row level security;
alter table public.memories         enable row level security;
alter table public.project_files    enable row level security;
alter table public.usage_events     enable row level security;
alter table public.feedback         enable row level security;
alter table public.subscriptions    enable row level security;
alter table public.generated_images enable row level security;
alter table public.tool_executions  enable row level security;
alter table public.audit_logs       enable row level security;
alter table public.platform_flags   enable row level security;

-- Policies require Supabase's `auth.uid()`. On plain PostgreSQL the block is
-- skipped so this file can still be applied to a local database.
do $$
declare
  t text;
  owner_col text;
  has_auth_uid boolean;
begin
  select exists (
    select 1 from pg_proc p
    join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'auth' and p.proname = 'uid'
  ) into has_auth_uid;

  if not has_auth_uid then
    raise notice 'auth.uid() not present — skipping RLS policy creation (Supabase-only section).';
    return;
  end if;

  for t, owner_col in
    select * from (values
      ('sessions','user_id'),
      ('projects','user_id'),
      ('conversations','user_id'),
      ('messages','user_id'),
      ('memories','user_id'),
      ('project_files','user_id'),
      ('usage_events','user_id'),
      ('feedback','user_id'),
      ('subscriptions','user_id'),
      ('generated_images','user_id'),
      ('tool_executions','user_id'),
      ('profiles','user_id'),
      ('user_settings','user_id'),
      ('audit_logs','user_id')
    ) as v(tbl, col)
  loop
    execute format('drop policy if exists %I on public.%I', t || '_owner_all', t);
    execute format(
      'create policy %I on public.%I for all using (%I = auth.uid()) with check (%I = auth.uid())',
      t || '_owner_all', t, owner_col, owner_col
    );
  end loop;

  -- platform_flags: readable by signed-in users, writable only by the service role.
  execute 'drop policy if exists platform_flags_read on public.platform_flags';
  execute 'create policy platform_flags_read on public.platform_flags for select using (auth.uid() is not null)';
end $$;

-- Administrators (role = 'admin') get full read access for the dashboard when
-- connecting with a user JWT; writes still require the service role.
do $$
begin
  if exists (select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'auth' and p.proname = 'uid') then
    execute 'drop policy if exists users_self_read on public.users';
    execute 'create policy users_self_read on public.users for select using (id = auth.uid() or exists (select 1 from public.users a where a.id = auth.uid() and a.role = ''admin''))';
    execute 'drop policy if exists users_self_update on public.users';
    execute 'create policy users_self_update on public.users for update using (id = auth.uid())';
  end if;
end $$;

-- ---------------------------------------------------------------------
-- Supabase Storage bucket for user uploads (optional; the app defaults to
-- local disk storage under data/uploads when Supabase is not configured).
-- ---------------------------------------------------------------------
do $$
begin
  if to_regclass('storage.buckets') is not null then
    insert into storage.buckets (id, name, public)
    values ('divine-ai-files', 'divine-ai-files', false)
    on conflict (id) do update set public = false;
  end if;
exception when others then null;
end $$;

-- ---------------------------------------------------------------------
-- Seed platform flags with safe defaults (idempotent).
-- ---------------------------------------------------------------------
insert into public.platform_flags (key, value) values
  ('global_shutdown', 'false'::jsonb),
  ('shutdown_message', '"DIVINE AI is temporarily paused for maintenance."'::jsonb),
  ('allow_signups', 'true'::jsonb),
  ('feature_research', 'true'::jsonb),
  ('feature_images', 'true'::jsonb),
  ('feature_documents', 'true'::jsonb),
  ('feature_voice', 'true'::jsonb),
  ('max_requests_per_minute', '60'::jsonb)
on conflict (key) do nothing;
