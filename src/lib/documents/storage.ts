import { createHash, randomUUID } from "node:crypto";
import { mkdir, readFile, stat, unlink, writeFile } from "node:fs/promises";
import path from "node:path";
import { securityConfig } from "@/lib/env";
import { safeFilename } from "@/lib/utils";

/**
 * Local disk storage adapter.
 *
 * Files live outside the web root under `data/uploads/<userId>/<fileId><ext>` so
 * they can never be fetched by URL. Every read goes through an ownership check
 * and is streamed by an authenticated API route. Swapping this module for
 * Supabase Storage only requires changing these four functions.
 */

export const ALLOWED_EXTENSIONS = [
  ".pdf",
  ".docx",
  ".doc",
  ".txt",
  ".md",
  ".csv",
  ".tsv",
  ".json",
  ".xlsx",
  ".xls",
  ".pptx",
  ".png",
  ".jpg",
  ".jpeg",
  ".webp",
  ".gif",
  ".html",
  ".htm",
  ".js",
  ".jsx",
  ".ts",
  ".tsx",
  ".py",
  ".sql",
  ".php",
  ".css",
  ".xml",
  ".yml",
  ".yaml",
  ".log",
] as const;

export const MIME_BY_EXTENSION: Record<string, string> = {
  ".pdf": "application/pdf",
  ".docx": "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  ".txt": "text/plain",
  ".md": "text/markdown",
  ".csv": "text/csv",
  ".json": "application/json",
  ".xlsx": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  ".pptx": "application/vnd.openxmlformats-officedocument.presentationml.presentation",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".webp": "image/webp",
  ".gif": "image/gif",
};

export class UploadError extends Error {
  status = 400;
  code = "invalid_upload";
  constructor(message: string) {
    super(message);
  }
}

export function storageRoot(): string {
  return process.env.UPLOAD_DIR ?? path.join(process.cwd(), "data", "uploads");
}

export function validateUpload(filename: string, sizeBytes: number, maxBytes = securityConfig.maxUploadBytes) {
  const name = safeFilename(filename);
  const ext = path.extname(name).toLowerCase();
  if (!ext || !ALLOWED_EXTENSIONS.includes(ext as (typeof ALLOWED_EXTENSIONS)[number])) {
    throw new UploadError(
      `File type "${ext || "unknown"}" is not supported. Allowed: ${ALLOWED_EXTENSIONS.join(", ")}.`,
    );
  }
  if (sizeBytes <= 0) throw new UploadError("The uploaded file is empty.");
  if (sizeBytes > maxBytes) {
    throw new UploadError(`File is too large (${Math.round(sizeBytes / 1024 / 1024)} MB). Maximum is ${Math.round(maxBytes / 1024 / 1024)} MB.`);
  }
  return { name, ext };
}

export async function storeFile(userId: string, filename: string, bytes: Buffer, maxBytes?: number) {
  const { name, ext } = validateUpload(filename, bytes.byteLength, maxBytes);
  const id = randomUUID();
  const dir = path.join(storageRoot(), userId);
  await mkdir(dir, { recursive: true });
  const relative = path.join(userId, `${id}${ext}`);
  await writeFile(path.join(storageRoot(), relative), bytes);
  return {
    id,
    name,
    ext,
    storagePath: relative,
    sizeBytes: bytes.byteLength,
    mimeType: MIME_BY_EXTENSION[ext] ?? "application/octet-stream",
    checksum: createHash("sha256").update(bytes).digest("hex"),
  };
}

export async function readStoredFile(storagePath: string): Promise<Buffer | null> {
  // Defence in depth: refuse any path that escapes the storage root.
  const resolved = path.resolve(storageRoot(), storagePath);
  if (!resolved.startsWith(path.resolve(storageRoot()))) return null;
  try {
    return await readFile(resolved);
  } catch {
    return null;
  }
}

export async function storedFileExists(storagePath: string): Promise<boolean> {
  const resolved = path.resolve(storageRoot(), storagePath);
  if (!resolved.startsWith(path.resolve(storageRoot()))) return false;
  try {
    const info = await stat(resolved);
    return info.isFile();
  } catch {
    return false;
  }
}

export async function deleteStoredFile(storagePath: string | null): Promise<void> {
  if (!storagePath) return;
  const resolved = path.resolve(storageRoot(), storagePath);
  if (!resolved.startsWith(path.resolve(storageRoot()))) return;
  await unlink(resolved).catch(() => undefined);
}
