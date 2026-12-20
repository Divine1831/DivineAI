
import { createHash, randomUUID } from "node:crypto";
import path from "node:path";
import { securityConfig, supabaseConfig } from "@/lib/env";
import { safeFilename } from "@/lib/utils";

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
  ".docx":
    "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  ".doc": "application/msword",
  ".txt": "text/plain",
  ".md": "text/markdown",
  ".csv": "text/csv",
  ".tsv": "text/tab-separated-values",
  ".json": "application/json",
  ".xlsx":
    "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  ".xls": "application/vnd.ms-excel",
  ".pptx":
    "application/vnd.openxmlformats-officedocument.presentationml.presentation",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".webp": "image/webp",
  ".gif": "image/gif",
  ".html": "text/html",
  ".htm": "text/html",
  ".js": "text/javascript",
  ".jsx": "text/javascript",
  ".ts": "text/typescript",
  ".tsx": "text/typescript",
  ".py": "text/x-python",
  ".sql": "application/sql",
  ".php": "application/x-httpd-php",
  ".css": "text/css",
  ".xml": "application/xml",
  ".yml": "text/yaml",
  ".yaml": "text/yaml",
  ".log": "text/plain",
};

export class UploadError extends Error {
  status = 400;
  code = "invalid_upload";

  constructor(message: string) {
    super(message);
    this.name = "UploadError";
  }
}

function getStorageConfig() {
  if (!supabaseConfig.url || !supabaseConfig.serviceRoleKey) {
    throw Object.assign(
      new Error(
        "File storage is not configured. Set NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY in Vercel.",
      ),
      {
        status: 503,
        code: "storage_not_configured",
      },
    );
  }

  return {
    baseUrl: supabaseConfig.url.replace(/\/$/, ""),
    key: supabaseConfig.serviceRoleKey,
    bucket: supabaseConfig.bucket,
  };
}

function encodeStoragePath(storagePath: string): string {
  const normalized = storagePath.replace(/\\/g, "/");

  if (
    !normalized ||
    normalized.startsWith("/") ||
    normalized.split("/").some(
      (part) => !part || part === "." || part === "..",
    )
  ) {
    throw new UploadError("Invalid storage path.");
  }

  return normalized
    .split("/")
    .map(encodeURIComponent)
    .join("/");
}

function storageHeaders(key: string): HeadersInit {
  return {
    apikey: key,
    Authorization: `Bearer ${key}`,
  };
}

async function uploadToStorage(
  storagePath: string,
  bytes: Buffer,
  mimeType: string,
): Promise<void> {
  const config = getStorageConfig();
  const objectPath = encodeStoragePath(storagePath);

  const response = await fetch(
    `${config.baseUrl}/storage/v1/object/${encodeURIComponent(config.bucket)}/${objectPath}`,
    {
      method: "POST",
      headers: {
        ...storageHeaders(config.key),
        "Content-Type": mimeType,
        "x-upsert": "false",
      },
      body: new Uint8Array(bytes),
      cache: "no-store",
    },
  );

  if (!response.ok) {
    const details = await response.text().catch(() => "");

    console.error(
      "[storage] Upload failed:",
      response.status,
      details.slice(0, 500),
    );

    throw Object.assign(
      new Error(
        response.status === 404
          ? `Storage bucket "${config.bucket}" was not found. Create it in Supabase Storage.`
          : `Could not upload file to storage (HTTP ${response.status}). Check your Supabase Storage configuration.`,
      ),
      {
        status: response.status >= 500 ? 502 : 400,
        code: "storage_upload_failed",
      },
    );
  }
}

export function validateUpload(
  filename: string,
  sizeBytes: number,
  maxBytes = securityConfig.maxUploadBytes,
) {
  const name = safeFilename(filename);
  const ext = path.extname(name).toLowerCase();

  if (
    !ext ||
    !ALLOWED_EXTENSIONS.includes(
      ext as (typeof ALLOWED_EXTENSIONS)[number],
    )
  ) {
    throw new UploadError(
      `File type "${ext || "unknown"}" is not supported. Allowed: ${ALLOWED_EXTENSIONS.join(", ")}.`,
    );
  }

  if (sizeBytes <= 0) {
    throw new UploadError("The uploaded file is empty.");
  }

  if (sizeBytes > maxBytes) {
    throw Object.assign(
      new UploadError(
        `File is too large (${Math.round(sizeBytes / 1024 / 1024)} MB). Maximum is ${Math.round(maxBytes / 1024 / 1024)} MB.`,
      ),
      {
        status: 413,
        code: "file_too_large",
      },
    );
  }

  return { name, ext };
}

