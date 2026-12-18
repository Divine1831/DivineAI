import { db } from "@/db";
import { sql } from "drizzle-orm";
import { configurationReport } from "@/lib/env";
import { getAvailableModels } from "@/lib/ai/registry";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

/** Liveness + dependency health probe used by the platform and the admin dashboard. */
export async function GET() {
  const started = Date.now();
  try {
    await db.execute(sql`select 1`);
    const report = configurationReport();
    return Response.json({
      ok: true,
      service: "divine-ai",
      version: "1.0",
      database: { ok: true, latencyMs: Date.now() - started },
      providers: report,
      modelsAvailable: getAvailableModels().length,
      timestamp: new Date().toISOString(),
    });
  } catch (error) {
    return Response.json(
      {
        ok: false,
        service: "divine-ai",
        database: { ok: false, error: error instanceof Error ? error.message : "unknown" },
        timestamp: new Date().toISOString(),
      },
      { status: 500 },
    );
  }
}
