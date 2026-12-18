import { eq, or } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { profiles, userSettings, users } from "@/db/schema";
import { handleError, ok } from "@/lib/http";
import { toSessionPayload } from "@/lib/auth/payload";
import { ensureProfile, audit, deleteUserData, getUserByEmail, getUserById } from "@/lib/data";
import { adminConfig, securityConfig } from "@/lib/env";
import { hashPassword, randomToken, sha256, verifyPassword } from "@/lib/security/password";
import { enforceRateLimit } from "@/lib/security/rate-limit";
import { clientIp } from "@/lib/security/ip";
import { AuthError, createSession, destroyAllUserSessions, destroySession, getSessionUser, requireUser } from "@/lib/security/session";
import {
  loginSchema,
  parse,
  registerSchema,
  resetPasswordSchema,
  settingsSchema,
  verifyEmailSchema,
} from "@/lib/security/validation";
import { getFlag } from "@/lib/usage/quota";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Body = Record<string, unknown> & { action?: string };

/** GET /api/auth — current session (user, settings, live quota). */
export async function GET() {
  try {
    const ctx = await getSessionUser();
    if (!ctx) return ok({ user: null });
    return ok({ user: await toSessionPayload(ctx) });
  } catch (error) {
    return handleError(error, "auth.session");
  }
}

/**
 * POST /api/auth — single entrypoint for credential lifecycle actions:
 * register | login | logout | forgot-password | reset-password | verify-email
 * | resend-verification | change-password | update-profile | delete-account
 */
export async function POST(request: Request) {
  const ip = clientIp(request);
  try {
    const body = (await request.json().catch(() => ({}))) as Body;
    const action = String(body.action ?? "");
    // Public-platform thresholds: generous for humans, still tight for scripted abuse.
    const limits: Record<string, { max: number; windowMs: number }> = {
      register: { max: 40, windowMs: 15 * 60_000 },
      login: { max: 25, windowMs: 15 * 60_000 },
      "forgot-password": { max: 10, windowMs: 15 * 60_000 },
      "reset-password": { max: 10, windowMs: 15 * 60_000 },
      "delete-account": { max: 5, windowMs: 15 * 60_000 },
    };
    const limit = limits[action] ?? { max: 40, windowMs: 10 * 60_000 };
    enforceRateLimit(`auth:${action}:${ip}`, limit.max, limit.windowMs);

    switch (action) {
      case "register":
        return await register(body, ip);
      case "login":
        return await login(body, ip);
      case "logout":
        return await logout(ip);
      case "forgot-password":
        return await forgotPassword(body, ip);
      case "reset-password":
        return await resetPassword(body, ip);
      case "verify-email":
        return await verifyEmail(body);
      case "resend-verification":
        return await resendVerification(ip);
      case "change-password":
        return await changePassword(body, ip);
      case "update-profile":
        return await updateProfile(body);
      case "delete-account":
        return await deleteAccount(body, ip);
      default:
        throw new AuthError(`Unknown auth action "${action || "missing"}".`, 400, "invalid_action");
    }
  } catch (error) {
    return handleError(error, "auth");
  }
}

async function register(body: Body, ip: string) {
  const allowSignups = await getFlag("allow_signups", true);
  if (allowSignups === false) {
    throw new AuthError("New registrations are currently disabled by the administrator.", 403, "signups_disabled");
  }
  const input = parse(registerSchema, body);
  const existing = await getUserByEmail(input.email);
  if (existing) {
    throw new AuthError("An account with that email already exists. Try signing in instead.", 409, "email_taken");
  }
  const isPromotedAdmin = adminConfig.adminEmails.includes(input.email);
  const verificationToken = securityConfig.requireEmailVerification || securityConfig.smtpEnabled ? randomToken(24) : null;
  const [user] = await db
    .insert(users)
    .values({
      email: input.email,
      passwordHash: hashPassword(input.password),
      name: input.name,
      role: isPromotedAdmin ? "admin" : "user",
      emailVerified: verificationToken ? false : true,
      verificationToken: verificationToken ? sha256(verificationToken) : null,
      verificationExpires: verificationToken ? new Date(Date.now() + 24 * 3_600_000) : null,
      lastLoginAt: new Date(),
    })
    .returning();

  await ensureProfile(user.id, { displayName: input.name });
  await audit({ userId: user.id, action: "auth.register", entity: "user", entityId: user.id, ip, meta: { email: user.email } });

  if (verificationToken) {
    await deliverEmail({
      to: user.email,
      subject: "Confirm your DIVINE AI email",
      body: `Welcome to DIVINE AI.\n\nConfirm your email to finish setting up your account:\n${verificationUrl("verify-email", verificationToken)}\n\nThis link expires in 24 hours.`,
    });
  }

  await createSession(user.id);
  const ctx = await requireContext();
  return ok({ user: await toSessionPayload(ctx), verificationRequired: Boolean(verificationToken) });
}

