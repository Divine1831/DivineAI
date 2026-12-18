import test from "node:test";
import assert from "node:assert/strict";
import {
  registerSchema,
  loginSchema,
  chatSchema,
  memorySchema,
  projectSchema,
  settingsSchema,
  toolCallSchema,
  analyzeDocumentSchema,
  imageRequestSchema,
  adminFlagSchema,
  parse,
} from "../../src/lib/security/validation.ts";
import { estimateTokens, deriveTitle, formatBytes, slugify, safeFilename, initials, truncate } from "../../src/lib/utils.ts";

const uuid = "3f2504e0-4f89-41d3-9a0c-0305e82c3301";

test("registration rejects weak credentials and normalises email", () => {
  const good = registerSchema.parse({ name: "Ada", email: "  ADA@Example.COM ", password: "hunter2x9" });
  assert.equal(good.email, "ada@example.com");
  assert.throws(() => registerSchema.parse({ name: "Ada", email: "not-an-email", password: "hunter2x9" }));
  assert.throws(() => registerSchema.parse({ name: "Ada", email: "ada@example.com", password: "short" }));
  assert.throws(() => registerSchema.parse({ name: "", email: "ada@example.com", password: "hunter2x9" }));
  assert.throws(() => registerSchema.parse({ name: "Ada", email: "ada@example.com", password: "12345678" }));
});

test("login requires both fields", () => {
  assert.ok(loginSchema.parse({ email: "ada@example.com", password: "x" }));
  assert.throws(() => loginSchema.parse({ email: "ada@example.com" }));
});

test("chat payloads are bounded and typed", () => {
  const good = chatSchema.parse({ conversationId: uuid, message: "hello", mode: "coding" });
  assert.equal(good.mode, "coding");
  assert.throws(() => chatSchema.parse({ conversationId: uuid, message: "" }), "empty message must be rejected");
  assert.throws(() => chatSchema.parse({ conversationId: "not-a-uuid", message: "hi" }));
  assert.throws(() => chatSchema.parse({ conversationId: uuid, message: "x".repeat(24001) }));
  assert.throws(() => chatSchema.parse({ conversationId: uuid, message: "hi", mode: "turbo" }));
  assert.throws(() => chatSchema.parse({ conversationId: uuid, message: "hi", documentIds: Array(9).fill(uuid) }));
});

test("memories require content and a known category", () => {
  const memory = memorySchema.parse({ title: "Tone", content: "Concise", category: "writing-style" });
  assert.equal(memory.category, "writing-style");
  assert.equal(memorySchema.parse({ title: "Tone", content: "Concise" }).category, "preference");
  assert.throws(() => memorySchema.parse({ title: "", content: "x" }));
  assert.throws(() => memorySchema.parse({ title: "x", content: "" }));
  assert.throws(() => memorySchema.parse({ title: "x", content: "y", category: "secret-vault" }));
});

test("projects validate colour and length", () => {
  assert.equal(projectSchema.parse({ name: "Thesis", color: "#6366F1" }).color, "#6366F1");
  assert.throws(() => projectSchema.parse({ name: "" }));
  assert.throws(() => projectSchema.parse({ name: "x".repeat(161) }));
  assert.throws(() => projectSchema.parse({ name: "ok", color: "red" }));
});

test("settings are clamped to safe ranges", () => {
  assert.equal(settingsSchema.parse({ temperature: 1.2 }).temperature, 1.2);
  assert.throws(() => settingsSchema.parse({ temperature: 5 }));
  assert.throws(() => settingsSchema.parse({ temperature: -1 }));
  assert.throws(() => settingsSchema.parse({ speechRate: 10 }));
  assert.throws(() => settingsSchema.parse({ theme: "neon" }));
});

test("tool calls only accept whitelisted tools with their schema", () => {
  assert.deepEqual(toolCallSchema.parse({ tool: "calculator", input: { expression: "1+1" } }).tool, "calculator");
  assert.deepEqual(toolCallSchema.parse({ tool: "web_search", input: { query: "postgres indexes" } }).tool, "web_search");
  assert.throws(() => toolCallSchema.parse({ tool: "shell", input: { command: "rm -rf /" } }), "arbitrary tools must be rejected");
  assert.throws(() => toolCallSchema.parse({ tool: "calculator", input: {} }));
  assert.throws(() => toolCallSchema.parse({ tool: "web_search", input: { query: "x".repeat(301) } }));
});

test("document analysis actions are whitelisted and require document ids", () => {
  assert.equal(analyzeDocumentSchema.parse({ action: "summarize", documentIds: [uuid] }).action, "summarize");
  assert.throws(() => analyzeDocumentSchema.parse({ action: "execute", documentIds: [uuid] }));
  assert.throws(() => analyzeDocumentSchema.parse({ action: "qa", documentIds: [] }));
});

test("image requests clamp prompt length and size", () => {
  assert.equal(imageRequestSchema.parse({ prompt: "a calm ocean at dawn" }).size, "1024x1024");
  assert.throws(() => imageRequestSchema.parse({ prompt: "ab" }));
  assert.throws(() => imageRequestSchema.parse({ prompt: "ok", size: "9999x1" }));
});

test("admin flags accept only known keys", () => {
  assert.equal(adminFlagSchema.parse({ key: "global_shutdown", value: true }).key, "global_shutdown");
  assert.throws(() => adminFlagSchema.parse({ key: "drop_tables", value: true }));
});

test("parse() produces a 400-shaped error with a readable message", () => {
  try {
    parse(memorySchema, { title: "", content: "" });
    assert.fail("expected a validation error");
  } catch (error) {
    assert.equal(error.status, 400);
    assert.equal(error.code, "validation_error");
    assert.match(error.message, /title/i);
  }
});

test("utility helpers behave deterministically", () => {
  assert.equal(estimateTokens(""), 1);
  assert.ok(estimateTokens("a".repeat(400)) >= 100);
  assert.equal(deriveTitle(""), "New conversation");
  assert.equal(deriveTitle("  Hello   there  "), "Hello there");
  assert.ok(deriveTitle("x".repeat(120)).endsWith("…"));
  assert.equal(formatBytes(0), "0 B");
  assert.equal(formatBytes(2048), "2.0 KB");
  assert.equal(slugify("Hello World!"), "hello-world");
  assert.equal(safeFilename("../../etc/passwd"), ".._.._etc_passwd");
  assert.equal(initials("Ada Lovelace"), "AL");
  assert.equal(initials(null, "ada@example.com"), "AE");
  assert.equal(truncate("abcdef", 3), "ab…");
});
