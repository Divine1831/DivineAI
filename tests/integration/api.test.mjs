/**
 * DIVINE AI — end-to-end API tests.
 *
 * Run against a live server:
 *   node --test tests/integration/api.test.mjs
 *   BASE_URL=https://your-deployment node --test tests/integration/api.test.mjs
 *
 * Every test skips automatically when the server is unreachable so the suite can
 * live in CI without a deployment. Credentials are never logged.
 */
import test from "node:test";
import assert from "node:assert/strict";

const BASE_URL = process.env.BASE_URL ?? "http://127.0.0.1:3000";
const runId = `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}`;

let serverAvailable = false;
try {
  const probe = await fetch(`${BASE_URL}/api/health`, { signal: AbortSignal.timeout(4000) });
  serverAvailable = probe.ok;
} catch {
  serverAvailable = false;
}
const skip = serverAvailable ? false : `server not reachable at ${BASE_URL}`;

/** Minimal cookie jar so multi-step flows keep their session. */
function jar() {
  const store = new Map();
  return {
    header: () => (store.size ? [...store].map(([key, value]) => `${key}=${value}`).join("; ") : undefined),
    absorb(response) {
      for (const cookie of response.headers.getSetCookie?.() ?? []) {
        const [pair] = cookie.split(";");
        const index = pair.indexOf("=");
        const name = pair.slice(0, index).trim();
        const value = pair.slice(index + 1).trim();
        if (!value || /expires=Thu, 01 Jan 1970/i.test(cookie)) store.delete(name);
        else store.set(name, value);
      }
    },
  };
}

async function call(path, { method = "GET", body, jar: cookieJar, headers } = {}) {
  const response = await fetch(`${BASE_URL}${path}`, {
    method,
    headers: {
      ...(body ? { "Content-Type": "application/json" } : {}),
      ...(cookieJar?.header() ? { Cookie: cookieJar.header() } : {}),
      ...(headers ?? {}),
    },
    body: body ? (typeof body === "string" ? body : JSON.stringify(body)) : undefined,
  });
  cookieJar?.absorb(response);
  const type = response.headers.get("content-type") ?? "";
  const payload = type.includes("application/json") ? await response.json() : await response.text();
  return { status: response.status, payload, headers: response.headers, response };
}

const email = (suffix) => `${suffix}-${runId}@divine-ai.test`;
const password = "Str0ng-test-password";

async function register(suffix, cookieJar = jar()) {
  const result = await call("/api/auth", {
    method: "POST",
    jar: cookieJar,
    body: { action: "register", email: email(suffix), password, name: `Test ${suffix}` },
  });
  assert.equal(result.status, 200, `registration failed: ${JSON.stringify(result.payload)}`);
  assert.ok(result.payload.user?.id, "session user must be returned");
  return { address: email(suffix), user: result.payload.user, cookieJar };
}

/** Accounts are reused across runs (login-first) so repeated suites stay inside
 *  the platform's real registration/login rate limits. */
const accountCache = new Map();

/** One shared account for most suites, a second for isolation checks. */
async function primary() {
  return ensureAccount("primary");
}
async function secondary() {
  return ensureAccount("secondary");
}

async function ensureAccount(suffix, cookieJar = jar()) {
  const cached = accountCache.get(suffix);
  if (cached) return { ...cached, cookieJar: jar(), fresh: false };

  const address = email(suffix);
  const attemptJar = jar();
  const attempt = await call("/api/auth", { method: "POST", jar: attemptJar, body: { action: "login", email: address, password } });
  if (attempt.status === 200) {
    const account = { address, user: attempt.payload.user, cookieJar: attemptJar, fresh: false };
    accountCache.set(suffix, account);
    return account;
  }
  const created = await register(suffix, cookieJar);
  accountCache.set(suffix, { address: created.address, user: created.user, cookieJar: created.cookieJar, fresh: true });
  return { ...created, fresh: true };
}

