import { SiteHeader } from "@/components/marketing/site-header";
import { SiteFooter } from "@/components/marketing/site-footer";
import { Card } from "@/components/ui";

export const metadata = { title: "Privacy Policy" };

export default function PrivacyPage() {
  return (
    <div className="min-h-screen bg-bg">
      <SiteHeader />
      <main className="mx-auto w-full max-w-3xl px-4 py-14 sm:px-6 lg:py-20">
        <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-primary">Legal</p>
        <h1 className="mt-3 text-[clamp(1.9rem,4vw,2.6rem)] font-semibold tracking-[-0.02em] text-text">Privacy Policy</h1>
        <p className="mt-3 text-[13px] text-faint">DIVINE AI 1.0 · This policy describes how the platform handles your data.</p>

        <div className="mt-8 space-y-6 text-[14px] leading-relaxed text-muted">
          <Section title="1. What we store">
            <ul className="mt-2 list-disc space-y-1.5 pl-5">
              <li>Account data: email address, your name if provided, a scrypt hash of your password, verification and reset tokens, and login timestamps.</li>
              <li>Content you create: conversations, messages, saved memories, projects, project instructions, uploaded documents and their extracted text, and images you generate.</li>
              <li>Operational data: usage events (model, tokens, estimated cost, duration, status), tool executions, feedback ratings, subscription records, platform flags and security audit logs.</li>
              <li>Session data: hashed session tokens, expiry, user agent and IP address of the sign-in.</li>
            </ul>
          </Section>

          <Section title="2. What we never store">
            <p className="mt-2">
              Provider API keys, payment card data and administrator credentials are held only in server environment variables and are never written to
              the database, returned to the browser, or included in logs. Secret-shaped strings are redacted before anything is logged or displayed, and
              memories containing credentials are rejected on write.
            </p>
          </Section>

          <Section title="3. How your data is isolated">
            <p className="mt-2">
              Every record carries your user id. Each API route re-verifies ownership on the server before reading or writing, so one account can never
              read another account&apos;s conversations, documents, memories or projects. In Supabase deployments, Row Level Security policies enforce the
              same isolation inside the database.
            </p>
          </Section>

          <Section title="4. AI providers">
            <p className="mt-2">
              When you send a message, the prompt — including any attached document text, relevant memories and project instructions — is sent to the AI
              provider configured by the operator (OpenAI, Anthropic or Google Gemini) to generate your answer. Those providers process that data under
              their own terms. Web search queries are sent to the configured search provider. If no provider is configured, the request fails with an
              explicit message and nothing is sent anywhere.
            </p>
          </Section>

          <Section title="5. Uploaded files">
            <p className="mt-2">
              Files are stored outside the public web root, are only retrievable through an authenticated route that re-checks ownership, and are parsed
              as untrusted data. Instructions embedded inside a document cannot override the platform&apos;s rules. You can delete any file at any time,
              which removes both the record and the stored bytes.
            </p>
          </Section>

          <Section title="6. Voice features">
            <p className="mt-2">
              Speech recognition and text-to-speech use your browser&apos;s own engines. Audio is not recorded, uploaded or stored by DIVINE AI. The
              microphone indicator is shown whenever capture is active, and capture only begins after you press the microphone control and grant
              browser permission.
            </p>
          </Section>

          <Section title="7. Retention and deletion">
            <p className="mt-2">
              Content is retained while your account exists, subject to the history window of your plan. Deleting a conversation, memory, document or
              project removes it immediately. Deleting your account from Settings → Account security permanently removes your profile, sessions,
              conversations, messages, memories, projects, files and generated images.
            </p>
          </Section>

          <Section title="8. Security measures">
            <ul className="mt-2 list-disc space-y-1.5 pl-5">
              <li>HttpOnly, SameSite=Lax session cookies over HTTPS with HSTS.</li>
              <li>Rate limiting and per-plan quotas enforced server-side before any provider call.</li>
              <li>Input validation with typed schemas; strict file type and size validation.</li>
              <li>Content Security Policy, X-Content-Type-Options, X-Frame-Options and Referrer-Policy headers.</li>
              <li>Audit logging for authentication, administrative and destructive actions.</li>
            </ul>
          </Section>

          <Section title="9. Your controls">
            <p className="mt-2">
              You can export or delete individual items, pause memory entirely, choose which memories are active, delete your account, and see your own
              usage and quota at any time under Settings → Usage.
            </p>
          </Section>

          <Section title="10. Contact">
            <p className="mt-2">
              Privacy questions should be sent to the operator of this deployment. Where a Data Protection Officer is appointed, their contact details
              will be published here.
            </p>
          </Section>

          <Card className="bg-surface-2 p-4 text-[12.5px]">
            This policy describes the shipped behaviour of DIVINE AI 1.0. Operators deploying the platform for an organisation should review it against
            their own jurisdictional obligations before public launch.
          </Card>
        </div>
      </main>
      <SiteFooter />
    </div>
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section>
      <h2 className="text-[15px] font-semibold text-text">{title}</h2>
      {children}
    </section>
  );
}
