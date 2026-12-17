import { and, desc, eq, ilike, isNull, or, sql, asc, inArray } from "drizzle-orm";
import { db } from "@/db";
import {
  auditLogs,
  conversations,
  generatedImages,
  memories,
  messages,
  profiles,
  projectFiles,
  projects,
  subscriptions,
  userSettings,
  users,
} from "@/db/schema";
import { AuthError } from "@/lib/security/session";
import type { AiMode, ConversationSummary, MessageView, PersonaId } from "@/lib/types";

export class NotFoundError extends Error {
  status = 404;
  code = "not_found";
  constructor(message = "Not found.") {
    super(message);
  }
}

export async function ensureProfile(userId: string, defaults?: { displayName?: string | null }) {
  await db
    .insert(profiles)
    .values({ userId, displayName: defaults?.displayName ?? null })
    .onConflictDoNothing();
  await db
    .insert(userSettings)
    .values({ userId })
    .onConflictDoNothing();
  await db
    .insert(subscriptions)
    .values({ userId, plan: "free", status: "active", provider: "none" })
    .onConflictDoNothing();
}

export async function audit(input: {
  userId?: string | null;
  action: string;
  entity?: string;
  entityId?: string;
  ip?: string;
  userAgent?: string;
  meta?: Record<string, unknown>;
}) {
  await db
    .insert(auditLogs)
    .values({
      userId: input.userId ?? null,
      action: input.action,
      entity: input.entity ?? null,
      entityId: input.entityId?.slice(0, 96) ?? null,
      ipAddress: input.ip ?? null,
      userAgent: input.userAgent ?? null,
      meta: (input.meta ?? null) as never,
    })
    .catch(() => undefined);
}

/* ------------------------------ conversations ----------------------------- */

export async function listConversations(
  userId: string,
  options: { search?: string; projectId?: string | null; includeArchived?: boolean; limit?: number } = {},
): Promise<ConversationSummary[]> {
  const conditions = [eq(conversations.userId, userId)];
  if (!options.includeArchived) conditions.push(eq(conversations.archived, false));
  if (options.projectId) conditions.push(eq(conversations.projectId, options.projectId));
  if (options.projectId === null) conditions.push(isNull(conversations.projectId));
  if (options.search?.trim()) {
    const term = options.search.trim();
    conditions.push(
      or(
        ilike(conversations.title, `%${term}%`),
        sql`exists (select 1 from ${messages} where ${messages.conversationId} = ${conversations.id} and ${messages.content} ilike ${`%${term}%`})`,
      )!,
    );
  }
  const rows = await db
    .select()
    .from(conversations)
    .where(and(...conditions))
    .orderBy(desc(conversations.pinned), desc(conversations.lastMessageAt))
    .limit(options.limit ?? 200);

  return rows.map((row) => ({
    id: row.id,
    title: row.title,
    mode: row.mode as AiMode,
    persona: row.persona as PersonaId,
    pinned: row.pinned,
    archived: row.archived,
    projectId: row.projectId,
    messageCount: row.messageCount,
    updatedAt: row.updatedAt.toISOString(),
    lastMessageAt: row.lastMessageAt.toISOString(),
  }));
}

export async function getOwnedConversation(userId: string, conversationId: string) {
  const rows = await db
    .select()
    .from(conversations)
    .where(and(eq(conversations.id, conversationId), eq(conversations.userId, userId)))
    .limit(1);
  if (!rows[0]) throw new NotFoundError("Conversation not found.");
  return rows[0];
}

export async function createConversation(
  userId: string,
  input: { title?: string; mode?: AiMode; persona?: PersonaId; modelId?: string | null; projectId?: string | null },
) {
  if (input.projectId) {
    const project = await db
      .select({ id: projects.id })
      .from(projects)
      .where(and(eq(projects.id, input.projectId), eq(projects.userId, userId)))
      .limit(1);
    if (!project[0]) throw new NotFoundError("Project not found.");
  }
  const rows = await db
    .insert(conversations)
    .values({
      userId,
      title: input.title?.slice(0, 200) ?? "New conversation",
      mode: input.mode ?? "fast",
      persona: input.persona ?? "assistant",
      modelId: input.modelId ?? null,
      projectId: input.projectId ?? null,
    })
    .returning();
  return rows[0];
}