/**
 * Uploads a user file to private Supabase Storage.
 * Storage path: userId/fileId.extension
 */
export async function storeFile(
  userId: string,
  filename: string,
  bytes: Buffer,
  maxBytes?: number,
) {
  const { name, ext } = validateUpload(
    filename,
    bytes.byteLength,
    maxBytes,
  );

  const id = randomUUID();
  const storagePath = `${userId}/${id}${ext}`;
  const mimeType =
    MIME_BY_EXTENSION[ext] ?? "application/octet-stream";

  await uploadToStorage(storagePath, bytes, mimeType);

  return {
    id,
    name,
    ext,
    storagePath,
    sizeBytes: bytes.byteLength,
    mimeType,
    checksum: createHash("sha256")
      .update(bytes)
      .digest("hex"),
  };
}

/**
 * Stores an AI-generated image in private Supabase Storage.
 * Keeps the supplied image ID so it can match the database record.
 */
export async function storeGeneratedImage(
  userId: string,
  id: string,
  extension: "png" | "jpg",
  bytes: Buffer,
  mimeType: string,
): Promise<string> {
  if (!/^[a-zA-Z0-9_-]+$/.test(userId)) {
    throw new UploadError("Invalid user ID.");
  }

  if (!/^[a-zA-Z0-9_-]+$/.test(id)) {
    throw new UploadError("Invalid image ID.");
  }

  if (bytes.byteLength <= 0) {
    throw new UploadError("Generated image is empty.");
  }

  const allowedMimeTypes: Record<string, string> = {
    png: "image/png",
    jpg: "image/jpeg",
  };

  if (allowedMimeTypes[extension] !== mimeType) {
    throw new UploadError("Invalid generated image format.");
  }

  const storagePath = `${userId}/images/${id}.${extension}`;

  await uploadToStorage(storagePath, bytes, mimeType);

  return storagePath;
}

/** Reads a private file from Supabase Storage. */
export async function readStoredFile(
  storagePath: string,
): Promise<Buffer | null> {
  try {
    const config = getStorageConfig();
    const objectPath = encodeStoragePath(storagePath);

    const response = await fetch(
      `${config.baseUrl}/storage/v1/object/${encodeURIComponent(config.bucket)}/${objectPath}`,
      {
        method: "GET",
        headers: storageHeaders(config.key),
        cache: "no-store",
      },
    );

    if (!response.ok) {
      return null;
    }

    return Buffer.from(await response.arrayBuffer());
  } catch (error) {
    console.error(
      "[storage] Read failed:",
      error instanceof Error ? error.message : error,
    );

    return null;
  }
}

/** Checks whether a stored object exists. */
export async function storedFileExists(
  storagePath: string,
): Promise<boolean> {
  return (await readStoredFile(storagePath)) !== null;
}

/** Deletes a private file from Supabase Storage. */
export async function deleteStoredFile(
  storagePath: string | null,
): Promise<void> {
  if (!storagePath) return;

  try {
    const config = getStorageConfig();
    const objectPath = encodeStoragePath(storagePath);

    const response = await fetch(
      `${config.baseUrl}/storage/v1/object/${encodeURIComponent(config.bucket)}/${objectPath}`,
      {
        method: "DELETE",
        headers: storageHeaders(config.key),
        cache: "no-store",
      },
    );

    if (!response.ok && response.status !== 404) {
      console.error(
        "[storage] Delete failed:",
        response.status,
        (await response.text().catch(() => "")).slice(0, 300),
      );
    }
  } catch (error) {
    console.error(
      "[storage] Delete failed:",
      error instanceof Error ? error.message : error,
    );
  }
}
