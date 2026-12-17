import { and, desc, eq, inArray, sql } from "drizzle-orm";
import { db } from "@/db";
import { memories } from "@/db/schema";
import { escapeRegExp } from "@/lib/security/sanitize";

export const MEMORY_CATEGORIES = [
  { id: "preference", label: "Preferences", hint: "How you like answers formatted, tone, length, tools." },
  { id: "project", label: "Projects", hint: "What you are building and its current state." },
  { id: "learning-goal", label: "Learning goals", hint: "Subjects you are studying and target dates." },
  { id: "instruction", label: "Important instructions", hint: "Standing rules DIVINE AI should always follow." },
  { id: "writing-style", label: "Writing preferences", hint: "Voice, vocabulary, structures you prefer." },
  { id: "workflow", label: "Useful workflows", hint: "Repeatable processes worth reusing." },
] as const;

export type MemoryCategory = (typeof MEMORY_CATEGORIES)[number]["id"];

const SENSITIVE_PATTERN = /(password|passwd|api[_ -]?key|secret|token|credit card|card number|cvv|ssn|social security|private key)/i;

export function containsSensitiveData(text: string): boolean {
  return SENSITIVE_PATTERN.test(text);
}

/**
 * Relevance retrieval: scores enabled memories against the current prompt using
 * keyword overlap plus category weighting, and returns only the top matches so
 * the context window stays small. Deterministic, per-user, no cross-user access.
 */
export async function retrieveRelevantMemories(
  userId: string,
  prompt: string,
  options: { limit?: number; category?: MemoryCategory } = {},
): Promise<{ id: string; title: string; content: string; category: string }[]> {
  const limit = options.limit ?? 6;
  const rows = await db
    .select({ id: memories.id, title: memories.title, content: memories.content, category: memories.category, useCount: memories.useCount })
    .from(memories)
    .where(and(eq(memories.userId, userId), eq(memories.enabled, true)))
    .orderBy(desc(memories.updatedAt))
    .limit(200);

  const filtered = options.category ? rows.filter((row) => row.category === options.category) : rows;
  const tokens = tokenize(prompt);
  const scored = filtered
    .map((row) => {
      const haystack = `${row.title} ${row.content}`.toLowerCase();
      const matches = tokens.filter((token) => haystack.includes(token)).length;
      const categoryBoost = row.category === "instruction" ? 1.5 : row.category === "preference" ? 0.75 : 0;
      const score = matches * 2 + categoryBoost + Math.min(row.useCount, 5) * 0.05;
      return { row, score, matches };
    })
    .filter((entry) => entry.matches > 0 || entry.row.category === "instruction" || entry.row.category === "preference")
    .sort((a, b) => b.score - a.score)
    .slice(0, limit);

  if (scored.length === 0) return [];

  await db
    .update(memories)
    .set({ useCount: sql`${memories.useCount} + 1`, lastUsedAt: new Date() })
    .where(inArray(memories.id, scored.map((entry) => entry.row.id)))
    .catch(() => undefined);

  return scored.map(({ row }) => ({ id: row.id, title: row.title, content: row.content, category: row.category }));
}

function tokenize(text: string): string[] {
  return [
    ...new Set(
      text
        .toLowerCase()
        .split(/[^a-z0-9+#.]+/)
        .filter((word) => word.length > 3),
    ),
  ].slice(0, 40);
}

export function buildMemoryQuery(prompt: string): string {
  const tokens = tokenize(prompt);
  return tokens.length ? tokens.map((token) => `${token}:*`).join(" & ") : "";
}

export function memorySearchSql(term: string) {
  return sql`${memories.title} ~* ${escapeRegExp(term)} or ${memories.content} ~* ${escapeRegExp(term)}`;
}
