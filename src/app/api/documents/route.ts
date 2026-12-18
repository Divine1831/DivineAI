import { handleError, ok } from "@/lib/http";
import { db } from "@/db";
import { projectFiles } from "@/db/schema";
import { audit, listDocuments } from "@/lib/data";
import { extractText } from "@/lib/documents/extract";
import { storeFile } from "@/lib/documents/storage";
import { getPlan } from "@/lib/plans";
import { enforceRateLimit } from "@/lib/security/rate-limit";
import { requireUser } from "@/lib/security/session";
import { assertQuota, recordUsage } from "@/lib/usage/quota";
import { formatBytes } from "@/lib/utils";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 300;

/** GET /api/documents?projectId= — the caller's document library. */
export async function GET(request: Request) {
  try {
    const ctx = await requireUser();
    const url = new URL(request.url);
    const projectId = url.searchParams.get("projectId");
    const documents = await listDocuments(ctx.userId, { projectId: projectId || undefined });
    return ok({ documents, maxUploadBytes: getPlan(ctx.user.plan).maxUploadBytes });
  } catch (error) {
    return handleError(error, "documents.list");
  }
}

/**
 * POST /api/documents — multipart upload.
 * Validates type + size against the plan, stores the bytes outside the web root,
 * extracts text (untrusted) and records a usage event.
 */
export async function POST(request: Request) {
  try {
    const ctx = await requireUser();
    enforceRateLimit(`documents:${ctx.userId}`, 20, 60_000);
    await assertQuota(ctx.userId, ctx.user.plan, "document");

    const plan = getPlan(ctx.user.plan);
    const form = await request.formData();
    const file = form.get("file");
    const projectId = typeof form.get("projectId") === "string" ? (form.get("projectId") as string) : null;
    const conversationId = typeof form.get("conversationId") === "string" ? (form.get("conversationId") as string) : null;

    if (!(file instanceof File)) {
      throw Object.assign(new Error("No file was received. Attach a file and try again."), { status: 400, code: "missing_file" });
    }
    if (file.size > plan.maxUploadBytes) {
      throw Object.assign(
        new Error(`${file.name} is ${formatBytes(file.size)} — the ${plan.name} plan allows up to ${formatBytes(plan.maxUploadBytes)}.`),
        { status: 413, code: "file_too_large" },
      );
    }

    const bytes = Buffer.from(await file.arrayBuffer());
    const stored = await storeFile(ctx.userId, file.name, bytes, plan.maxUploadBytes);
    const extraction = await extractText(stored.name, bytes);

    const rows = await db
      .insert(projectFiles)
      .values({
        id: stored.id,
        userId: ctx.userId,
        projectId: projectId || null,
        conversationId: conversationId || null,
        name: stored.name,
        mimeType: stored.mimeType,
        sizeBytes: stored.sizeBytes,
        checksum: stored.checksum,
        storagePath: stored.storagePath,
        kind: extraction.kind,
        status: extraction.text ? "ready" : extraction.warning ? "limited" : "failed",
        textContent: extraction.text || null,
        textLength: extraction.text.length,
        meta: extraction.meta as never,
        extractionError: extraction.warning ?? null,
      })
      .returning();

    await recordUsage({ userId: ctx.userId, kind: "document", modelId: "document-upload", status: "ok" });
    await audit({
      userId: ctx.userId,
      action: "document.uploaded",
      entity: "document",
      entityId: rows[0].id,
      meta: { name: rows[0].name, size: rows[0].sizeBytes, kind: rows[0].kind },
    });

    return ok({
      document: {
        id: rows[0].id,
        name: rows[0].name,
        mimeType: rows[0].mimeType,
        sizeBytes: rows[0].sizeBytes,
        kind: rows[0].kind,
        status: rows[0].status,
        textLength: rows[0].textLength,
        projectId: rows[0].projectId,
        warning: rows[0].extractionError,
        createdAt: rows[0].createdAt.toISOString(),
      },
    });
  } catch (error) {
    return handleError(error, "documents.upload");
  }
}