async function login(body: Body, ip: string) {
  const input = parse(loginSchema, body);
  const user = await getUserByEmail(input.email);
  // Constant-ish work even when the account does not exist.
  const hash = user?.passwordHash ?? "scrypt$ZGl2aW5lYWk=$ZGl2aW5lYWktZGVmYXVsdC1oYXNoLXZhbHVl";
  const valid = verifyPassword(input.password, hash);
  if (!user || !valid) {
    await audit({ action: "auth.login_failed", ip, meta: { email: input.email } });
    throw new AuthError("Incorrect email or password.", 401, "invalid_credentials");
  }
  if (user.status !== "active") {
    throw new AuthError("This account is suspended. Contact the administrator.", 403, "account_suspended");
  }
  if (securityConfig.requireEmailVerification && !user.emailVerified) {
    throw new AuthError("Please verify your email address before signing in.", 403, "email_unverified");
  }
  await db.update(users).set({ lastLoginAt: new Date() }).where(eq(users.id, user.id));
  await createSession(user.id);
  await audit({ userId: user.id, action: "auth.login", entity: "user", entityId: user.id, ip });
  const ctx = await requireContext();
  return ok({ user: await toSessionPayload(ctx) });
}

async function logout(ip: string) {
  const ctx = await getSessionUser();
  await destroySession();
  if (ctx) await audit({ userId: ctx.userId, action: "auth.logout", ip });
  return ok({ loggedOut: true });
}

async function forgotPassword(body: Body, ip: string) {
  const input = parse(verifyEmailSchema.partial().extend({ email: loginSchema.shape.email }), body);
  const user = await getUserByEmail(input.email);
  const generic = { ok: true, message: "If an account exists for that email, a recovery link has been prepared." };
  if (!user) return ok(generic);
  const token = randomToken(24);
  await db
    .update(users)
    .set({ resetToken: sha256(token), resetExpires: new Date(Date.now() + 3_600_000) })
    .where(eq(users.id, user.id));
  await audit({ userId: user.id, action: "auth.password_reset_requested", ip });

  const delivered = await deliverEmail({
    to: user.email,
    subject: "Reset your DIVINE AI password",
    body: `We received a request to reset your password.\n\n${verificationUrl("reset-password", token)}\n\nThis link expires in 1 hour. If you did not request it, you can ignore this email.`,
  });

  if (!delivered) {
    // No email provider configured — be honest instead of pretending.
    const devFallback = process.env.NODE_ENV !== "production" ? { resetToken: token } : {};
    return ok({
      ...generic,
      message:
        "Password recovery email could not be sent: no SMTP provider is configured on this server (SMTP_HOST / SMTP_USER). Set them in the environment to enable recovery emails.",
      ...devFallback,
    });
  }
  return ok(generic);
}

async function resetPassword(body: Body, ip: string) {
  const input = parse(resetPasswordSchema, body);
  const tokenHash = sha256(input.token);
  const rows = await db
    .select()
    .from(users)
    .where(or(eq(users.resetToken, tokenHash)))
    .limit(1);
  const user = rows[0];
  if (!user || !user.resetExpires || user.resetExpires.getTime() < Date.now()) {
    throw new AuthError("That recovery link is invalid or has expired. Request a new one.", 400, "invalid_token");
  }
  await db
    .update(users)
    .set({ passwordHash: hashPassword(input.password), resetToken: null, resetExpires: null, emailVerified: true })
    .where(eq(users.id, user.id));
  await destroyAllUserSessions(user.id);
  await audit({ userId: user.id, action: "auth.password_reset", ip });
  return ok({ message: "Password updated. You can sign in with your new password." });
}

async function verifyEmail(body: Body) {
  const input = parse(verifyEmailSchema, body);
  const tokenHash = sha256(input.token);
  const rows = await db.select().from(users).where(eq(users.verificationToken, tokenHash)).limit(1);
  const user = rows[0];
  if (!user || (user.verificationExpires && user.verificationExpires.getTime() < Date.now())) {
    throw new AuthError("That verification link is invalid or has expired.", 400, "invalid_token");
  }
  await db
    .update(users)
    .set({ emailVerified: true, verificationToken: null, verificationExpires: null })
    .where(eq(users.id, user.id));
  await audit({ userId: user.id, action: "auth.email_verified" });
  return ok({ message: "Email verified. Your account is fully active." });
}

async function resendVerification(ip: string) {
  const ctx = await requireContext();
  const user = await getUserById(ctx.userId);
  if (!user) throw new AuthError("Account not found.", 404, "not_found");
  if (user.emailVerified) return ok({ message: "This email address is already verified." });
  const token = randomToken(24);
  await db
    .update(users)
    .set({ verificationToken: sha256(token), verificationExpires: new Date(Date.now() + 24 * 3_600_000) })
    .where(eq(users.id, user.id));
  const delivered = await deliverEmail({
    to: user.email,
    subject: "Confirm your DIVINE AI email",
    body: `Confirm your email address:\n${verificationUrl("verify-email", token)}\n\nThis link expires in 24 hours.`,
  });
  await audit({ userId: user.id, action: "auth.verification_resent", ip });
  if (!delivered) {
    const devFallback = process.env.NODE_ENV !== "production" ? { verificationToken: token } : {};
    return ok({
      message: "Verification email could not be sent: no SMTP provider is configured on this server.",
      ...devFallback,
    });
  }
  return ok({ message: "Verification email sent." });
}

