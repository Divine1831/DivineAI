import { ChatView } from "@/components/chat/chat-view";
import { getOwnedConversation } from "@/lib/data";
import { getSessionUser } from "@/lib/security/session";
import { notFound } from "next/navigation";

export const dynamic = "force-dynamic";

export default async function ConversationPage({ params }: { params: Promise<{ id: string }> }) {
  const ctx = await getSessionUser();
  const { id } = await params;
  if (!ctx) notFound();
  try {
    await getOwnedConversation(ctx.userId, id);
  } catch {
    notFound();
  }
  return <ChatView conversationId={id} />;
}
