import { and, eq } from "drizzle-orm";
import { db } from "@/db";
import { projectFiles } from "@/db/schema";
import { handleError, noContent, ok } from "@/lib/http";
import { audit, getOwnedDocument } from "@/lib/data";
import { deleteStoredFile } from "@/lib/documents/storage";
import { requireUser } from "@/lib/security/session";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Params = { params: Promise<{ id: string }> };

/** GET /api/documents/:id — metadata plus extracted text (ownership enforced). */
export async function GET(request: Request, { params }: Params) {
  try {
    const ctx = await requireUser();
    const { id } = await params;
    const doc = await getOwnedDocument(ctx.userId, id);
    const url = new URL(request.url);
    const offset = Number(url.searchParams.get("offset") ?? 0) || 0;
    const limit = Math.min(50_000, Number(url.searchParams.get("limit") ?? 20_000) || 20_000);
    const text = doc.textContent ?? "";
    return ok({
      document: {
        id: doc.id,
        name: doc.name,
        mimeType: doc.mimeType,
        sizeBytes: doc.sizeBytes,
        kind: doc.kind,
        status: doc.status,
        textLength: doc.textLength,
        projectId: doc.projectId,
        conversationId: doc.conversationId,
        meta: doc.meta,
        warning: doc.extractionError,
        createdAt: doc.createdAt.toISOString(),
      },
      text: text.slice(offset, offset + limit),
      truncated: offset + limit < text.length,
    });
  } catch (error) {
    return handleError(error, "documents.get");
  }
}

/** DELETE /api/documents/:id — removes the row and the stored bytes. */
export async function DELETE(_request: Request, { params }: Params) {
  try {
    const ctx = await requireUser();
    const { id } = await params;
    const doc = await getOwnedDocument(ctx.userId, id);
    await deleteStoredFile(doc.storagePath);
    await db.delete(projectFiles).where(and(eq(projectFiles.id, id), eq(projectFiles.userId, ctx.userId)));
    await audit({ userId: ctx.userId, action: "document.deleted", entity: "document", entityId: id });
    return noContent();
  } catch (error) {
    return handleError(error, "documents.delete");
  }
}
