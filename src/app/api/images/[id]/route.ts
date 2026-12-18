import { and, eq } from "drizzle-orm";
import { db } from "@/db";
import { generatedImages } from "@/db/schema";
import { handleError, noContent } from "@/lib/http";
import { audit } from "@/lib/data";
import { deleteStoredFile, readStoredFile } from "@/lib/documents/storage";
import { requireUser } from "@/lib/security/session";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Params = { params: Promise<{ id: string }> };

async function ownedImage(userId: string, id: string) {
  const rows = await db
    .select()
    .from(generatedImages)
    .where(and(eq(generatedImages.id, id), eq(generatedImages.userId, userId)))
    .limit(1);
  if (!rows[0]) throw Object.assign(new Error("Image not found."), { status: 404, code: "not_found" });
  return rows[0];
}

/** GET /api/images/:id — serves the stored image bytes to its owner. */
export async function GET(_request: Request, { params }: Params) {
  try {
    const ctx = await requireUser();
    const { id } = await params;
    const image = await ownedImage(ctx.userId, id);
    const bytes = await readStoredFile(image.storagePath);
    if (!bytes) throw Object.assign(new Error("Stored image is missing."), { status: 404, code: "file_missing" });
    return new Response(new Uint8Array(bytes), {
      headers: {
        "Content-Type": image.mimeType,
        "Content-Length": String(bytes.byteLength),
        "Cache-Control": "private, max-age=3600",
        "X-Content-Type-Options": "nosniff",
      },
    });
  } catch (error) {
    return handleError(error, "images.file");
  }
}

/** DELETE /api/images/:id */
export async function DELETE(_request: Request, { params }: Params) {
  try {
    const ctx = await requireUser();
    const { id } = await params;
    const image = await ownedImage(ctx.userId, id);
    await deleteStoredFile(image.storagePath);
    await db.delete(generatedImages).where(and(eq(generatedImages.id, id), eq(generatedImages.userId, ctx.userId)));
    await audit({ userId: ctx.userId, action: "image.deleted", entity: "image", entityId: id });
    return noContent();
  } catch (error) {
    return handleError(error, "images.delete");
  }
}
