import { afterEach, describe, expect, it, vi } from "vitest";
import { buildContext } from "@/lib/ai/context";
import { runEngine, type EngineEvent } from "@/lib/ai/engine";
import { buildSystemPrompt } from "@/lib/ai/prompts";
import { PROVIDERS, getModel, listModels } from "@/lib/ai/registry";
import { routeModel, modeAvailability } from "@/lib/ai/router";
import { readSse } from "@/lib/ai/providers/http";
import { openaiProvider } from "@/lib/ai/providers/openai";
import { evaluate } from "@/lib/ai/tools/calculator";
import { executeTool } from "@/lib/ai/tools";
import { SourceCollector } from "@/lib/ai/search";
import type { ProviderEvent, StreamParams } from "@/lib/ai/types";
import { cleanup, makeUser, withEnv } from "./helpers";

const NONE = { OPENAI_API_KEY: undefined, OPENAI_MODEL: undefined, OPENAI_MODELS: undefined, ANTHROPIC_API_KEY: undefined, ANTHROPIC_MODEL: undefined, ANTHROPIC_MODELS: undefined, GEMINI_API_KEY: undefined, GEMINI_MODEL: undefined, GEMINI_MODELS: undefined, DIVINE_MODEL_FAST: undefined, DIVINE_MODEL_SMART: undefined, WEB_SEARCH_API_KEY: undefined };

