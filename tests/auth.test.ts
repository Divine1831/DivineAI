import { afterAll, describe, expect, it } from "vitest";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { authTokens } from "@/db/schema";
import { consumeAuthToken, createAuthToken } from "@/lib/auth/email";
import { dummyHash, hashPassword, passwordProblem, verifyPassword } from "@/lib/auth/password";
import { createSession, destroySessionByToken, getUserFromToken } from "@/lib/auth/session";
import { ADMIN_COOKIE, adminConfigured, checkAdminCredentials, createAdminToken, verifyAdminToken } from "@/lib/security/admin-session";
import { cleanup, makeUser, withEnv } from "./helpers";

describe("passwords", () => {
  it("hashes with a unique salt and verifies correctly", async () => {
    const h1 = await hashPassword("CorrectHorse123");
    const h2 = await hashPassword("CorrectHorse123");
    expect(h1).not.toBe(h2);
    expect(h1.startsWith("s1$")).toBe(true);
    expect(await verifyPassword("CorrectHorse123", h1)).toBe(true);
    expect(await verifyPassword("wrong-password1", h1)).toBe(false);
    expect(await verifyPassword("x", "garbage")).toBe(false);
    expect(await verifyPassword("x", await dummyHash())).toBe(false);
  });
  it("enforces the password policy", () => {
    expect(passwordProblem("short1")).toMatch(/10 characters/);
    expect(passwordProblem("alllettersnodigits")).toMatch(/number/);
    expect(passwordProblem("1234567890123")).toMatch(/letter/);
    expect(passwordProblem("GoodPassw0rdHere")).toBeNull();
  });
});

describe("sessions (signup → login → logout)", () => {
  const ids: string[] = [];
  afterAll(() => cleanup(ids));

  it("creates a session, resolves the user, and logout invalidates it", async () => {
    const u = await makeUser("session");
    ids.push(u.id);
    const { token } = await createSession(u.id, "vitest");
    const me = await getUserFromToken(token);
    expect(me?.id).toBe(u.id);
    expect(me?.plan).toBe("free");
    await destroySessionByToken(token);
    expect(await getUserFromToken(token)).toBeNull();
  });

  it("rejects unknown tokens and suspended accounts", async () => {
    expect(await getUserFromToken("not-a-real-token")).toBeNull();
    expect(await getUserFromToken(undefined)).toBeNull();
    const u = await makeUser("suspended");
    ids.push(u.id);
    const { token } = await createSession(u.id);
    const { profiles } = await import("@/db/schema");
    await db.update(profiles).set({ status: "suspended" }).where(eq(profiles.id, u.id));
    expect(await getUserFromToken(token)).toBeNull();
  });
});

describe("password-recovery / verification tokens", () => {
  const ids: string[] = [];
  afterAll(() => cleanup(ids));

  it("tokens are single-use and type-bound", async () => {
    const u = await makeUser("reset");
    ids.push(u.id);
    const raw = await createAuthToken(u.id, "reset_password", 60_000);
    expect(await consumeAuthToken(raw, "verify_email")).toBeNull();
    expect(await consumeAuthToken(raw, "reset_password")).toBe(u.id);
    expect(await consumeAuthToken(raw, "reset_password")).toBeNull();
  });

  it("expired tokens and superseded tokens are rejected", async () => {
    const u = await makeUser("expired");
    ids.push(u.id);
    const old = await createAuthToken(u.id, "reset_password", 60_000);
    const fresh = await createAuthToken(u.id, "reset_password", 60_000);
    expect(await consumeAuthToken(old, "reset_password")).toBeNull(); // superseded
    await db.update(authTokens).set({ expiresAt: new Date(Date.now() - 1000) }).where(eq(authTokens.userId, u.id));
    expect(await consumeAuthToken(fresh, "reset_password")).toBeNull();
  });
});

describe("admin session", () => {
  it("is disabled unless fully configured", () => {
    const restore = withEnv({ ADMIN_USERNAME: undefined, ADMIN_PASSWORD: undefined, ADMIN_SESSION_SECRET: undefined });
    expect(adminConfigured()).toBe(false);
    expect(checkAdminCredentials("a", "b")).toBe(false);
    expect(verifyAdminToken("1.2.3")).toBe(false);
    restore();
  });

  it("verifies credentials and signed tokens, rejects tampering", () => {
    const restore = withEnv({ ADMIN_USERNAME: "root", ADMIN_PASSWORD: "s3cret-pass", ADMIN_SESSION_SECRET: "x".repeat(32) });
    expect(ADMIN_COOKIE).toBe("divine_admin");
    expect(checkAdminCredentials("root", "s3cret-pass")).toBe(true);
    expect(checkAdminCredentials("root", "nope")).toBe(false);
    expect(checkAdminCredentials("nobody", "s3cret-pass")).toBe(false);
    const { token } = createAdminToken();
    expect(verifyAdminToken(token)).toBe(true);
    const [exp, nonce, sig] = token.split(".");
    expect(verifyAdminToken(`${Number(exp) + 99999}.${nonce}.${sig}`)).toBe(false);
    expect(verifyAdminToken(`${exp}.${nonce}.${sig.slice(0, -2)}aa`)).toBe(false);
    expect(verifyAdminToken(`${Date.now() - 1000}.${nonce}.${sig}`)).toBe(false);
    restore();
    // Token signed under one secret is invalid under another.
    const r2 = withEnv({ ADMIN_USERNAME: "root", ADMIN_PASSWORD: "p", ADMIN_SESSION_SECRET: "y".repeat(32) });
    expect(verifyAdminToken(token)).toBe(false);
    r2();
  });
});
