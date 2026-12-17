import { and, eq } from "drizzle-orm";
import { db } from "@/db";
import { conversations, projectFiles, projects } from "@/db/schema";
import { handleError, noContent, ok } from "@/lib/http";
import { audit, getOwnedProject, listConversations, listDocuments } from "@/lib/data";
import { requireUser } from "@/lib/security/session";
import { parse, projectPatchSchema } from "@/lib/security/validation";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Params = { params: Promise<{ id: string }> };

/** GET /api/projects/:id — project detail with its conversations and files. */
export async function GET(_request: Request, { params }: Params) {
  try {
    const ctx = await requireUser();
    const { id } = await params;
    const project = await getOwnedProject(ctx.userId, id);
    const items = await listConversations(ctx.userId, { projectId: id, includeArchived: true });
    const documents = await listDocuments(ctx.userId, { projectId: id });
    return ok({
      project: { ...project, createdAt: project.createdAt.toISOString(), updatedAt: project.updatedAt.toISOString() },
      conversations: items,
      documents,
    });
  } catch (error) {
    return handleError(error, "projects.get");
  }
}

/** PATCH /api/projects/:id — edit, archive or unarchive. */
export async function PATCH(request: Request, { params }: Params) {
  try {
    const ctx = await requireUser();
    const { id } = await params;
    await getOwnedProject(ctx.userId, id);
    const patch = parse(projectPatchSchema, await request.json().catch(() => ({})));
    const rows = await db
      .update(projects)
      .set({ ...patch, updatedAt: new Date() })
      .where(and(eq(projects.id, id), eq(projects.userId, ctx.userId)))
      .returning();
    await audit({ userId: ctx.userId, action: "project.updated", entity: "project", entityId: id });
    return ok({ project: rows[0] });
  } catch (error) {
    return handleError(error, "projects.patch");
  }
}

/** DELETE /api/projects/:id — deletes the project, its files and detaches chats. */
export async function DELETE(_request: Request, { params }: Params) {
  try {
    const ctx = await requireUser();
    const { id } = await params;
    await getOwnedProject(ctx.userId, id);
    await db.delete(projectFiles).where(and(eq(projectFiles.projectId, id), eq(projectFiles.userId, ctx.userId)));
    await db.update(conversations).set({ projectId: null }).where(and(eq(conversations.projectId, id), eq(conversations.userId, ctx.userId)));
    await db.delete(projects).where(and(eq(projects.id, id), eq(projects.userId, ctx.userId)));
    await audit({ userId: ctx.userId, action: "project.deleted", entity: "project", entityId: id });
    return noContent();
  } catch (error) {
    return handleError(error, "projects.delete");
  }
}