export async function listMessages(userId: string, conversationId: string, options: { limit?: number } = {}) {
  await getOwnedConversation(userId, conversationId);
  const rows = await db
    .select()
    .from(messages)
    .where(and(eq(messages.conversationId, conversationId), eq(messages.userId, userId)))
    .orderBy(asc(messages.createdAt))
    .limit(options.limit ?? 400);
  return rows.map(toMessageView);
}

export function toMessageView(row: typeof messages.$inferSelect): MessageView {
  return {
    id: row.id,
    role: row.role as MessageView["role"],
    content: row.content,
    status: row.status,
    error: row.error,
    modelId: row.modelId,
    provider: row.provider,
    mode: row.mode,
    persona: row.persona,
    citations: (row.citations as MessageView["citations"]) ?? null,
    attachments: row.attachments,
    feedback: row.feedback,
    promptTokens: row.promptTokens,
    completionTokens: row.completionTokens,
    createdAt: row.createdAt.toISOString(),
  };
}

export async function insertMessage(input: typeof messages.$inferInsert) {
  const rows = await db.insert(messages).values(input).returning();
  return rows[0];
}

export async function touchConversation(conversationId: string, patch?: { title?: string; mode?: string; persona?: string; modelId?: string | null }) {
  await db
    .update(conversations)
    .set({
      lastMessageAt: new Date(),
      updatedAt: new Date(),
      messageCount: sql`${conversations.messageCount} + 1`,
      ...(patch ?? {}),
    })
    .where(eq(conversations.id, conversationId));
}

/* --------------------------------- projects -------------------------------- */

export async function listProjects(userId: string, includeArchived = false) {
  const conditions = [eq(projects.userId, userId)];
  if (!includeArchived) conditions.push(eq(projects.archived, false));
  const rows = await db.select().from(projects).where(and(...conditions)).orderBy(desc(projects.updatedAt));
  const counts = await db
    .select({ projectId: conversations.projectId, count: sql<number>`count(*)::int` })
    .from(conversations)
    .where(eq(conversations.userId, userId))
    .groupBy(conversations.projectId);
  const countMap = new Map(counts.map((row) => [row.projectId, row.count]));
  return rows.map((row) => ({
    ...row,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
    conversationCount: countMap.get(row.id) ?? 0,
  }));
}

export async function getOwnedProject(userId: string, projectId: string) {
  const rows = await db
    .select()
    .from(projects)
    .where(and(eq(projects.id, projectId), eq(projects.userId, userId)))
    .limit(1);
  if (!rows[0]) throw new NotFoundError("Project not found.");
  return rows[0];
}

/* -------------------------------- documents ------------------------------- */

export async function listDocuments(userId: string, options: { projectId?: string | null; kind?: string } = {}) {
  const conditions = [eq(projectFiles.userId, userId)];
  if (options.projectId) conditions.push(eq(projectFiles.projectId, options.projectId));
  if (options.kind) conditions.push(eq(projectFiles.kind, options.kind));
  const rows = await db
    .select({
      id: projectFiles.id,
      name: projectFiles.name,
      mimeType: projectFiles.mimeType,
      sizeBytes: projectFiles.sizeBytes,
      kind: projectFiles.kind,
      status: projectFiles.status,
      textLength: projectFiles.textLength,
      projectId: projectFiles.projectId,
      conversationId: projectFiles.conversationId,
      meta: projectFiles.meta,
      extractionError: projectFiles.extractionError,
      createdAt: projectFiles.createdAt,
    })
    .from(projectFiles)
    .where(and(...conditions))
    .orderBy(desc(projectFiles.createdAt))
    .limit(200);
  return rows.map((row) => ({ ...row, createdAt: row.createdAt.toISOString() }));
}

