import { eq, and } from "drizzle-orm";
import { db } from "@/db";
import { conversations, messages } from "@/db/schema";
import { handleError, noContent, ok } from "@/lib/http";
import { getOwnedConversation, listMessages } from "@/lib/data";
import { requireUser } from "@/lib/security/session";
import { parse, patchConversationSchema } from "@/lib/security/validation";
import { audit } from "@/lib/data";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Params = { params: Promise<{ id: string }> };

/** GET /api/conversations/:id — conversation + messages (ownership enforced). */
export async function GET(_request: Request, { params }: Params) {
  try {
    const ctx = await requireUser();
    const { id } = await params;
    const conversation = await getOwnedConversation(ctx.userId, id);
    const items = await listMessages(ctx.userId, id);
    return ok({
      conversation: {
        id: conversation.id,
        title: conversation.title,
        mode: conversation.mode,
        persona: conversation.persona,
        modelId: conversation.modelId,
        projectId: conversation.projectId,
        pinned: conversation.pinned,
        archived: conversation.archived,
        messageCount: conversation.messageCount,
        createdAt: conversation.createdAt.toISOString(),
        updatedAt: conversation.updatedAt.toISOString(),
      },
      messages: items,
    });
  } catch (error) {
    return handleError(error, "conversations.get");
  }
}

/** PATCH /api/conversations/:id — rename, pin, archive, change mode/persona/model/project. */
export async function PATCH(request: Request, { params }: Params) {
  try {
    const ctx = await requireUser();
    const { id } = await params;
    await getOwnedConversation(ctx.userId, id);
    const patch = parse(patchConversationSchema, await request.json().catch(() => ({})));
    const updates: Partial<typeof conversations.$inferInsert> = { updatedAt: new Date() };
    if (patch.title !== undefined) updates.title = patch.title;
    if (patch.pinned !== undefined) updates.pinned = patch.pinned;
    if (patch.archived !== undefined) updates.archived = patch.archived;
    if (patch.mode !== undefined) updates.mode = patch.mode;
    if (patch.persona !== undefined) updates.persona = patch.persona;
    if (patch.modelId !== undefined) updates.modelId = patch.modelId;
    if (patch.projectId !== undefined) updates.projectId = patch.projectId;

    await db.update(conversations).set(updates).where(and(eq(conversations.id, id), eq(conversations.userId, ctx.userId)));
    return ok({ updated: true });
  } catch (error) {
    return handleError(error, "conversations.patch");
  }
}

/** DELETE /api/conversations/:id — removes the conversation and its messages. */
export async function DELETE(_request: Request, { params }: Params) {
  try {
    const ctx = await requireUser();
    const { id } = await params;
    await getOwnedConversation(ctx.userId, id);
    await db.delete(messages).where(and(eq(messages.conversationId, id), eq(messages.userId, ctx.userId)));
    await db.delete(conversations).where(and(eq(conversations.id, id), eq(conversations.userId, ctx.userId)));
    await audit({ userId: ctx.userId, action: "conversation.deleted", entity: "conversation", entityId: id });
    return noContent();
  } catch (error) {
    return handleError(error, "conversations.delete");
  }
}