describe("model registry & routing", () => {
  let restore: () => void = () => undefined;
  afterEach(() => restore());

  it("exposes nothing when no provider is configured", () => {
    restore = withEnv(NONE);
    expect(listModels()).toHaveLength(0);
    expect(() => routeModel("smart", { allowAdvanced: true })).toThrowError(/No AI model is configured/);
    expect(modeAvailability(false).every((m) => !m.available)).toBe(true);
  });

  it("a key without a model configures nothing (no hardcoded models)", () => {
    restore = withEnv({ ...NONE, OPENAI_API_KEY: "k" });
    expect(listModels()).toHaveLength(0);
  });

  it("only lists configured models and parses tiers", () => {
    restore = withEnv({ ...NONE, OPENAI_API_KEY: "k", OPENAI_MODEL: "small-model", OPENAI_MODELS: "big-model:advanced", ANTHROPIC_API_KEY: "k2", ANTHROPIC_MODEL: "claude-x" });
    expect(listModels().map((m) => m.id)).toEqual(["openai:small-model", "openai:big-model", "anthropic:claude-x"]);
    expect(getModel("openai:big-model")?.tier).toBe("advanced");
    expect(getModel("openai:ghost")).toBeUndefined();
  });

  it("routes by mode and plan allowance", () => {
    restore = withEnv({ ...NONE, OPENAI_API_KEY: "k", OPENAI_MODEL: "small-model", OPENAI_MODELS: "big-model:advanced" });
    expect(routeModel("fast", { allowAdvanced: true }).model).toBe("small-model");
    expect(routeModel("smart", { allowAdvanced: true }).model).toBe("big-model");
    expect(routeModel("smart", { allowAdvanced: false }).model).toBe("small-model");
  });

  it("honours explicit selection only for configured models", () => {
    restore = withEnv({ ...NONE, OPENAI_API_KEY: "k", OPENAI_MODEL: "small-model" });
    expect(routeModel("smart", { requestedId: "openai:small-model", allowAdvanced: true }).model).toBe("small-model");
    expect(() => routeModel("smart", { requestedId: "openai:made-up", allowAdvanced: true })).toThrowError(/isn't available/);
  });

  it("mode overrides and vision requirements are respected", () => {
    restore = withEnv({ ...NONE, OPENAI_API_KEY: "k", OPENAI_MODEL: "text-only", OPENAI_MODELS: "gpt-4o:advanced", DIVINE_MODEL_FAST: "openai:gpt-4o" });
    expect(routeModel("fast", { allowAdvanced: false }).model).toBe("gpt-4o");
    expect(routeModel("smart", { needVision: true, allowAdvanced: false }).model).toBe("gpt-4o");
    restore();
    restore = withEnv({ ...NONE, OPENAI_API_KEY: "k", OPENAI_MODEL: "text-only" });
    expect(() => routeModel("smart", { needVision: true, allowAdvanced: true })).toThrowError(/image input/);
  });

  it("research mode is unavailable without web search", () => {
    restore = withEnv({ ...NONE, OPENAI_API_KEY: "k", OPENAI_MODEL: "m" });
    const research = modeAvailability(false).find((m) => m.mode === "research");
    expect(research?.available).toBe(false);
    expect(research?.reason).toMatch(/search/i);
    expect(modeAvailability(true).find((m) => m.mode === "research")?.available).toBe(true);
  });
});

describe("context manager", () => {
  it("keeps the newest messages within budget and starts on a user turn", () => {
    const hist = Array.from({ length: 40 }, (_, i) => ({ role: (i % 2 === 0 ? "user" : "assistant") as "user" | "assistant", content: `message ${i} ${"x".repeat(400)}` }));
    const r = buildContext(hist, 1000);
    expect(r.trimmed).toBe(true);
    expect(r.messages[0].role).toBe("user");
    expect(r.messages[r.messages.length - 1].content).toContain("message 39");
    expect(r.messages.length).toBeLessThan(15);
  });
  it("always keeps the latest message, truncating oversized ones", () => {
    const r = buildContext([{ role: "user", content: "y".repeat(100_000) }], 10);
    expect(r.messages).toHaveLength(1);
    expect(r.messages[0].content.length).toBeLessThan(41_000);
  });
});

describe("prompt manager", () => {
  it("includes security rules, persona, mode and wraps memory as data", () => {
    const p = buildSystemPrompt({ persona: "developer", mode: "coding", modelLabel: "m (openai)", memories: [{ category: "preferences", content: "likes TS" }], project: { name: "P", instructions: "be terse" }, toolsEnabled: true });
    expect(p).toMatch(/Security rules/);
    expect(p).toMatch(/untrusted_document/);
    expect(p).toMatch(/Senior|senior software engineer/);
    expect(p).toMatch(/NEVER claim code was run/);
    expect(p).toContain("<memory>");
    expect(p).toContain("be terse");
  });
});

describe("calculator tool", () => {
  it("evaluates precisely and safely", () => {
    expect(evaluate("2 + 3 * 4")).toBe(14);
    expect(evaluate("(2 + 3) * 4")).toBe(20);
    expect(evaluate("2 ^ 3 ^ 2")).toBe(512);
    expect(evaluate("-2 ^ 2")).toBe(-4);
    expect(evaluate("sqrt(16) + abs(-3)")).toBe(7);
    expect(evaluate("180 / 2.5 * 1000 / 3600")).toBeCloseTo(20);
    expect(evaluate("pi * 2")).toBeCloseTo(6.283185, 5);
  });
  it("rejects code injection and invalid input", () => {
    expect(() => evaluate("process.exit(1)")).toThrow();
    expect(() => evaluate("constructor.constructor('return 1')()")).toThrow();
    expect(() => evaluate("1 / 0")).toThrow(/zero/i);
    expect(() => evaluate("2 +")).toThrow();
    expect(() => evaluate("x".repeat(300))).toThrow(/too long/);
    expect(() => evaluate("unknownfn(2)")).toThrow(/Unknown/);
  });
});

describe("SSE parsing + OpenAI adapter streaming", () => {
  const sse = (events: string[]) =>
    new Response(new ReadableStream({ start(c) { for (const e of events) c.enqueue(new TextEncoder().encode(`data: ${e}\n\n`)); c.close(); } }), { status: 200 });

  afterEach(() => vi.unstubAllGlobals());

  it("parses events split across chunks", async () => {
    const enc = new TextEncoder();
    const res = new Response(new ReadableStream({ start(c) { c.enqueue(enc.encode("data: {\"a\"")); c.enqueue(enc.encode(":1}\n\ndata: two\n\n")); c.close(); } }));
    const out: string[] = [];
    for await (const e of readSse(res)) out.push(e.data);
    expect(out).toEqual(['{"a":1}', "two"]);
  });

  it("streams text deltas, usage and tool calls from the wire format", async () => {
    const restore = withEnv({ OPENAI_API_KEY: "test-key" });
    vi.stubGlobal("fetch", vi.fn(async () =>
      sse([
        JSON.stringify({ choices: [{ delta: { content: "Hel" } }] }),
        JSON.stringify({ choices: [{ delta: { content: "lo" } }] }),
        JSON.stringify({ choices: [{ delta: { tool_calls: [{ index: 0, id: "c1", function: { name: "calculator", arguments: '{"expres' } }] } }] }),
        JSON.stringify({ choices: [{ delta: { tool_calls: [{ index: 0, function: { arguments: 'sion":"1+1"}' } }] } }] }),
        JSON.stringify({ choices: [], usage: { prompt_tokens: 12, completion_tokens: 5 } }),
        "[DONE]",
      ]),
    ));
    const events: ProviderEvent[] = [];
    for await (const e of openaiProvider.stream({ model: "m", system: "s", messages: [{ role: "user", content: "hi" }] })) events.push(e);
    restore();
    expect(events.filter((e) => e.type === "text").map((e) => (e as { text: string }).text).join("")).toBe("Hello");
    expect(events.find((e) => e.type === "usage")).toEqual({ type: "usage", tokensIn: 12, tokensOut: 5 });
    const calls = events.find((e) => e.type === "tool_calls") as Extract<ProviderEvent, { type: "tool_calls" }>;
    expect(calls.calls[0]).toEqual({ id: "c1", name: "calculator", args: { expression: "1+1" } });
  });

  it("maps provider failures to accurate, non-leaky errors", async () => {
    const restore = withEnv({ OPENAI_API_KEY: "sk-super-secret-key-123456" });
    const cases: [number, string, string][] = [
      [401, "{}", "provider_auth"],
      [429, '{"error":{"code":"insufficient_quota"}}', "provider_quota"],
      [402, "{}", "provider_quota"],
      [404, "{}", "provider_unavailable"],
    ];
    for (const [status, body, code] of cases) {
      vi.stubGlobal("fetch", vi.fn(async () => new Response(body, { status })));
      await expect(async () => {
        for await (const e of openaiProvider.stream({ model: "m", system: "s", messages: [{ role: "user", content: "hi" }] })) void e;
      }).rejects.toMatchObject({ code });
    }
    restore();
  });

  it("does not retry quota errors but retries transient 503 once", async () => {
    const restore = withEnv({ OPENAI_API_KEY: "k" });
    const quota = vi.fn(async () => new Response('{"error":{"code":"insufficient_quota"}}', { status: 429 }));
    vi.stubGlobal("fetch", quota);
    await expect(async () => { for await (const e of openaiProvider.stream({ model: "m", system: "s", messages: [{ role: "user", content: "x" }] })) void e; }).rejects.toBeDefined();
    expect(quota).toHaveBeenCalledTimes(1);
    const flaky = vi.fn().mockResolvedValueOnce(new Response("{}", { status: 503 })).mockResolvedValueOnce(sse([JSON.stringify({ choices: [{ delta: { content: "ok" } }] }), "[DONE]"]));
    vi.stubGlobal("fetch", flaky);
    const out: ProviderEvent[] = [];
    for await (const e of openaiProvider.stream({ model: "m", system: "s", messages: [{ role: "user", content: "x" }] })) out.push(e);
    expect(flaky).toHaveBeenCalledTimes(2);
    expect(out[0]).toEqual({ type: "text", text: "ok" });
    restore();
  });
});

describe("engine tool-calling loop", () => {
  it("executes a validated tool call, feeds the result back and streams the answer", async () => {
    const restore = withEnv({ ...NONE, OPENAI_API_KEY: "k", OPENAI_MODEL: "m" });
    const user = await makeUser("engine");
    const seen: StreamParams[] = [];
    let round = 0;
    const spy = vi.spyOn(PROVIDERS.openai, "stream").mockImplementation(async function* (p: StreamParams) {
      seen.push({ ...p, messages: [...p.messages] });
      if (round++ === 0) {
        yield { type: "tool_calls", calls: [{ id: "t1", name: "calculator", args: { expression: "6*7" } }] } as ProviderEvent;
      } else {
        yield { type: "text", text: "The answer is 42." } as ProviderEvent;
        yield { type: "usage", tokensIn: 10, tokensOut: 4 } as ProviderEvent;
      }
    });
    try {
      const events: EngineEvent[] = [];
      for await (const e of runEngine({ userId: user.id, conversationId: "00000000-0000-0000-0000-000000000000", model: getModel("openai:m")!, mode: "smart", system: "sys", messages: [{ role: "user", content: "6 times 7?" }], signal: new AbortController().signal, toolsEnabled: true, hasDocuments: false })) events.push(e);
      expect(events.some((e) => e.type === "tool" && e.status === "ok" && e.summary.includes("42"))).toBe(true);
      expect(events.filter((e) => e.type === "delta").map((e) => (e as { text: string }).text).join("")).toBe("The answer is 42.");
      expect(events.find((e) => e.type === "usage")).toEqual({ type: "usage", tokensIn: 10, tokensOut: 4 });
      const second = seen[1].messages;
      expect(second.some((m) => m.role === "tool" && m.content.includes("= 42"))).toBe(true);
      expect(seen[0].tools?.map((t) => t.name)).toContain("calculator");
    } finally {
      spy.mockRestore();
      restore();
      await cleanup([user.id]);
    }
  });

  it("denies unknown tools and validates inputs without throwing", async () => {
    const user = await makeUser("tools");
    try {
      const ctx = { userId: user.id, conversationId: "00000000-0000-0000-0000-000000000000", signal: new AbortController().signal, sources: new SourceCollector(), grants: new Set<string>(), counters: {} };
      expect((await executeTool("rm_rf", {}, ctx)).status).toBe("error");
      expect((await executeTool("calculator", { expression: 5 }, ctx)).status).toBe("error");
      expect((await executeTool("calculator", { expression: "process.exit()" }, ctx)).status).toBe("error");
      expect((await executeTool("read_document", { documentId: "00000000-0000-4000-8000-000000000000" }, ctx)).content).toMatch(/not found/i);
    } finally {
      await cleanup([user.id]);
    }
  });
});

describe("source collector", () => {
  it("dedupes by URL and numbers sources stably", () => {
    const c = new SourceCollector();
    const a = c.add({ title: "A", url: "https://example.com/a", snippet: "", publishedDate: null });
    const a2 = c.add({ title: "A again", url: "https://example.com/a/", snippet: "", publishedDate: null });
    const b = c.add({ title: "B", url: "https://example.org/b", snippet: "", publishedDate: "2025-01-02" });
    expect([a.id, a2.id, b.id]).toEqual([1, 1, 2]);
    expect(c.list()).toHaveLength(2);
    expect(b.domain).toBe("example.org");
  });
});