test("health endpoint reports database and provider status honestly", { skip }, async () => {
  const { status, payload } = await call("/api/health");
  assert.equal(status, 200);
  assert.equal(payload.ok, true);
  assert.equal(payload.database.ok, true);
  assert.equal(typeof payload.providers.chat.anyConfigured, "boolean");
  assert.ok(Array.isArray(payload.providers.missing));
});

test("public status endpoint lists only configured models", { skip }, async () => {
  const { payload } = await call("/api/status");
  assert.equal(payload.ok, true);
  assert.equal(payload.product.name, "DIVINE AI");
  assert.ok(Array.isArray(payload.models));
  for (const model of payload.models) assert.equal(model.configured, true);
  if (!payload.providers.chat.anyConfigured) assert.equal(payload.capabilities.chat, false);
});

test("security headers are present on responses", { skip }, async () => {
  const { headers } = await call("/");
  assert.equal(headers.get("x-content-type-options"), "nosniff");
  assert.equal(headers.get("x-frame-options"), "DENY");
  assert.ok(headers.get("content-security-policy")?.includes("frame-ancestors 'none'"));
});

test("signup creates a user, profile, settings and a free subscription", { skip }, async () => {
  const { user, cookieJar } = await ensureAccount("signup");
  assert.equal(user.plan, "free");
  assert.equal(user.settings.defaultMode, "fast");
  assert.equal(user.quota.plan, "free");
  assert.ok(user.quota.dailyLimit > 0);
  assert.equal(user.quota.dailyUsed, 0);

  const session = await call("/api/auth", { jar: cookieJar });
  assert.equal(session.status, 200);
  assert.equal(session.payload.user.email, user.email);
});

test("duplicate email signup is rejected with a clear message", { skip }, async () => {
  const account = await ensureAccount("duplicate");
  const second = await call("/api/auth", { method: "POST", body: { action: "register", email: account.address, password, name: "Two" } });
  assert.equal(second.status, 409);
  assert.equal(second.payload.code, "email_taken");
  assert.match(second.payload.error, /already exists/i);
});

test("weak passwords and malformed emails are rejected", { skip }, async () => {
  const weak = await call("/api/auth", { method: "POST", body: { action: "register", email: email("weak"), password: "abc", name: "Weak" } });
  assert.equal(weak.status, 400);
  const badEmail = await call("/api/auth", { method: "POST", body: { action: "register", email: "nope", password, name: "Bad" } });
  assert.equal(badEmail.status, 400);
});

let credentialAccount = null;

test("login succeeds with correct credentials and fails without them", { skip }, async () => {
  const account = await register(`cred-${runId.slice(-5)}`);
  credentialAccount = account;
  const badJar = jar();
  const bad = await call("/api/auth", { method: "POST", jar: badJar, body: { action: "login", email: account.address, password: "wrong-password-1" } });
  assert.equal(bad.status, 401);
  assert.equal(bad.payload.code, "invalid_credentials");
  assert.ok(!badJar.header(), "failed login must not issue a session");

  const goodJar = jar();
  const good = await call("/api/auth", { method: "POST", jar: goodJar, body: { action: "login", email: account.address, password } });
  assert.equal(good.status, 200);
  assert.ok(goodJar.header()?.includes("divine_session"));
});

test("logout invalidates the session cookie", { skip }, async () => {
  const account = credentialAccount;
  const out = await call("/api/auth", { method: "POST", jar: account.cookieJar, body: { action: "logout" } });
  assert.equal(out.status, 200);
  const after = await call("/api/conversations", { jar: account.cookieJar });
  assert.equal(after.status, 401);
});

