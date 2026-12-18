import { and, eq } from "drizzle-orm";
import { db } from "@/db";
import { memories } from "@/db/schema";
import { handleError, noContent, ok } from "@/lib/http";
import { audit } from "@/lib/data";
import { containsSensitiveData } from "@/lib/memory";
import { requireUser } from "@/lib/security/session";
import { memoryPatchSchema, parse } from "@/lib/security/validation";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Params = { params: Promise<{ id: string }> };

async function ownedMemory(userId: string, id: string) {
  const rows = await db.select().from(memories).where(and(eq(memories.id, id), eq(memories.userId, userId))).limit(1);
  if (!rows[0]) throw Object.assign(new Error("Memory not found."), { status: 404, code: "not_found" });
  return rows[0];
}

/** PATCH /api/memories/:id — edit content, category or enabled state. */
export async function PATCH(request: Request, { params }: Params) {
  try {
    const ctx = await requireUser();
    const { id } = await params;
    await ownedMemory(ctx.userId, id);
    const patch = parse(memoryPatchSchema, await request.json().catch(() => ({})));
    if ((patch.content ?? patch.title ?? "") && containsSensitiveData(`${patch.title ?? ""} ${patch.content ?? ""}`)) {
      throw Object.assign(new Error("Memory rejected: secrets must never be stored."), { status: 400, code: "sensitive_data" });
    }
    const rows = await db
      .update(memories)
      .set({ ...patch, updatedAt: new Date() })
      .where(and(eq(memories.id, id), eq(memories.userId, ctx.userId)))
      .returning();
    await audit({ userId: ctx.userId, action: "memory.updated", entity: "memory", entityId: id });
    return ok({ memory: rows[0] });
  } catch (error) {
    return handleError(error, "memories.patch");
  }
}

/** DELETE /api/memories/:id */
export async function DELETE(_request: Request, { params }: Params) {
  try {
    const ctx = await requireUser();
    const { id } = await params;
    await ownedMemory(ctx.userId, id);
    await db.delete(memories).where(and(eq(memories.id, id), eq(memories.userId, ctx.userId)));
    await audit({ userId: ctx.userId, action: "memory.deleted", entity: "memory", entityId: id });
    return noContent();
  } catch (error) {
    return handleError(error, "memories.delete");
  }
}