async function changePassword(body: Body, ip: string) {
  const ctx = await requireContext();
  const input = parse(
    z.object({
      currentPassword: loginSchema.shape.password,
      newPassword: resetPasswordSchema.shape.password,
    }),
    body,
  );
  const user = await getUserById(ctx.userId);
  if (!user || !verifyPassword(input.currentPassword, user.passwordHash)) {
    throw new AuthError("Your current password is incorrect.", 401, "invalid_credentials");
  }
  await db.update(users).set({ passwordHash: hashPassword(input.newPassword) }).where(eq(users.id, user.id));
  await audit({ userId: user.id, action: "auth.password_changed", ip });
  return ok({ message: "Password updated." });
}

async function updateProfile(body: Body) {
  const ctx = await requireContext();
  const input = parse(settingsSchema, body);
  const { displayName, name, bio, occupation, theme, memoryEnabled, temperature, speechRate, ...settings } = input;

  if (name !== undefined || displayName !== undefined || bio !== undefined || occupation !== undefined || theme !== undefined || memoryEnabled !== undefined) {
    await db
      .update(profiles)
      .set({
        ...(displayName !== undefined ? { displayName } : {}),
        ...(bio !== undefined ? { bio: bio ?? null } : {}),
        ...(occupation !== undefined ? { occupation: occupation ?? null } : {}),
        ...(theme !== undefined ? { theme } : {}),
        ...(memoryEnabled !== undefined ? { memoryEnabled } : {}),
        updatedAt: new Date(),
      })
      .where(eq(profiles.userId, ctx.userId));
  }
  if (name !== undefined) {
    await db.update(users).set({ name }).where(eq(users.id, ctx.userId));
  }
  const settingsPatch: Record<string, string | number | boolean | null> = {
    ...settings,
    ...(temperature !== undefined ? { temperature: temperature.toFixed(2) } : {}),
    ...(speechRate !== undefined ? { speechRate: speechRate.toFixed(2) } : {}),
  };
  if (Object.keys(settingsPatch).length > 0) {
    await db
      .update(userSettings)
      .set({ ...settingsPatch, updatedAt: new Date() } as Partial<typeof userSettings.$inferInsert>)
      .where(eq(userSettings.userId, ctx.userId));
  }
  await audit({ userId: ctx.userId, action: "profile.updated" });
  const fresh = await requireContext();
  return ok({ user: await toSessionPayload(fresh) });
}

async function deleteAccount(body: Body, ip: string) {
  const ctx = await requireContext();
  const password = String(body.password ?? "");
  const user = await getUserById(ctx.userId);
  if (!user) throw new AuthError("Account not found.", 404, "not_found");
  if (!verifyPassword(password, user.passwordHash)) {
    throw new AuthError("Password confirmation failed. Account was not deleted.", 401, "invalid_credentials");
  }
  const userId = ctx.userId;
  await destroyAllUserSessions(userId);
  await deleteUserData(userId);
  await audit({ action: "account.deleted", entity: "user", entityId: userId, ip });
  return ok({ message: "Your account and all associated data have been permanently deleted." });
}

async function requireContext() {
  const ctx = await getSessionUser();
  if (!ctx) throw new AuthError("Session could not be established. Please try again.", 401);
  return ctx;
}

function verificationUrl(kind: "verify-email" | "reset-password", token: string) {
  const base = process.env.NEXT_PUBLIC_APP_URL ?? process.env.APP_URL ?? "http://localhost:3000";
  return kind === "verify-email" ? `${base}/verify-email?token=${token}` : `${base}/reset-password?token=${token}`;
}

/**
 * Email delivery. Uses SMTP when configured; otherwise returns false so callers
 * can report the missing dependency accurately instead of pretending to send.
 */
async function deliverEmail(_message: { to: string; subject: string; body: string }): Promise<boolean> {
  if (!securityConfig.smtpEnabled) return false;
  try {
    const endpoint = process.env.SMTP_WEBHOOK_URL;
    if (!endpoint) {
      console.warn("[email] SMTP_HOST is set but no transport is wired; email not sent.");
      return false;
    }
    const response = await fetch(endpoint, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${process.env.SMTP_PASSWORD ?? ""}` },
      body: JSON.stringify(_message),
    });
    return response.ok;
  } catch (error) {
    console.error("[email] delivery failed", error instanceof Error ? error.message : error);
    return false;
  }
}
