import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { db } from "@/db";
import { appSettings, usageEvents } from "@/db/schema";
import { eq } from "drizzle-orm";
import { AppError } from "@/lib/errors";
import { setSetting } from "@/lib/settings/app-settings";
import { checkAllowance, getPlanLimits, getUsageSnapshot } from "@/lib/usage/limits";
import { DEFAULT_PLANS, resolvePlan } from "@/lib/usage/plans";
import { estimateCostUsd, recordUsage } from "@/lib/usage/tracker";
import { assertAvailable } from "@/lib/settings/app-settings";
import { cleanup, makeUser, withEnv } from "./helpers";

describe("plans", () => {
  it("only active, unexpired subscriptions grant a paid plan", () => {
    expect(resolvePlan("pro", "active", null)).toBe("pro");
    expect(resolvePlan("pro", "canceled", null)).toBe("free");
    expect(resolvePlan("pro", "past_due", null)).toBe("free");
    expect(resolvePlan("pro", "active", new Date(Date.now() - 1000))).toBe("free");
    expect(resolvePlan("pro", "active", new Date(Date.now() + 86400_000))).toBe("pro");
    expect(resolvePlan(null, null, null)).toBe("free");
    expect(resolvePlan("hacker", "active", null)).toBe("free");
  });
});

describe("server-side usage enforcement", () => {
  let user: Awaited<ReturnType<typeof makeUser>>;
  beforeAll(async () => {
    user = await makeUser("quota");
  });
  afterAll(async () => {
    await db.delete(appSettings).where(eq(appSettings.key, "plan_limits"));
    await db.delete(appSettings).where(eq(appSettings.key, "emergency_shutdown"));
    await cleanup([user.id]);
  });

  it("allows a fresh user", async () => {
    await expect(checkAllowance({ id: user.id, plan: "free" }, { kind: "chat" })).resolves.toBeDefined();
  });

  it("blocks once the daily request limit is reached", async () => {
    const limit = DEFAULT_PLANS.free.limits.dailyRequests;
    await db.insert(usageEvents).values(Array.from({ length: limit }, () => ({ userId: user.id, kind: "chat", tokensIn: 1, tokensOut: 1 })));
    await expect(checkAllowance({ id: user.id, plan: "free" }, { kind: "chat" })).rejects.toMatchObject({ code: "quota_exceeded", status: 402 });
    // A higher plan has headroom for the same usage.
    await expect(checkAllowance({ id: user.id, plan: "pro" }, { kind: "chat" })).resolves.toBeDefined();
  });

  it("provider failures never consume allowance", async () => {
    const before = (await getUsageSnapshot(user.id)).dayRequests;
    await recordUsage({ userId: user.id, kind: "chat", status: "error", errorCode: "provider_quota" });
    expect((await getUsageSnapshot(user.id)).dayRequests).toBe(before);
  });

  it("enforces research, image and advanced-model sub-limits", async () => {
    const u2 = await makeUser("quota2");
    try {
      await db.insert(usageEvents).values(Array.from({ length: DEFAULT_PLANS.free.limits.dailyResearch }, () => ({ userId: u2.id, kind: "research" })));
      await expect(checkAllowance({ id: u2.id, plan: "free" }, { kind: "research" })).rejects.toBeInstanceOf(AppError);
      await db.insert(usageEvents).values(Array.from({ length: DEFAULT_PLANS.free.limits.dailyImages }, () => ({ userId: u2.id, kind: "image" })));
      await expect(checkAllowance({ id: u2.id, plan: "free" }, { kind: "image" })).rejects.toMatchObject({ code: "quota_exceeded" });
      // Free plan has no advanced-model allowance.
      const u3 = await makeUser("quota3");
      try {
        await expect(checkAllowance({ id: u3.id, plan: "free" }, { kind: "chat", advanced: true })).rejects.toMatchObject({ code: "quota_exceeded" });
      } finally {
        await cleanup([u3.id]);
      }
    } finally {
      await cleanup([u2.id]);
    }
  });

  it("admin overrides to plan limits take effect immediately", async () => {
    await setSetting("plan_limits", { free: { dailyRequests: 1 } });
    expect((await getPlanLimits("free")).dailyRequests).toBe(1);
    expect((await getPlanLimits("free")).monthlyRequests).toBe(DEFAULT_PLANS.free.limits.monthlyRequests);
  });

  it("emergency shutdown blocks AI features", async () => {
    await setSetting("emergency_shutdown", true);
    await expect(assertAvailable("chat")).rejects.toMatchObject({ code: "feature_disabled" });
    await setSetting("emergency_shutdown", false);
    await expect(assertAvailable("chat")).resolves.toBeUndefined();
  });

  it("estimates cost only when pricing is configured", () => {
    const restore = withEnv({ MODEL_PRICING_JSON: '{"m1":{"in":1,"out":2}}' });
    expect(estimateCostUsd("m1", 1_000_000, 500_000)).toBeCloseTo(2);
    expect(estimateCostUsd("unknown", 10, 10)).toBeNull();
    restore();
  });
});
