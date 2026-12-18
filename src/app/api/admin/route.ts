import { and, desc, eq, gte, sql } from "drizzle-orm";
import { db } from "@/db";
import { auditLogs, conversations, generatedImages, messages, profiles, subscriptions, toolExecutions, usageEvents, users } from "@/db/schema";
import { handleError, ok } from "@/lib/http";
import { adminConfig } from "@/lib/env";
import { audit } from "@/lib/data";
import { configurationReport } from "@/lib/env";
import { getAvailableModels } from "@/lib/ai/registry";
import { getAllFlags, setFlag } from "@/lib/usage/quota";
import { timingSafeEquals } from "@/lib/security/password";
import { createAdminSession, destroyAdminSession, isAdminSession, requireAdmin } from "@/lib/security/session";
import { adminFlagSchema, adminLoginSchema, parse } from "@/lib/security/validation";
import { enforceRateLimit } from "@/lib/security/rate-limit";
import { clientIp } from "@/lib/security/ip";
import { z } from "zod";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** GET /api/admin — dashboard payload. Admin enforcement happens on the server. */
export async function GET(request: Request) {
  try {
    await requireAdmin();
    const url = new URL(request.url);
    const rangeDays = Math.min(90, Number(url.searchParams.get("days") ?? 30) || 30);
    const since = new Date(Date.now() - rangeDays * 86_400_000);

    const [
      totalUsers,
      newUsers,
      activeUsers,
      conversationCount,
      messageCount,
      imageCount,
      usageTotals,
      usageByProvider,
      dailyUsage,
      recentUsers,
      recentErrors,
      recentAudit,
      planBreakdown,
      flags,
    ] = await Promise.all([
      db.select({ c: sql<number>`count(*)::int` }).from(users).then((r) => r[0]?.c ?? 0),
      db.select({ c: sql<number>`count(*)::int` }).from(users).where(gte(users.createdAt, since)).then((r) => r[0]?.c ?? 0),
      db
        .select({ c: sql<number>`count(distinct ${usageEvents.userId})::int` })
        .from(usageEvents)
        .where(gte(usageEvents.createdAt, new Date(Date.now() - 7 * 86_400_000)))
        .then((r) => r[0]?.c ?? 0),
      db.select({ c: sql<number>`count(*)::int` }).from(conversations).then((r) => r[0]?.c ?? 0),
      db.select({ c: sql<number>`count(*)::int` }).from(messages).then((r) => r[0]?.c ?? 0),
      db.select({ c: sql<number>`count(*)::int` }).from(generatedImages).then((r) => r[0]?.c ?? 0),
      db
        .select({
          requests: sql<number>`count(*)::int`,
          tokens: sql<number>`coalesce(sum(${usageEvents.promptTokens} + ${usageEvents.completionTokens}), 0)::bigint`,
          cost: sql<number>`coalesce(sum(${usageEvents.estimatedCostUsd}), 0)::float`,
          errors: sql<number>`count(*) filter (where ${usageEvents.status} <> 'ok')::int`,
        })
        .from(usageEvents)
        .where(gte(usageEvents.createdAt, since))
        .then((r) => r[0]),
      db
        .select({
          provider: usageEvents.provider,
          modelId: usageEvents.modelId,
          requests: sql<number>`count(*)::int`,
          tokens: sql<number>`coalesce(sum(${usageEvents.promptTokens} + ${usageEvents.completionTokens}), 0)::bigint`,
          cost: sql<number>`coalesce(sum(${usageEvents.estimatedCostUsd}), 0)::float`,
          errors: sql<number>`count(*) filter (where ${usageEvents.status} <> 'ok')::int`,
        })
        .from(usageEvents)
        .where(gte(usageEvents.createdAt, since))
        .groupBy(usageEvents.provider, usageEvents.modelId)
        .orderBy(desc(sql`count(*)`)),
      db
        .select({
          day: sql<string>`to_char(${usageEvents.createdAt}, 'YYYY-MM-DD')`,
          requests: sql<number>`count(*)::int`,
          tokens: sql<number>`coalesce(sum(${usageEvents.promptTokens} + ${usageEvents.completionTokens}), 0)::bigint`,
          cost: sql<number>`coalesce(sum(${usageEvents.estimatedCostUsd}), 0)::float`,
        })
        .from(usageEvents)
        .where(gte(usageEvents.createdAt, since))
        .groupBy(sql`to_char(${usageEvents.createdAt}, 'YYYY-MM-DD')`)
        .orderBy(sql`to_char(${usageEvents.createdAt}, 'YYYY-MM-DD')`),
      db
        .select({ user: users, plan: profiles.plan })
        .from(users)
        .leftJoin(profiles, eq(profiles.userId, users.id))
        .orderBy(desc(users.createdAt))
        .limit(25),
      db.select().from(usageEvents).where(eq(usageEvents.status, "error")).orderBy(desc(usageEvents.createdAt)).limit(25),
      db.select().from(auditLogs).orderBy(desc(auditLogs.createdAt)).limit(30),
      db
        .select({ plan: profiles.plan, c: sql<number>`count(*)::int` })
        .from(profiles)
        .groupBy(profiles.plan),
      getAllFlags(),
    ]);

    const userIds = recentUsers.map((row) => row.user.id);
    const usageByUser = userIds.length
      ? await db
          .select({
            userId: usageEvents.userId,
            requests: sql<number>`count(*)::int`,
            tokens: sql<number>`coalesce(sum(${usageEvents.promptTokens} + ${usageEvents.completionTokens}), 0)::bigint`,
            cost: sql<number>`coalesce(sum(${usageEvents.estimatedCostUsd}), 0)::float`,
          })
          .from(usageEvents)
          .where(gte(usageEvents.createdAt, since))
          .groupBy(usageEvents.userId)
      : [];
    const usageMap = new Map(usageByUser.map((row) => [row.userId, row]));

    void request;
    return ok({
      authenticated: true,
      rangeDays,
      totals: {
        users: totalUsers,
        newUsers,
        activeUsers7d: activeUsers,
        conversations: conversationCount,
        messages: messageCount,
        images: imageCount,
        requests: usageTotals?.requests ?? 0,
        tokens: Number(usageTotals?.tokens ?? 0),
        cost: Number(usageTotals?.cost ?? 0),
        errors: usageTotals?.errors ?? 0,
      },
      byProvider: usageByProvider.map((row) => ({
        provider: row.provider ?? "unknown",
        modelId: row.modelId ?? "unknown",
        requests: row.requests,
        tokens: Number(row.tokens),
        cost: Number(row.cost),
        errors: row.errors,
      })),
      daily: dailyUsage.map((row) => ({ day: row.day, requests: row.requests, tokens: Number(row.tokens), cost: Number(row.cost) })),
      plans: planBreakdown.map((row) => ({ plan: row.plan ?? "free", users: row.c })),
      users: recentUsers.map(({ user, plan }) => ({
        id: user.id,
        email: user.email,
        name: user.name,
        role: user.role,
        status: user.status,
        emailVerified: user.emailVerified,
        plan: plan ?? "free",
        lastLoginAt: user.lastLoginAt?.toISOString() ?? null,
        createdAt: user.createdAt.toISOString(),
        requests: usageMap.get(user.id)?.requests ?? 0,
        tokens: Number(usageMap.get(user.id)?.tokens ?? 0),
        cost: Number(usageMap.get(user.id)?.cost ?? 0),
      })),
      errors: recentErrors.map((row) => ({
        id: row.id,
        userId: row.userId,
        kind: row.kind,
        provider: row.provider,
        modelId: row.modelId,
        errorMessage: row.errorMessage,
        createdAt: row.createdAt.toISOString(),
      })),
      audit: recentAudit.map((row) => ({
        id: row.id,
        userId: row.userId,
        action: row.action,
        entity: row.entity,
        entityId: row.entityId,
        ipAddress: row.ipAddress,
        createdAt: row.createdAt.toISOString(),
      })),
      providerHealth: configurationReport(),
      models: getAvailableModels().map((model) => ({ id: model.id, provider: model.provider, label: model.label, configured: model.configured })),
      flags,
    });
  } catch (error) {
    return handleError(error, "admin.get");
  }
}

