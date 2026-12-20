
import { handleError, ok } from "@/lib/http";
import { db } from "@/db";
import { generatedImages } from "@/db/schema";
import { audit, listImages } from "@/lib/data";
import { getProvider } from "@/lib/ai/engine";
import { imageProviderConfig, providers } from "@/lib/env";
import { enforceRateLimit } from "@/lib/security/rate-limit";
import { requireUser } from "@/lib/security/session";
import { imageRequestSchema, parse } from "@/lib/security/validation";
import { assertQuota, recordUsage } from "@/lib/usage/quota";
import { storeGeneratedImage } from "@/lib/documents/storage";
import { redactSecrets } from "@/lib/security/sanitize";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 300;

/** GET /api/images — the caller's generated image library. */
export async function GET() {
  try {
    const ctx = await requireUser();
    const images = await listImages(ctx.userId);

    return ok({
      images,
      enabled: providers.imageGeneration,
      provider: providers.imageGeneration
        ? imageProviderConfig.provider
        : null,
    });
  } catch (error) {
    return handleError(error, "images.list");
  }
}

/**
 * POST /api/images — generates an image with the configured provider
 * and stores it in private Supabase Storage.
 */
export async function POST(request: Request) {
  try {
    const ctx = await requireUser();

    enforceRateLimit(`images:${ctx.userId}`, 10, 60_000);

    await assertQuota(ctx.userId, ctx.user.plan, "image");

    if (!providers.imageGeneration) {
      throw Object.assign(
        new Error(
          "Image generation is not configured on this server. Set IMAGE_PROVIDER (openai|gemini) and IMAGE_PROVIDER_API_KEY, or an OPENAI_API_KEY / GEMINI_API_KEY, to enable the Image Studio.",
        ),
        {
          status: 503,
          code: "provider_not_configured",
        },
      );
    }

    const input = parse(
      imageRequestSchema,
      await request.json().catch(() => ({})),
    );

    const provider = getProvider(imageProviderConfig.provider);

    if (!provider.generateImage) {
      throw Object.assign(
        new Error(
          `The ${provider.label} adapter does not support image generation.`,
        ),
        {
          status: 503,
          code: "unsupported_provider",
        },
      );
    }

    const started = Date.now();

    const result = await provider.generateImage({
      prompt: input.prompt,
      size: input.size,
      signal: request.signal,
    });

    const id = crypto.randomUUID();

    const extension: "jpg" | "png" =
      result.mimeType === "image/jpeg" ? "jpg" : "png";

    const bytes = Buffer.from(result.base64, "base64");

    // Store the generated image in private Supabase Storage.
    const storagePath = await storeGeneratedImage(
      ctx.userId,
      id,
      extension,
      bytes,
      result.mimeType,
    );

    let rows;

    try {
      rows = await db
        .insert(generatedImages)
        .values({
          id,
          userId: ctx.userId,
          conversationId: input.conversationId ?? null,
          prompt: redactSecrets(input.prompt),
          revisedPrompt: result.revisedPrompt ?? null,
          provider: result.provider,
          modelId: result.modelId,
          size: input.size,
          mimeType: result.mimeType,
          storagePath,
          bytes: bytes.byteLength,
        })
        .returning();
    } catch (databaseError) {
      // Prevent an orphaned storage object if the database insert fails.
      const { deleteStoredFile } = await import(
        "@/lib/documents/storage"
      );

      await deleteStoredFile(storagePath);

      throw databaseError;
    }

    await recordUsage({
      userId: ctx.userId,
      kind: "image",
      provider: result.provider,
      modelId: result.modelId,
      conversationId: input.conversationId ?? null,
      durationMs: Date.now() - started,
    });

    await audit({
      userId: ctx.userId,
      action: "image.generated",
      entity: "image",
      entityId: id,
      meta: {
        provider: result.provider,
        model: result.modelId,
      },
    });

    return ok({
      image: {
        id: rows[0].id,
        prompt: rows[0].prompt,
        revisedPrompt: rows[0].revisedPrompt,
        provider: rows[0].provider,
        modelId: rows[0].modelId,
        size: rows[0].size,
        bytes: rows[0].bytes,
        createdAt: rows[0].createdAt.toISOString(),
        url: `/api/images/${rows[0].id}`,
      },
      durationMs: Date.now() - started,
    });
  } catch (error) {
    return handleError(error, "images.generate");
  }
}
