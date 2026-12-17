import { createHmac, timingSafeEqual } from "node:crypto";
import { cookies, headers } from "next/headers";
import { and, eq, gt } from "drizzle-orm";
import { db } from "@/db";
import { profiles, sessions, userSettings, users } from "@/db/schema";
import { securityConfig } from "@/lib/env";
import { sha256 } from "./password";
import type { PlanId, SessionUser } from "@/lib/types";

export const SESSION_COOKIE = "divine_session";
export const ADMIN_COOKIE = "divine_admin";

const COOKIE_BASE = {
  httpOnly: true,
  sameSite: "lax",
  path: "/",
  secure: process.env.NODE_ENV === "production",
} as const;

export interface AuthContext {
  user: SessionUser;
  userId: string;
  ip: string;
  userAgent: string;
}

export async function clientMeta() {
  const h = await headers();
  const forwarded = h.get("x-forwarded-for");
  const parts = forwarded ? forwarded.split(",").map((part) => part.trim()).filter(Boolean) : [];
  // Right-most entry is appended by the nearest trusted proxy and cannot be forged.
  return {
    ip: (parts.length ? parts[parts.length - 1] : (h.get("x-real-ip") ?? "unknown")).trim().slice(0, 64),
    userAgent: (h.get("user-agent") ?? "unknown").slice(0, 500),
  };
}

export async function createSession(userId: string) {
  const token = sha256(`${userId}:${Date.now()}:${Math.random()}`).slice(0, 16) + crypto.randomUUID().replace(/-/g, "");
  const raw = `${token}.${sha256(token + securityConfig.sessionSecret).slice(0, 16)}`;
  const expiresAt = new Date(Date.now() + securityConfig.sessionDays * 86_400_000);
  const meta = await clientMeta();
  await db.insert(sessions).values({
    userId,
    tokenHash: sha256(raw),
    expiresAt,
    userAgent: meta.userAgent,
    ipAddress: meta.ip,
  });
  const jar = await cookies();
  jar.set(SESSION_COOKIE, raw, { ...COOKIE_BASE, expires: expiresAt });
  return raw;
}

export async function destroySession() {
  const jar = await cookies();
  const raw = jar.get(SESSION_COOKIE)?.value;
  if (raw) {
    await db.delete(sessions).where(eq(sessions.tokenHash, sha256(raw))).catch(() => undefined);
  }
  jar.delete(SESSION_COOKIE);
}

export async function destroyAllUserSessions(userId: string) {
  await db.delete(sessions).where(eq(sessions.userId, userId)).catch(() => undefined);
  const jar = await cookies();
  jar.delete(SESSION_COOKIE);
}

function mapPlan(value: string | null | undefined): PlanId {
  return value === "starter" || value === "pro" || value === "business" ? value : "free";
}

/** Resolves the authenticated user (session cookie -> DB session -> user/profile/settings). */
export async function getSessionUser(): Promise<AuthContext | null> {
  const jar = await cookies();
  const raw = jar.get(SESSION_COOKIE)?.value;
  if (!raw) return null;
  const tokenHash = sha256(raw);
  const rows = await db
    .select({
      session: sessions,
      user: users,
      profile: profiles,
      settings: userSettings,
    })
    .from(sessions)
    .innerJoin(users, eq(users.id, sessions.userId))
    .leftJoin(profiles, eq(profiles.userId, users.id))
    .leftJoin(userSettings, eq(userSettings.userId, users.id))
    .where(and(eq(sessions.tokenHash, tokenHash), gt(sessions.expiresAt, new Date())))
    .limit(1);

  const row = rows[0];
  if (!row || row.user.status !== "active") return null;
  const meta = await clientMeta();
  const user: SessionUser = {
    id: row.user.id,
    email: row.user.email,
    name: row.user.name,
    role: row.user.role,
    emailVerified: row.user.emailVerified,
    plan: mapPlan(row.profile?.plan),
    displayName: row.profile?.displayName ?? row.user.name,
    memoryEnabled: row.profile?.memoryEnabled ?? true,
    theme: row.profile?.theme === "light" ? "light" : "dark",
    settings: {
      defaultMode: (row.settings?.defaultMode ?? "fast") as SessionUser["settings"]["defaultMode"],
      defaultPersona: (row.settings?.defaultPersona ?? "assistant") as SessionUser["settings"]["defaultPersona"],
      preferredModelId: row.settings?.preferredModelId ?? null,
      temperature: Number(row.settings?.temperature ?? 0.7),
      streamResponses: row.settings?.streamResponses ?? true,
      voiceEnabled: row.settings?.voiceEnabled ?? false,
      voiceName: row.settings?.voiceName ?? null,
      speechRate: Number(row.settings?.speechRate ?? 1),
      autoTitle: row.settings?.autoTitle ?? true,
    },
    quota: {
      plan: mapPlan(row.profile?.plan),
      dailyUsed: 0,
      dailyLimit: 0,
      monthlyUsed: 0,
      monthlyLimit: 0,
      researchUsedToday: 0,
      researchLimitPerDay: 0,
      imagesUsedToday: 0,
      imageLimitPerDay: 0,
      tokensThisMonth: 0,
      estimatedCostThisMonth: 0,
      blocked: false,
    },
  };
  return { user, userId: row.user.id, ip: meta.ip, userAgent: meta.userAgent };
}

/** Throws a 401-shaped error when unauthenticated; used by every protected route. */
export async function requireUser(): Promise<AuthContext> {
  const ctx = await getSessionUser();
  if (!ctx) {
    throw new AuthError("You need to sign in to continue.", 401);
  }
  return ctx;
}

export class AuthError extends Error {
  status: number;
  code: string;
  constructor(message: string, status = 401, code = "unauthorized") {
    super(message);
    this.status = status;
    this.code = code;
  }
}

/* ---------------- Admin session (HMAC signed, server-only) ---------------- */

function sign(payload: string): string {
  const secret = securityConfig.sessionSecret;
  return createHmac("sha256", secret).update(payload).digest("base64url");
}

function verifySigned(value: string): string | null {
  const [payload, signature] = value.split(".");
  if (!payload || !signature) return null;
  const expected = sign(payload);
  const a = Buffer.from(signature);
  const b = Buffer.from(expected);
  if (a.length !== b.length || !timingSafeEqual(a, b)) return null;
  try {
    const decoded = JSON.parse(Buffer.from(payload, "base64url").toString("utf8")) as { exp: number };
    if (!decoded.exp || decoded.exp < Date.now()) return null;
    return Buffer.from(payload, "base64url").toString("utf8");
  } catch {
    return null;
  }
}

export async function createAdminSession(label: string) {
  const payload = Buffer.from(
    JSON.stringify({ sub: label, role: "admin", exp: Date.now() + 8 * 3_600_000 }),
    "utf8",
  ).toString("base64url");
  const value = `${payload}.${sign(payload)}`;
  const jar = await cookies();
  jar.set(ADMIN_COOKIE, value, { ...COOKIE_BASE, maxAge: 8 * 3600 });
  return value;
}

export async function destroyAdminSession() {
  const jar = await cookies();
  jar.delete(ADMIN_COOKIE);
}

export async function isAdminSession(): Promise<boolean> {
  const jar = await cookies();
  const value = jar.get(ADMIN_COOKIE)?.value;
  if (value && verifySigned(value)) return true;
  const ctx = await getSessionUser();
  return ctx?.user.role === "admin";
}

export async function requireAdmin(): Promise<void> {
  if (!(await isAdminSession())) {
    throw new AuthError("Administrator access required.", 403, "forbidden");
  }
}
