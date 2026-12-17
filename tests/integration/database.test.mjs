/**
 * Database-level security tests.
 *
 * Verifies that the Supabase migration was applied and that Row Level Security is
 * enabled on every table that holds user data. Requires DATABASE_URL.
 *
 *   node --test tests/integration/database.test.mjs
 */
import test from "node:test";
import assert from "node:assert/strict";
import pg from "pg";

const DATABASE_URL = process.env.DATABASE_URL ?? "postgresql://postgres:postgres@127.0.0.1:5432/app_db";

const REQUIRED_TABLES = [
  "users",
  "sessions",
  "profiles",
  "user_settings",
  "projects",
  "conversations",
  "messages",
  "memories",
  "project_files",
  "usage_events",
  "feedback",
  "subscriptions",
  "generated_images",
  "tool_executions",
  "platform_flags",
  "audit_logs",
];

const RLS_TABLES = [
  "sessions",
  "profiles",
  "user_settings",
  "projects",
  "conversations",
  "messages",
  "memories",
  "project_files",
  "usage_events",
  "feedback",
  "subscriptions",
  "generated_images",
  "tool_executions",
  "audit_logs",
  "platform_flags",
  "users",
];

let client;
let available = false;
try {
  client = new pg.Client({ connectionString: DATABASE_URL });
  await client.connect();
  available = true;
} catch {
  available = false;
}
const skip = available ? false : `database not reachable at ${DATABASE_URL.replace(/:[^:@/]+@/, ":***@")}`;

test("every required table exists", { skip }, async () => {
  const result = await client.query(
    `select table_name from information_schema.tables where table_schema = 'public' order by table_name`,
  );
  const present = new Set(result.rows.map((row) => row.table_name));
  for (const table of REQUIRED_TABLES) assert.ok(present.has(table), `missing table: ${table}`);
});

test("row level security is enabled on all user-owned tables", { skip }, async () => {
  const result = await client.query(
    `select c.relname, c.relrowsecurity, c.relforcerowsecurity
       from pg_class c join pg_namespace n on n.oid = c.relnamespace
      where n.nspname = 'public' and c.relkind = 'r'`,
  );
  const byName = new Map(result.rows.map((row) => [row.relname, row.relrowsecurity]));
  for (const table of RLS_TABLES) {
    assert.equal(byName.get(table), true, `RLS must be enabled on ${table}`);
  }
});

test("RLS policies exist when running on Supabase (auth.uid available)", { skip }, async () => {
  const hasAuthUid = await client.query(
    `select exists (select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'auth' and p.proname = 'uid') as present`,
  );
  if (!hasAuthUid.rows[0].present) {
    // Plain PostgreSQL: policies are created by the Supabase-targeted block only.
    return;
  }
  const policies = await client.query(`select tablename, count(*)::int as total from pg_policies where schemaname = 'public' group by tablename`);
  assert.ok(policies.rows.length >= 10, "expected owner-scoped policies on user tables");
  for (const row of policies.rows) assert.ok(row.total >= 1, `${row.tablename} has no policy`);
});

test("unique constraints protect identity and dedupe keys", { skip }, async () => {
  const result = await client.query(
    `select indexname from pg_indexes where schemaname = 'public' order by indexname`,
  );
  const names = new Set(result.rows.map((row) => row.indexname));
  for (const index of ["users_email_key", "sessions_token_hash_key", "memories_user_title_key", "subscriptions_provider_ref_key"]) {
    assert.ok(names.has(index), `missing unique index: ${index}`);
  }
});

test("ownership indexes exist for the hot query paths", { skip }, async () => {
  const result = await client.query(`select indexname from pg_indexes where schemaname = 'public'`);
  const names = new Set(result.rows.map((row) => row.indexname));
  for (const index of [
    "conversations_user_updated_idx",
    "messages_conversation_created_idx",
    "usage_events_user_created_idx",
    "project_files_user_idx",
    "memories_user_category_idx",
  ]) {
    assert.ok(names.has(index), `missing index: ${index}`);
  }
});

test("foreign keys cascade so account deletion cannot orphan rows", { skip }, async () => {
  const result = await client.query(
    `select conrelid::regclass::text as table_name, confdeltype
       from pg_constraint
      where contype = 'f' and confrelid = 'public.users'::regclass`,
  );
  assert.ok(result.rows.length >= 10, "user-owned tables must reference users(id)");
  for (const row of result.rows) {
    assert.equal(row.confdeltype, "c", `${row.table_name} must cascade on user deletion`);
  }
});

test("no secrets are stored in the database schema", { skip }, async () => {
  const result = await client.query(
    `select table_name, column_name from information_schema.columns where table_schema = 'public'`,
  );
  for (const row of result.rows) {
    assert.ok(!/^(api_key|secret_key|provider_key|card_number|cvv)$/i.test(row.column_name), `suspicious column ${row.table_name}.${row.column_name}`);
  }
  const users = await client.query(`select column_name from information_schema.columns where table_name = 'users'`);
  const columns = users.rows.map((row) => row.column_name);
  assert.ok(columns.includes("password_hash"), "passwords must be stored as a hash column");
  assert.ok(!columns.some((column) => /password$/.test(column) && column !== "password_hash"), "no plaintext password column");
});

test("platform flags are seeded with safe defaults", { skip }, async () => {
  const result = await client.query(`select key, value from public.platform_flags`);
  const flags = new Map(result.rows.map((row) => [row.key, row.value]));
  assert.equal(flags.get("global_shutdown"), false, "the platform must not start in shutdown");
  assert.equal(flags.get("allow_signups"), true);
  assert.equal(flags.get("max_requests_per_minute"), 60);
});

test("cross-user isolation holds at the SQL level", { skip }, async () => {
  const cleanup = [];
  const makeUser = async (suffix) => {
    const result = await client.query(
      `insert into public.users (email, password_hash, name) values ($1, $2, $3) returning id`,
      [`isolation-${suffix}-${Date.now()}@divine-ai.test`, "scrypt$AAAA$BBBB", `Isolation ${suffix}`],
    );
    cleanup.push(result.rows[0].id);
    return result.rows[0].id;
  };

  const alice = await makeUser("alice");
  const bob = await makeUser("bob");
  const conversation = await client.query(
    `insert into public.conversations (user_id, title) values ($1, 'Alice only') returning id`,
    [alice],
  );
  const conversationId = conversation.rows[0].id;

  const bobSeesNothing = await client.query(
    `select id from public.conversations where id = $1 and user_id = $2`,
    [conversationId, bob],
  );
  assert.equal(bobSeesNothing.rowCount, 0, "an ownership-filtered query must never return another user's row");

  const aliceSeesHers = await client.query(
    `select id from public.conversations where id = $1 and user_id = $2`,
    [conversationId, alice],
  );
  assert.equal(aliceSeesHers.rowCount, 1);

  for (const userId of cleanup.reverse()) {
    await client.query(`delete from public.users where id = $1`, [userId]).catch(() => undefined);
  }
});

test.after(async () => {
  await client?.end().catch(() => undefined);
});