test("password recovery is honest when no email provider is configured", { skip }, async () => {
  const account = credentialAccount;
  const result = await call("/api/auth", { method: "POST", body: { action: "forgot-password", email: account.address } });
  assert.equal(result.status, 200);
  assert.ok(typeof result.payload.message === "string");
  if (result.payload.resetToken) {
    const reset = await call("/api/auth", { method: "POST", body: { action: "reset-password", token: result.payload.resetToken, password: "N3w-strong-password" } });
    assert.equal(reset.status, 200);
    const loginJar = jar();
    const login = await call("/api/auth", { method: "POST", jar: loginJar, body: { action: "login", email: account.address, password: "N3w-strong-password" } });
    assert.equal(login.status, 200);
    const oldLogin = await call("/api/auth", { method: "POST", body: { action: "login", email: account.address, password } });
    assert.equal(oldLogin.status, 401, "the old password must stop working");
    // restore so later runs of the suite keep working with the standard password
    const restoreToken = await call("/api/auth", { method: "POST", body: { action: "forgot-password", email: account.address } });
    if (restoreToken.payload.resetToken) {
      await call("/api/auth", { method: "POST", body: { action: "reset-password", token: restoreToken.payload.resetToken, password } });
    }
  }
});

test("an expired or bogus recovery token is rejected", { skip }, async () => {
  const result = await call("/api/auth", { method: "POST", body: { action: "reset-password", token: "not-a-real-token", password: "N3w-strong-password" } });
  assert.equal(result.status, 400);
  assert.equal(result.payload.code, "invalid_token");
});

test("protected routes require authentication", { skip }, async () => {
  for (const path of ["/api/conversations", "/api/memories", "/api/projects", "/api/documents", "/api/images", "/api/usage", "/api/settings", "/api/tools"]) {
    const result = await call(path);
    assert.equal(result.status, 401, `${path} must require a session`);
  }
});

test("conversation lifecycle: create, read, rename, pin, archive, delete", { skip }, async () => {
  const account = await register("convo");
  const created = await call("/api/conversations", { method: "POST", jar: account.cookieJar, body: { mode: "smart", persona: "developer" } });
  assert.equal(created.status, 200);
  const id = created.payload.conversation.id;
  assert.equal(created.payload.conversation.mode, "smart");

  const list = await call("/api/conversations", { jar: account.cookieJar });
  assert.ok(list.payload.conversations.some((item) => item.id === id));

  const patch = await call(`/api/conversations/${id}`, { method: "PATCH", jar: account.cookieJar, body: { title: "Renamed thread", pinned: true } });
  assert.equal(patch.status, 200);

  const search = await call(`/api/conversations?search=${encodeURIComponent("Renamed thread")}`, { jar: account.cookieJar });
  assert.ok(search.payload.conversations.some((item) => item.id === id), "search must find the renamed conversation");

  const single = await call(`/api/conversations/${id}`, { jar: account.cookieJar });
  assert.equal(single.payload.conversation.title, "Renamed thread");
  assert.equal(single.payload.conversation.pinned, true);
  assert.ok(Array.isArray(single.payload.messages));

  const removed = await call(`/api/conversations/${id}`, { method: "DELETE", jar: account.cookieJar });
  assert.equal(removed.status, 204);
  const gone = await call(`/api/conversations/${id}`, { jar: account.cookieJar });
  assert.equal(gone.status, 404);
});

