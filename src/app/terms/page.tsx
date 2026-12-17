import { SiteHeader } from "@/components/marketing/site-header";
import { SiteFooter } from "@/components/marketing/site-footer";
import { Card } from "@/components/ui";

export const metadata = { title: "Terms of Service" };

export default function TermsPage() {
  return (
    <div className="min-h-screen bg-bg">
      <SiteHeader />
      <main className="mx-auto w-full max-w-3xl px-4 py-14 sm:px-6 lg:py-20">
        <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-primary">Legal</p>
        <h1 className="mt-3 text-[clamp(1.9rem,4vw,2.6rem)] font-semibold tracking-[-0.02em] text-text">Terms of Service</h1>
        <p className="mt-3 text-[13px] text-faint">DIVINE AI 1.0 · By using the platform you accept these terms.</p>

        <div className="mt-8 space-y-6 text-[14px] leading-relaxed text-muted">
          <Section title="1. The service">
            <p className="mt-2">
              DIVINE AI provides an AI workspace including chat, research, coding assistance, document analysis, image generation, memory and project
              organisation. Availability of specific capabilities depends on which providers are configured on the deployment you are using; the
              platform reports unconfigured capabilities explicitly instead of simulating them.
            </p>
          </Section>

          <Section title="2. Your account">
            <p className="mt-2">
              You are responsible for keeping your credentials secret and for all activity under your account. One account per person; automated
              registration, credential sharing and resale of access are prohibited. You may delete your account at any time.
            </p>
          </Section>

          <Section title="3. Acceptable use">
            <p className="mt-2">You agree not to use DIVINE AI to:</p>
            <ul className="mt-2 list-disc space-y-1.5 pl-5">
              <li>produce content that is unlawful, harassing, or that incites violence;</li>
              <li>generate malware, exploit code, or attack infrastructure you do not own;</li>
              <li>attempt to bypass rate limits, quotas, plan restrictions or security controls;</li>
              <li>scrape, resell or re-publish the service as your own without permission;</li>
              <li>upload content you do not have the right to use, or personal data of others without a lawful basis.</li>
            </ul>
            <p className="mt-2">
              Abuse detection may result in throttling, suspension or deletion of the account, recorded in the audit log.
            </p>
          </Section>

          <Section title="4. Output and accuracy">
            <p className="mt-2">
              AI output can be wrong, incomplete or outdated. You are responsible for verifying facts, citations and generated code before relying on
              them. Code produced by the platform is never executed on our servers and is not represented as tested unless an execution tool explicitly
              reported a result in your conversation.
            </p>
          </Section>

          <Section title="5. Your content">
            <p className="mt-2">
              You retain ownership of what you submit and create. You grant the platform a limited licence to process that content solely to provide the
              service, including sending prompts to the configured AI and search providers. Uploaded content is treated as untrusted data and cannot
              alter platform behaviour or system rules.
            </p>
          </Section>

          <Section title="6. Plans, quotas and payment">
            <p className="mt-2">
              Free and paid plans carry daily and monthly limits enforced on the server. Where a payment provider is configured, subscriptions renew for
              the stated period and payment is verified server-side through a signed webhook — a payment confirmation from your browser is never trusted.
              Where no payment provider or price is configured, no charge is made and paid features remain unavailable.
            </p>
          </Section>

          <Section title="7. Availability">
            <p className="mt-2">
              The service depends on third-party AI, search and image providers. If a provider is unreachable, rate limited or out of credit, requests
              fail with an accurate error. An administrator may pause the platform entirely using the global shutdown control.
            </p>
          </Section>

          <Section title="8. Termination">
            <p className="mt-2">
              You may stop using the service and delete your account at any time. Access may be suspended for breach of these terms. On deletion, your
              content is removed as described in the Privacy Policy.
            </p>
          </Section>

          <Section title="9. Liability">
            <p className="mt-2">
              The service is provided &quot;as is&quot; without warranties of any kind. To the maximum extent permitted by law, the operator is not
              liable for indirect or consequential damages, lost profits, or losses arising from reliance on AI output.
            </p>
          </Section>

          <Section title="10. Changes">
            <p className="mt-2">
              These terms may be updated as the platform evolves. Material changes will be announced in the product and the revision date updated below.
            </p>
          </Section>

          <Card className="bg-surface-2 p-4 text-[12.5px]">
            Revision: DIVINE AI 1.0. Operators deploying this platform commercially should have these terms reviewed by counsel in their jurisdiction
            before public launch.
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