export async function getOwnedDocument(userId: string, documentId: string) {
  const rows = await db
    .select()
    .from(projectFiles)
    .where(and(eq(projectFiles.id, documentId), eq(projectFiles.userId, userId)))
    .limit(1);
  if (!rows[0]) throw new NotFoundError("Document not found.");
  return rows[0];
}

export async function getOwnedDocuments(userId: string, documentIds: string[]) {
  if (!documentIds.length) return [];
  return db
    .select()
    .from(projectFiles)
    .where(and(eq(projectFiles.userId, userId), inArray(projectFiles.id, documentIds)));
}

/* ---------------------------------- images --------------------------------- */

export async function listImages(userId: string, limit = 60) {
  const rows = await db
    .select()
    .from(generatedImages)
    .where(eq(generatedImages.userId, userId))
    .orderBy(desc(generatedImages.createdAt))
    .limit(limit);
  return rows.map((row) => ({
    id: row.id,
    prompt: row.prompt,
    revisedPrompt: row.revisedPrompt,
    provider: row.provider,
    modelId: row.modelId,
    size: row.size,
    bytes: row.bytes,
    status: row.status,
    conversationId: row.conversationId,
    createdAt: row.createdAt.toISOString(),
    url: `/api/images/${row.id}`,
  }));
}

/* --------------------------------- account --------------------------------- */

export async function getUserById(userId: string) {
  const rows = await db.select().from(users).where(eq(users.id, userId)).limit(1);
  return rows[0] ?? null;
}

export async function getUserByEmail(email: string) {
  const rows = await db.select().from(users).where(eq(users.email, email.toLowerCase())).limit(1);
  return rows[0] ?? null;
}

export async function countMemories(userId: string) {
  const rows = await db
    .select({ count: sql<number>`count(*)::int` })
    .from(memories)
    .where(eq(memories.userId, userId));
  return rows[0]?.count ?? 0;
}

export async function statsForUser(userId: string) {
  const [convoCount, messageCount, memoryCount, projectCount, docCount] = await Promise.all([
    db.select({ c: sql<number>`count(*)::int` }).from(conversations).where(eq(conversations.userId, userId)).then((r) => r[0]?.c ?? 0),
    db.select({ c: sql<number>`count(*)::int` }).from(messages).where(eq(messages.userId, userId)).then((r) => r[0]?.c ?? 0),
    countMemories(userId),
    db.select({ c: sql<number>`count(*)::int` }).from(projects).where(eq(projects.userId, userId)).then((r) => r[0]?.c ?? 0),
    db.select({ c: sql<number>`count(*)::int` }).from(projectFiles).where(eq(projectFiles.userId, userId)).then((r) => r[0]?.c ?? 0),
  ]);
  return { conversations: convoCount, messages: messageCount, memories: memoryCount, projects: projectCount, documents: docCount };
}

/** Permanently removes every row owned by a user (account deletion). */
export async function deleteUserData(userId: string) {
  await db.delete(auditLogs).where(eq(auditLogs.userId, userId)).catch(() => undefined);
  await db.delete(messages).where(eq(messages.userId, userId));
  await db.delete(conversations).where(eq(conversations.userId, userId));
  await db.delete(memories).where(eq(memories.userId, userId));
  await db.delete(projectFiles).where(eq(projectFiles.userId, userId));
  await db.delete(projects).where(eq(projects.userId, userId));
  await db.delete(generatedImages).where(eq(generatedImages.userId, userId));
  await db.delete(subscriptions).where(eq(subscriptions.userId, userId));
  await db.delete(userSettings).where(eq(userSettings.userId, userId));
  await db.delete(profiles).where(eq(profiles.userId, userId));
  await db.delete(users).where(eq(users.id, userId));
}
