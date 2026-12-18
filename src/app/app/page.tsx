import { ChatView } from "@/components/chat/chat-view";
import { getSessionUser } from "@/lib/security/session";
import { PROMPT_SUGGESTIONS } from "@/lib/ai/prompts";

export const dynamic = "force-dynamic";

export default async function WorkspaceHomePage() {
  const ctx = await getSessionUser();
  const suggestions = PROMPT_SUGGESTIONS.map((item) => ({
    title: item.title,
    prompt: item.prompt,
    mode: item.mode,
    persona: item.persona,
  }));
  const name = ctx?.user.displayName ?? ctx?.user.name;

  return (
    <ChatView
      suggestions={suggestions}
      heading={name ? `Welcome back, ${name.split(" ")[0]}.` : "Meet Your New Intelligence."}
      subheading="One intelligent platform to think, learn, research, code, create, and accomplish more."
    />
  );
}