test("cross-user isolation: another account cannot read, edit or delete my data", { skip }, async () => {
  const owner = await primary();
  const intruder = await secondary();

  const created = await call("/api/conversations", { method: "POST", jar: owner.cookieJar, body: { title: "Private owner thread" } });
  const conversationId = created.payload.conversation.id;

  const memory = await call("/api/memories", { method: "POST", jar: owner.cookieJar, body: { title: "Owner formatting preference", content: "Owner likes comparison tables." } });
  const memoryId = memory.payload.memory.id;

  const project = await call("/api/projects", { method: "POST", jar: owner.cookieJar, body: { name: "Owner project" } });
  const projectId = project.payload.project.id;

  assert.equal((await call(`/api/conversations/${conversationId}`, { jar: intruder.cookieJar })).status, 404);
  assert.equal((await call(`/api/conversations/${conversationId}`, { method: "PATCH", jar: intruder.cookieJar, body: { title: "hijacked" } })).status, 404);
  assert.equal((await call(`/api/conversations/${conversationId}`, { method: "DELETE", jar: intruder.cookieJar })).status, 404);
  assert.equal((await call(`/api/memories/${memoryId}`, { method: "PATCH", jar: intruder.cookieJar, body: { content: "hijacked" } })).status, 404);
  assert.equal((await call(`/api/memories/${memoryId}`, { method: "DELETE", jar: intruder.cookieJar })).status, 404);
  assert.equal((await call(`/api/projects/${projectId}`, { jar: intruder.cookieJar })).status, 404);
  assert.equal((await call(`/api/projects/${projectId}`, { method: "DELETE", jar: intruder.cookieJar })).status, 404);

  const intruderList = await call("/api/conversations", { jar: intruder.cookieJar });
  assert.ok(!intruderList.payload.conversations.some((item) => item.id === conversationId));
  const intruderMemories = await call("/api/memories", { jar: intruder.cookieJar });
  assert.ok(!intruderMemories.payload.memories.some((item) => item.id === memoryId));

  // The owner's data is untouched.
  const stillThere = await call(`/api/conversations/${conversationId}`, { jar: owner.cookieJar });
  assert.equal(stillThere.payload.conversation.title, "Private owner thread");
});

test("chat reports accurate configuration errors instead of fake answers", { skip }, async () => {
  const account = await primary();
  const created = await call("/api/conversations", { method: "POST", jar: account.cookieJar, body: {} });
  const conversationId = created.payload.conversation.id;
  const models = await call("/api/models", { jar: account.cookieJar });
  assert.equal(models.status, 200);

  const result = await call("/api/chat", {
    method: "POST",
    jar: account.cookieJar,
    body: { conversationId, message: "Say hello in one short sentence.", mode: "fast" },
    headers: { Accept: "text/event-stream" },
  });

  if (!models.payload.models.length) {
    assert.equal(result.status, 503, "with no provider configured the request must fail loudly");
    assert.match(result.payload.error, /provider|configured/i);
    return;
  }
  assert.equal(result.status, 200);
  assert.match(result.headers.get("content-type") ?? "", /text\/event-stream/);
  const body = typeof result.payload === "string" ? result.payload : "";
  assert.match(body, /event: (meta|delta|done)/, "a configured provider must stream real events");
  assert.ok(!/event: error/.test(body) || /quota|limit|provider|credit|rate/i.test(body), `unexpected stream error: ${body.slice(0, 400)}`);

  const thread = await call(`/api/conversations/${conversationId}`, { jar: account.cookieJar });
  const roles = thread.payload.messages.map((message) => message.role);
  assert.ok(roles.includes("user"), "the user message must be persisted");
});

test("chat rejects malformed and oversized payloads", { skip }, async () => {
  const account = await primary();
  const empty = await call("/api/chat", { method: "POST", jar: account.cookieJar, body: { conversationId: "00000000-0000-4000-8000-000000000000", message: "" } });
  assert.equal(empty.status, 400);
  const foreign = await call("/api/chat", { method: "POST", jar: account.cookieJar, body: { conversationId: "00000000-0000-4000-8000-000000000001", message: "hello" } });
  assert.equal(foreign.status, 404);
});

