import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { db } from "@/db";
import { documentChunks, messages, projectFiles } from "@/db/schema";
import { createConversation, deleteConversation, getConversation, getMessageForUser, getMessagePage, listConversations, updateConversation } from "@/lib/data/conversations";
import { createProject, deleteProject, getProject, updateProject } from "@/lib/data/projects";
import { deleteFile, getFileForUser, listFiles, searchChunks, buildDocumentsBlock } from "@/lib/documents/store";
import { createMemory, deleteMemory, listMemories, retrieveRelevantMemories, updateMemory } from "@/lib/memory/store";
import { updateUserSettings } from "@/lib/settings/user-settings";
import { cleanup, makeUser } from "./helpers";

// Cross-user isolation: user B must never be able to see or change user A's data.
describe("cross-user data isolation", () => {
  let a: Awaited<ReturnType<typeof makeUser>>;
  let b: Awaited<ReturnType<typeof makeUser>>;
  let convId = "";
  let msgId = "";
  let memId = "";
  let projectId = "";
  let fileId = "";

  beforeAll(async () => {
    a = await makeUser("alice");
    b = await makeUser("bob");
    const conv = await createConversation(a.id, { title: "Alice private chat", mode: "smart", persona: "assistant" });
    convId = conv.id;
    const [m] = await db.insert(messages).values({ conversationId: conv.id, userId: a.id, role: "user", content: "alice secret kumquat" }).returning();
    msgId = m.id;
    memId = (await createMemory(a.id, { category: "preferences", content: "Alice prefers kumquat recipes" })).id;
    projectId = (await createProject(a.id, { name: "Alice project", instructions: "secret" })).id;
    const [f] = await db
      .insert(projectFiles)
      .values({ userId: a.id, name: "alice.txt", mimeType: "text/plain", kind: "document", sizeBytes: 10, storageKey: `${a.id}/00000000-0000-0000-0000-000000000000`, extractedText: "kumquat budget report", textChars: 21 })
      .returning();
    fileId = f.id;
    await db.insert(documentChunks).values({ fileId: f.id, userId: a.id, idx: 0, content: "The kumquat budget report is confidential" });
  });

  afterAll(async () => {
    await cleanup([a?.id, b?.id].filter(Boolean));
  });

  it("owner can read their own data (control)", async () => {
    expect(await getConversation(a.id, convId)).not.toBeNull();
    expect((await getMessagePage(a.id, convId)).messages).toHaveLength(1);
    expect(await getProject(a.id, projectId)).not.toBeNull();
    expect(await getFileForUser(a.id, fileId)).not.toBeNull();
    expect((await searchChunks(a.id, "kumquat report")).length).toBeGreaterThan(0);
  });

  it("conversations and messages are invisible to other users", async () => {
    expect(await getConversation(b.id, convId)).toBeNull();
    expect((await getMessagePage(b.id, convId)).messages).toHaveLength(0);
    expect(await getMessageForUser(b.id, msgId)).toBeNull();
    expect(await listConversations(b.id, { q: "kumquat" })).toHaveLength(0);
  });

  it("other users cannot modify or delete conversations", async () => {
    expect(await updateConversation(b.id, convId, { title: "pwned" })).toBeNull();
    expect(await deleteConversation(b.id, convId)).toBe(false);
    expect((await getConversation(a.id, convId))?.title).toBe("Alice private chat");
  });

  it("memories are per-user and never retrieved for another user", async () => {
    expect(await listMemories(b.id)).toHaveLength(0);
    expect(await updateMemory(b.id, memId, { content: "hacked memory" })).toBeNull();
    expect(await deleteMemory(b.id, memId)).toBe(false);
    expect(await retrieveRelevantMemories(b.id, "kumquat recipes", null)).toHaveLength(0);
    expect((await retrieveRelevantMemories(a.id, "kumquat recipes", null)).length).toBe(1);
  });

  it("memory respects the user's enable/disable switch", async () => {
    await updateUserSettings(a.id, { memoryEnabled: false });
    expect(await retrieveRelevantMemories(a.id, "kumquat recipes", null)).toHaveLength(0);
    await updateUserSettings(a.id, { memoryEnabled: true });
    expect((await retrieveRelevantMemories(a.id, "kumquat recipes", null)).length).toBe(1);
  });

  it("project memory does not leak into unrelated conversations", async () => {
    await createMemory(a.id, { category: "projects", content: "Zebrafish pipeline notes", projectId });
    expect(await retrieveRelevantMemories(a.id, "zebrafish pipeline", null)).toHaveLength(0);
    expect((await retrieveRelevantMemories(a.id, "zebrafish pipeline", projectId)).length).toBe(1);
  });

  it("projects are invisible and immutable to other users", async () => {
    expect(await getProject(b.id, projectId)).toBeNull();
    expect(await updateProject(b.id, projectId, { name: "pwned" })).toBeNull();
    expect(await deleteProject(b.id, projectId)).toBe(false);
  });

  it("documents, chunks and retrieval are scoped to the owner", async () => {
    expect(await getFileForUser(b.id, fileId)).toBeNull();
    expect(await listFiles(b.id)).toHaveLength(0);
    expect(await searchChunks(b.id, "kumquat report")).toHaveLength(0);
    expect((await buildDocumentsBlock(b.id, [fileId], "kumquat")).docs).toHaveLength(0);
    expect(await deleteFile(b.id, fileId)).toBe(false);
    expect(await getFileForUser(a.id, fileId)).not.toBeNull();
  });
});