/**
 * POST /api/admin — admin actions.
 * login | logout | set-flag | set-plan | set-status | delete-user
 */
export async function POST(request: Request) {
  const ip = clientIp(request);
  try {
    const body = (await request.json().catch(() => ({}))) as Record<string, unknown>;
    const action = String(body.action ?? "");

    if (action === "login") {
      enforceRateLimit(`admin-login:${ip}`, 8, 15 * 60_000);
      const input = parse(adminLoginSchema, body);
      const expectedUser = adminConfig.username;
      const expectedPass = adminConfig.password;
      if (!expectedUser || !expectedPass) {
        throw Object.assign(
          new Error("Admin login is not configured. Set ADMIN_USERNAME, ADMIN_PASSWORD and ADMIN_SESSION_SECRET in the server environment."),
          { status: 503, code: "admin_not_configured" },
        );
      }
      if (!timingSafeEquals(input.username, expectedUser) || !timingSafeEquals(input.password, expectedPass)) {
        await audit({ action: "admin.login_failed", ip });
        throw Object.assign(new Error("Invalid administrator credentials."), { status: 401, code: "invalid_credentials" });
      }
      await createAdminSession(input.username);
      await audit({ action: "admin.login", ip });
      return ok({ authenticated: true });
    }

    await requireAdmin();

    if (action === "logout") {
      await destroyAdminSession();
      return ok({ authenticated: await isAdminSession() });
    }

    if (action === "set-flag") {
      const input = parse(adminFlagSchema, body);
      await setFlag(input.key, input.value);
      await audit({ action: `admin.flag.${input.key}`, ip, meta: { value: input.value } });
      return ok({ flags: await getAllFlags() });
    }

    if (action === "set-plan") {
      const input = parse(
        z.object({ userId: z.string().uuid(), plan: z.enum(["free", "starter", "pro", "business"]) }),
        body,
      );
      await db.update(profiles).set({ plan: input.plan, updatedAt: new Date() }).where(eq(profiles.userId, input.userId));
      await db
        .update(subscriptions)
        .set({ plan: input.plan, status: "active", provider: "admin", updatedAt: new Date() })
        .where(eq(subscriptions.userId, input.userId));
      await audit({ action: "admin.plan_changed", entity: "user", entityId: input.userId, ip, meta: { plan: input.plan } });
      return ok({ updated: true });
    }

    if (action === "set-status") {
      const input = parse(z.object({ userId: z.string().uuid(), status: z.enum(["active", "suspended"]) }), body);
      await db.update(users).set({ status: input.status }).where(eq(users.id, input.userId));
      await audit({ action: `admin.status_${input.status}`, entity: "user", entityId: input.userId, ip });
      return ok({ updated: true });
    }

    if (action === "delete-user") {
      const input = parse(z.object({ userId: z.string().uuid() }), body);
      const { deleteUserData } = await import("@/lib/data");
      await deleteUserData(input.userId);
      await audit({ action: "admin.user_deleted", entity: "user", entityId: input.userId, ip });
      return ok({ deleted: true });
    }

    throw Object.assign(new Error(`Unknown admin action "${action}".`), { status: 400, code: "invalid_action" });
  } catch (error) {
    return handleError(error, "admin.post");
  }
}
