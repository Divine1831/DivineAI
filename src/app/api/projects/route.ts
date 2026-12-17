import { handleError, ok } from "@/lib/http";
import { listConversations, listProjects } from "@/lib/data";
import { db } from "@/db";
import { projects } from "@/db/schema";
import { getPlan } from "@/lib/plans";
import { enforceRateLimit } from "@/lib/security/rate-limit";
import { requireUser } from "@/lib/security/session";
import { parse, projectSchema } from "@/lib/security/validation";
import { audit } from "@/lib/data";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** GET /api/projects — the caller's projects with conversation counts. */
export async function GET(request: Request) {
  try {
    const ctx = await requireUser();
    const url = new URL(request.url);
    const includeArchived = url.searchParams.get("archived") === "true";
    const items = await listProjects(ctx.userId, includeArchived);
    return ok({ projects: items, maxProjects: getPlan(ctx.user.plan).maxProjects });
  } catch (error) {
    return handleError(error, "projects.list");
  }
}

/** POST /api/projects */
export async function POST(request: Request) {
  try {
    const ctx = await requireUser();
    enforceRateLimit(`projects:${ctx.userId}`, 20, 60_000);
    const input = parse(projectSchema, await request.json().catch(() => ({})));
    const plan = getPlan(ctx.user.plan);
    const existing = await listProjects(ctx.userId, true);
    if (existing.length >= plan.maxProjects) {
      throw Object.assign(new Error(`The ${plan.name} plan allows up to ${plan.maxProjects} projects.`), { status: 403, code: "plan_limit" });
    }
    const rows = await db
      .insert(projects)
      .values({
        userId: ctx.userId,
        name: input.name,
        description: input.description ?? null,
        instructions: input.instructions ?? null,
        color: input.color ?? "#6366F1",
      })
      .returning();
    await audit({ userId: ctx.userId, action: "project.created", entity: "project", entityId: rows[0].id });
    return ok({
      project: { ...rows[0], createdAt: rows[0].createdAt.toISOString(), updatedAt: rows[0].updatedAt.toISOString(), conversationCount: 0 },
    });
  } catch (error) {
    return handleError(error, "projects.create");
  }
}
