import { handleError } from "@/lib/http";
import { getOwnedDocument } from "@/lib/data";
import { readStoredFile } from "@/lib/documents/storage";
import { requireUser } from "@/lib/security/session";
import { safeFilename } from "@/lib/utils";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Params = { params: Promise<{ id: string }> };

/**
 * GET /api/documents/:id/file — authenticated download.
 * Files are never publicly addressable; every request re-checks ownership.
 */
export async function GET(_request: Request, { params }: Params) {
  try {
    const ctx = await requireUser();
    const { id } = await params;
    const doc = await getOwnedDocument(ctx.userId, id);
    const bytes = await readStoredFile(doc.storagePath ?? "");
    if (!bytes) {
      return handleError(Object.assign(new Error("Stored file is missing."), { status: 404, code: "file_missing" }), "documents.file");
    }
    return new Response(new Uint8Array(bytes), {
      headers: {
        "Content-Type": doc.mimeType || "application/octet-stream",
        "Content-Length": String(bytes.byteLength),
        "Content-Disposition": `attachment; filename="${safeFilename(doc.name)}"`,
        "Cache-Control": "private, no-store",
        "X-Content-Type-Options": "nosniff",
      },
    });
  } catch (error) {
    return handleError(error, "documents.file");
  }
}
