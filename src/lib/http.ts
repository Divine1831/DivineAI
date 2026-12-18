import { NextResponse } from "next/server";
import { ZodError } from "zod";
import { AuthError } from "@/lib/security/session";
import { safeProviderMessage } from "@/lib/security/sanitize";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export function json<T>(data: T, init?: ResponseInit) {
  return NextResponse.json(data, init);
}

export function ok<T>(data: T) {
  return NextResponse.json({ ok: true, ...data });
}

export function noContent() {
  return new NextResponse(null, { status: 204 });
}

/**
 * Single error funnel: maps known error shapes to accurate HTTP responses and
 * never leaks stack traces, secrets, or provider internals to the client.
 */
export function handleError(error: unknown, context = "request") {
  if (error instanceof AuthError) {
    return NextResponse.json({ ok: false, error: error.message, code: error.code }, { status: error.status });
  }
  if (error instanceof ZodError) {
    return NextResponse.json(
      { ok: false, error: error.issues[0]?.message ?? "Invalid request.", code: "validation_error" },
      { status: 400 },
    );
  }
  const maybe = error as { status?: number; code?: string; retryAfterMs?: number; message?: string };
  if (maybe && typeof maybe.status === "number" && maybe.status >= 400 && maybe.status < 600) {
    return NextResponse.json(
      {
        ok: false,
        error: safeProviderMessage(maybe.message ?? "Request failed."),
        code: maybe.code ?? "error",
        ...(maybe.retryAfterMs ? { retryAfterMs: maybe.retryAfterMs } : {}),
      },
      { status: maybe.status, headers: maybe.retryAfterMs ? { "Retry-After": String(Math.ceil(maybe.retryAfterMs / 1000)) } : undefined },
    );
  }
  console.error(`[divine-ai:${context}]`, error instanceof Error ? error.message : error);
  return NextResponse.json(
    { ok: false, error: "Something went wrong on our side. Please try again.", code: "internal_error" },
    { status: 500 },
  );
}

/** Wraps a route handler with consistent error handling. */
export function handler<T extends unknown[]>(
  fn: (...args: T) => Promise<Response>,
  context: string,
): (...args: T) => Promise<Response> {
  return async (...args: T) => {
    try {
      return await fn(...args);
    } catch (error) {
      return handleError(error, context);
    }
  };
}