test("memories: create, update, toggle, reject secrets, delete", { skip }, async () => {
  const account = await primary();
  const created = await call("/api/memories", {
    method: "POST",
    jar: account.cookieJar,
    body: { title: "Answer style", content: "Prefers concise bullet answers.", category: "preference" },
  });
  assert.equal(created.status, 200);
  const id = created.payload.memory.id;

  const secret = await call("/api/memories", { method: "POST", jar: account.cookieJar, body: { title: "api key", content: "My api key is sk-1234567890abcdef" } });
  assert.equal(secret.status, 400);
  assert.equal(secret.payload.code, "sensitive_data");

  const updated = await call(`/api/memories/${id}`, { method: "PATCH", jar: account.cookieJar, body: { content: "Prefers tables.", enabled: false } });
  assert.equal(updated.status, 200);
  assert.equal(updated.payload.memory.enabled, false);

  const list = await call("/api/memories", { jar: account.cookieJar });
  assert.ok(list.payload.memories.some((item) => item.id === id), "the updated memory must still be listed");
  assert.ok(Array.isArray(list.payload.categories) && list.payload.categories.length === 6);

  const removed = await call(`/api/memories/${id}`, { method: "DELETE", jar: account.cookieJar });
  assert.equal(removed.status, 204);
  const afterDelete = await call("/api/memories", { jar: account.cookieJar });
  assert.ok(!afterDelete.payload.memories.some((item) => item.id === id), "the memory must be gone");
});

test("documents: upload, extract text, download, ownership, delete", { skip }, async () => {
  const account = await primary();
  const other = await primary();

  const form = new FormData();
  form.append("file", new File(["Invoice 42\nTotal due: 1,250.00 EUR\nPayment terms: net 30."], "invoice.txt", { type: "text/plain" }));
  const uploadResponse = await fetch(`${BASE_URL}/api/documents`, { method: "POST", body: form, headers: { Cookie: account.cookieJar.header() } });
  account.cookieJar.absorb(uploadResponse);
  const upload = await uploadResponse.json();
  assert.equal(uploadResponse.status, 200, JSON.stringify(upload));
  assert.ok(upload.document.textLength > 20, "text should be extracted from a .txt file");
  const documentId = upload.document.id;

  const read = await call(`/api/documents/${documentId}`, { jar: account.cookieJar });
  assert.match(read.payload.text, /Total due: 1,250.00 EUR/);

  const download = await fetch(`${BASE_URL}/api/documents/${documentId}/file`, { headers: { Cookie: account.cookieJar.header() } });
  assert.equal(download.status, 200);
  assert.match(download.headers.get("content-disposition") ?? "", /attachment/);

  const foreignRead = await call(`/api/documents/${documentId}`, { jar: other.cookieJar });
  assert.equal(foreignRead.status, 404);
  const foreignDownload = await fetch(`${BASE_URL}/api/documents/${documentId}/file`, { headers: { Cookie: other.cookieJar.header() } });
  assert.equal(foreignDownload.status, 404);

  const badForm = new FormData();
  badForm.append("file", new File(["MZ"], "malware.exe", { type: "application/octet-stream" }));
  const badResponse = await fetch(`${BASE_URL}/api/documents`, { method: "POST", body: badForm, headers: { Cookie: account.cookieJar.header() } });
  assert.equal(badResponse.status, 400);
  const badPayload = await badResponse.json();
  assert.match(badPayload.error, /not supported/i);

  const removed = await call(`/api/documents/${documentId}`, { method: "DELETE", jar: account.cookieJar });
  assert.equal(removed.status, 204);
  const afterDelete = await fetch(`${BASE_URL}/api/documents/${documentId}/file`, { headers: { Cookie: account.cookieJar.header() } });
  assert.equal(afterDelete.status, 404);
});

test("projects: create, scope conversations, archive, delete", { skip }, async () => {
  const account = await primary();
  const created = await call("/api/projects", { method: "POST", jar: account.cookieJar, body: { name: "Thesis", instructions: "Use British English." } });
  assert.equal(created.status, 200);
  const projectId = created.payload.project.id;

  const convo = await call("/api/conversations", { method: "POST", jar: account.cookieJar, body: { projectId } });
  assert.equal(convo.payload.conversation.projectId, projectId);

  const detail = await call(`/api/projects/${projectId}`, { jar: account.cookieJar });
  assert.equal(detail.payload.project.instructions, "Use British English.");
  assert.ok(detail.payload.conversations.some((item) => item.id === convo.payload.conversation.id));

  const archived = await call(`/api/projects/${projectId}`, { method: "PATCH", jar: account.cookieJar, body: { archived: true } });
  assert.equal(archived.payload.project.archived, true);

  const removed = await call(`/api/projects/${projectId}`, { method: "DELETE", jar: account.cookieJar });
  assert.equal(removed.status, 204);
  const surviving = await call(`/api/conversations/${convo.payload.conversation.id}`, { jar: account.cookieJar });
  assert.equal(surviving.status, 200, "deleting a project must not delete its conversations");
});

