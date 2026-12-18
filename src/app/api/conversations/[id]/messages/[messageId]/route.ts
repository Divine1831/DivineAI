import { and, eq } from "drizzle-orm";
import { db } from "@/db";
import { feedback, messages } from "@/db/schema";
import { handleError, noContent, ok } from "@/lib/http";
import { getOwnedConversation } from "@/lib/data";
import { requireUser } from "@/lib/security/session";
import { parse, patchMessageSchema } from "@/lib/security/validation";
import { stripControlTokens } from "@/lib/security/sanitize";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Params = { params: Promise<{ id: string; messageId: string }> };

/** PATCH — edit a user message or record feedback on an assistant message. */
export async function PATCH(request: Request, { params }: Params) {
  try {
    const ctx = await requireUser();
    const { id, messageId } = await params;
    await getOwnedConversation(ctx.userId, id);
    const patch = parse(patchMessageSchema, await request.json().catch(() => ({})));

    const rows = await db
      .select()
      .from(messages)
      .where(and(eq(messages.id, messageId), eq(messages.conversationId, id), eq(messages.userId, ctx.userId)))
      .limit(1);
    const message = rows[0];
    if (!message) throw Object.assign(new Error("Message not found."), { status: 404, code: "not_found" });

    if (patch.content !== undefined) {
      if (message.role !== "user") {
        throw Object.assign(new Error("Only your own messages can be edited."), { status: 403, code: "forbidden" });
      }
      await db
        .update(messages)
        .set({ content: stripControlTokens(patch.content) })
        .where(eq(messages.id, messageId));
      return ok({ updated: true });
    }

    if (patch.feedback !== undefined) {
      await db.update(messages).set({ feedback: patch.feedback }).where(eq(messages.id, messageId));
      if (patch.feedback) {
        await db.insert(feedback).values({
          userId: ctx.userId,
          messageId,
          conversationId: id,
          rating: patch.feedback,
          comment: patch.comment ?? null,
        });
      }
      return ok({ updated: true, feedback: patch.feedback });
    }

    throw Object.assign(new Error("Nothing to update."), { status: 400, code: "validation_error" });
  } catch (error) {
    return handleError(error, "messages.patch");
  }
}

/** DELETE — removes a single message (used when branching after an edit). */
export async function DELETE(_request: Request, { params }: Params) {
  try {
    const ctx = await requireUser();
    const { id, messageId } = await params;
    await getOwnedConversation(ctx.userId, id);
    await db
      .delete(messages)
      .where(and(eq(messages.id, messageId), eq(messages.conversationId, id), eq(messages.userId, ctx.userId)));
    return noContent();
  } catch (error) {
    return handleError(error, "messages.delete");
  }
}
