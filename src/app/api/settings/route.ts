import { eq } from "drizzle-orm";
import { db } from "@/db";
import { profiles, userSettings } from "@/db/schema";
import { handleError, ok } from "@/lib/http";
import { toSessionPayload } from "@/lib/auth/payload";
import { audit, statsForUser } from "@/lib/data";
import { requireUser } from "@/lib/security/session";
import { parse, settingsSchema } from "@/lib/security/validation";
import { MEMORY_CATEGORIES } from "@/lib/memory";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** GET /api/settings — profile, preferences and account statistics. */
export async function GET() {
  try {
    const ctx = await requireUser();
    const stats = await statsForUser(ctx.userId);
    return ok({
      user: await toSessionPayload(ctx),
      stats,
      memoryCategories: MEMORY_CATEGORIES,
    });
  } catch (error) {
    return handleError(error, "settings.get");
  }
}

/** PATCH /api/settings — persists profile, model, memory, voice and theme preferences. */
export async function PATCH(request: Request) {
  try {
    const ctx = await requireUser();
    const input = parse(settingsSchema, await request.json().catch(() => ({})));
    const { displayName, name, bio, occupation, theme, memoryEnabled, temperature, speechRate, ...settings } = input;

    const profilePatch: Record<string, string | boolean | null> = {};
    if (displayName !== undefined) profilePatch.displayName = displayName;
    if (bio !== undefined) profilePatch.bio = bio;
    if (occupation !== undefined) profilePatch.occupation = occupation;
    if (theme !== undefined) profilePatch.theme = theme;
    if (memoryEnabled !== undefined) profilePatch.memoryEnabled = memoryEnabled;
    if (Object.keys(profilePatch).length) {
      await db
        .update(profiles)
        .set({ ...profilePatch, updatedAt: new Date() } as Partial<typeof profiles.$inferInsert>)
        .where(eq(profiles.userId, ctx.userId));
    }
    if (name !== undefined) {
      const { users } = await import("@/db/schema");
      await db.update(users).set({ name }).where(eq(users.id, ctx.userId));
    }

    const settingsPatch: Record<string, string | number | boolean | null> = { ...settings };
    if (temperature !== undefined) settingsPatch.temperature = temperature.toFixed(2);
    if (speechRate !== undefined) settingsPatch.speechRate = speechRate.toFixed(2);
    if (Object.keys(settingsPatch).length) {
      await db
        .update(userSettings)
        .set({ ...settingsPatch, updatedAt: new Date() } as Partial<typeof userSettings.$inferInsert>)
        .where(eq(userSettings.userId, ctx.userId));
    }

    await audit({ userId: ctx.userId, action: "settings.updated", meta: { keys: Object.keys(input) } });
    const fresh = await requireUser();
    return ok({ user: await toSessionPayload(fresh) });
  } catch (error) {
    return handleError(error, "settings.patch");
  }
}