test("tools execute with validation and reject unknown tools", { skip }, async () => {
  const account = await primary();
  const list = await call("/api/tools", { jar: account.cookieJar });
  assert.ok(list.payload.tools.some((tool) => tool.name === "calculator"));

  const calculated = await call("/api/tools", { method: "POST", jar: account.cookieJar, body: { tool: "calculator", input: { expression: "(1250 * 1.075) ^ 2" } } });
  assert.equal(calculated.status, 200);
  assert.equal(calculated.payload.status, "ok");
  assert.ok(Math.abs(calculated.payload.data.result - (1250 * 1.075) ** 2) < 1e-6);

  const invalid = await call("/api/tools", { method: "POST", jar: account.cookieJar, body: { tool: "shell", input: { command: "ls" } } });
  assert.equal(invalid.status, 400);

  const malformed = await call("/api/tools", { method: "POST", jar: account.cookieJar, body: { tool: "calculator", input: { expression: "2 +" } } });
  assert.equal(malformed.status, 200);
  assert.equal(malformed.payload.status, "error", "tool failures must be reported, never hidden");
});

test("usage endpoint reports server-side quota and history", { skip }, async () => {
  const account = await primary();
  const result = await call("/api/usage", { jar: account.cookieJar });
  assert.equal(result.status, 200);
  assert.equal(result.payload.quota.plan, "free");
  assert.equal(result.payload.plan.name, "Free");
  assert.ok(Array.isArray(result.payload.byDay));
  assert.ok(Array.isArray(result.payload.recent));
  assert.ok(result.payload.quota.dailyLimit >= result.payload.quota.dailyUsed);
});

test("subscriptions expose plans without inventing prices and refuse unconfigured checkout", { skip }, async () => {
  const account = await primary();
  const plans = await call("/api/subscriptions", { jar: account.cookieJar });
  assert.equal(plans.status, 200);
  assert.deepEqual(plans.payload.plans.map((plan) => plan.id), ["free", "starter", "pro", "business"]);
  for (const plan of plans.payload.plans) {
    if (plan.id !== "free" && !plan.priceConfigured) assert.equal(plan.amount, null);
    assert.ok(plan.limits.dailyMessages > 0);
  }

  if (!plans.payload.payments.configured) {
    const checkout = await call("/api/subscriptions", { method: "POST", jar: account.cookieJar, body: { action: "checkout", plan: "pro" } });
    assert.equal(checkout.status, 503);
    assert.equal(checkout.payload.code, "payments_not_configured");
  }
});

test("paystack webhook rejects unsigned and forged requests", { skip }, async () => {
  const payload = JSON.stringify({ event: "charge.success", data: { reference: "forged-reference" } });
  const unsigned = await call("/api/webhooks/paystack", { method: "POST", body: payload, headers: { "Content-Type": "application/json" } });
  assert.ok([401, 503].includes(unsigned.status), `expected 401/503, got ${unsigned.status}`);

  const forged = await call("/api/webhooks/paystack", {
    method: "POST",
    body: payload,
    headers: { "Content-Type": "application/json", "x-paystack-signature": "deadbeef".repeat(16) },
  });
  assert.ok([401, 503].includes(forged.status), `forged signature must be rejected, got ${forged.status}`);
});

