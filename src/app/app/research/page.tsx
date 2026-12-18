import { ChatView } from "@/components/chat/chat-view";

export const dynamic = "force-dynamic";
export const metadata = { title: "AI Research" };

const SUGGESTIONS = [
  { title: "Market scan", prompt: "Research the current state of the EU AI Act compliance tooling market. Compare at least four vendors and cite sources with dates." },
  { title: "Technical documentation", prompt: "Find the official documentation for PostgreSQL logical replication and summarise the setup steps with citations." },
  { title: "Company research", prompt: "Research Anthropic: funding history, product lines and recent announcements. Cite each claim." },
  { title: "Trend analysis", prompt: "Research adoption trends for solid-state batteries in 2025-2026 and explain where sources disagree." },
];

export default function ResearchPage() {
  return (
    <ChatView
      presetMode="research"
      presetPersona="researcher"
      lockMode
      heading="AI Research Engine"
      subheading="DIVINE AI searches the web with a configured provider, evaluates the sources it actually retrieved, and answers with numbered citations. If search is unavailable or a claim cannot be verified, it says so instead of inventing sources."
      suggestions={SUGGESTIONS}
    />
  );
}