test("admin API is closed without an administrator session", { skip }, async () => {
  const anonymous = await call("/api/admin");
  assert.equal(anonymous.status, 403);

  const account = await primary();
  const asUser = await call("/api/admin", { jar: account.cookieJar });
  assert.equal(asUser.status, 403, "a normal user must never reach the admin API");

  const badLogin = await call("/api/admin", { method: "POST", body: { action: "login", username: "root", password: "guessing-123" } });
  assert.ok([401, 503].includes(badLogin.status), `expected 401/503, got ${badLogin.status}`);
});

test("settings update preferences and are reflected in the session payload", { skip }, async () => {
  const account = await primary();
  const patched = await call("/api/settings", {
    method: "PATCH",
    jar: account.cookieJar,
    body: { defaultMode: "coding", temperature: 0.2, theme: "light", memoryEnabled: false, autoTitle: false },
  });
  assert.equal(patched.status, 200);
  assert.equal(patched.payload.user.settings.defaultMode, "coding");
  assert.equal(patched.payload.user.settings.temperature, 0.2);
  assert.equal(patched.payload.user.memoryEnabled, false);
  assert.equal(patched.payload.user.theme, "light");

  const invalid = await call("/api/settings", { method: "PATCH", jar: account.cookieJar, body: { temperature: 99 } });
  assert.equal(invalid.status, 400);

  await call("/api/settings", {
    method: "PATCH",
    jar: account.cookieJar,
    body: { defaultMode: "fast", temperature: 0.7, theme: "dark", memoryEnabled: true, autoTitle: true },
  });
});

test("account deletion removes the account and invalidates sessions", { skip }, async () => {
  const account = await register(`deleteme-${runId.slice(-4)}`);
  await call("/api/conversations", { method: "POST", jar: account.cookieJar, body: { title: "Doomed thread" } });
  await call("/api/memories", { method: "POST", jar: account.cookieJar, body: { title: "Doomed memory", content: "Temporary." } });

  const wrongPassword = await call("/api/auth", { method: "POST", jar: account.cookieJar, body: { action: "delete-account", password: "not-my-password" } });
  assert.equal(wrongPassword.status, 401, "deletion must be password-confirmed");

  const deleted = await call("/api/auth", { method: "POST", jar: account.cookieJar, body: { action: "delete-account", password } });
  assert.equal(deleted.status, 200);

  const after = await call("/api/auth", { jar: account.cookieJar });
  assert.equal(after.payload.user, null, "the session must be gone");
  // Registering the same address again proves the row is gone (a live account returns 409).
  const ghostJar = jar();
  const reRegister = await call("/api/auth", { method: "POST", jar: ghostJar, body: { action: "register", email: account.address, password, name: "Ghost" } });
  assert.equal(reRegister.status, 200, `the deleted account must be gone, got ${reRegister.status}: ${JSON.stringify(reRegister.payload)}`);
  const ghostJar = jar();
  await call("/api/auth", { method: "POST", jar: ghostJar, body: { action: "delete-account", password } });
});

test("models endpoint gates advanced models by plan", { skip }, async () => {
  const account = await primary();
  const result = await call("/api/models", { jar: account.cookieJar });
  assert.equal(result.status, 200);
  assert.equal(result.payload.plan, "free");
  assert.equal(result.payload.modes.length, 5);
  for (const model of result.payload.models) {
    assert.equal(typeof model.advanced, "boolean");
    assert.equal(typeof model.allowed, "boolean");
    if (model.advanced) assert.equal(model.allowed, false, "free plan must not be offered advanced models");
  }
});

test("rate limiting protects the authentication endpoint", { skip }, async () => {
  const address = email("ratelimit");
  let limited = false;
  for (let attempt = 0; attempt < 45; attempt += 1) {
    const result = await call("/api/auth", { method: "POST", body: { action: "login", email: address, password: "wrong-password-1" } });
    if (result.status === 429) {
      limited = true;
      assert.equal(result.payload.code, "rate_limited");
      assert.ok(result.payload.retryAfterMs > 0);
      break;
    }
    assert.equal(result.status, 401);
  }
  assert.ok(limited, "repeated failed logins must eventually be rate limited");
});
