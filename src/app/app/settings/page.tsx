"use client";

import { useCallback, useEffect, useState } from "react";
import { AlertTriangle, Check, CreditCard, Gauge, KeyRound, Sparkles, Trash2, UserCog } from "lucide-react";
import { Badge, Button, Card, CardHeader, Input, Meter, Modal, Select, Skeleton, Textarea, Toggle } from "@/components/ui";
import { VoiceSettingsPanel } from "@/components/voice";
import { useSession } from "@/hooks/useSession";
import { useTheme } from "@/hooks/useTheme";
import { useToast } from "@/components/toast";
import { cn, formatNumber, formatUsd } from "@/lib/utils";
import type { AiMode, PersonaId } from "@/lib/types";

interface PlanRow {
  id: string;
  name: string;
  tagline: string;
  features: string[];
  priceConfigured: boolean;
  amount: number | null;
  currency: string;
  limits: { dailyMessages: number; monthlyMessages: number; researchPerDay: number; imagesPerDay: number; maxProjects: number; historyDays: number | null; modes: string[] };
}
interface UsageRow {
  quota: { dailyUsed: number; dailyLimit: number; monthlyUsed: number; monthlyLimit: number; tokensThisMonth: number; estimatedCostThisMonth: number };
  byModel: { modelId: string; provider: string; requests: number; tokens: number; costLabel: string }[];
}

export default function SettingsPage() {
  const toast = useToast();
  const { user, refresh, signOut } = useSession();
  const { theme, setTheme } = useTheme();

  const [tab, setTab] = useState<"profile" | "ai" | "voice" | "usage" | "billing" | "danger">("profile");
  const [saving, setSaving] = useState(false);
  const [plans, setPlans] = useState<PlanRow[]>([]);
  const [payments, setPayments] = useState<{ configured: boolean; provider: string | null; note: string } | null>(null);
  const [usage, setUsage] = useState<UsageRow | null>(null);
  const [models, setModels] = useState<{ id: string; label: string; provider: string; advanced?: boolean; allowed?: boolean }[]>([]);
  const [modes, setModes] = useState<{ id: AiMode; label: string; blurb: string }[]>([]);
  const [personas, setPersonas] = useState<{ id: PersonaId; label: string; short: string }[]>([]);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [deletePassword, setDeletePassword] = useState("");
  const [deleting, setDeleting] = useState(false);
  const [passwords, setPasswords] = useState({ currentPassword: "", newPassword: "" });

  const [form, setForm] = useState({
    displayName: "",
    name: "",
    bio: "",
    occupation: "",
    defaultMode: "fast" as AiMode,
    defaultPersona: "assistant" as PersonaId,
    preferredModelId: "" as string,
    temperature: 0.7,
    streamResponses: true,
    autoTitle: true,
    memoryEnabled: true,
    voiceEnabled: false,
  });

  useEffect(() => {
    if (!user) return;
    setForm({
      displayName: user.displayName ?? "",
      name: user.name ?? "",
      bio: "",
      occupation: "",
      defaultMode: user.settings.defaultMode,
      defaultPersona: user.settings.defaultPersona,
      preferredModelId: user.settings.preferredModelId ?? "",
      temperature: user.settings.temperature,
      streamResponses: user.settings.streamResponses,
      autoTitle: user.settings.autoTitle,
      memoryEnabled: user.memoryEnabled,
      voiceEnabled: user.settings.voiceEnabled,
    });
  }, [user]);

  const loadAll = useCallback(async () => {
    const [modelsRes, subsRes, usageRes] = await Promise.allSettled([
      fetch("/api/models").then((r) => r.json()),
      fetch("/api/subscriptions").then((r) => r.json()),
      fetch("/api/usage").then((r) => r.json()),
    ]);
    if (modelsRes.status === "fulfilled") {
      const data = modelsRes.value as { models?: typeof models; modes?: typeof modes; personas?: typeof personas };
      setModels(data.models ?? []);
      setModes(data.modes ?? []);
      setPersonas(data.personas ?? []);
    }
    if (subsRes.status === "fulfilled") {
      const data = subsRes.value as { plans?: PlanRow[]; payments?: typeof payments };
      setPlans(data.plans ?? []);
      setPayments(data.payments ?? null);
    }
    if (usageRes.status === "fulfilled") setUsage(usageRes.value as UsageRow);
  }, []);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  const save = async () => {
    setSaving(true);
    try {
      const response = await fetch("/api/settings", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          displayName: form.displayName || undefined,
          name: form.name || undefined,
          defaultMode: form.defaultMode,
          defaultPersona: form.defaultPersona,
          preferredModelId: form.preferredModelId || null,
          temperature: form.temperature,
          streamResponses: form.streamResponses,
          autoTitle: form.autoTitle,
          memoryEnabled: form.memoryEnabled,
          voiceEnabled: form.voiceEnabled,
          theme,
        }),
      });
      const data = (await response.json()) as { ok: boolean; error?: string };
      if (!response.ok) throw new Error(data.error ?? "Could not save settings.");
      await refresh();
      toast.success("Settings saved");
    } catch (error) {
      toast.error("Could not save settings", error instanceof Error ? error.message : undefined);
    } finally {
      setSaving(false);
    }
  };

  const changePassword = async () => {
    try {
      const response = await fetch("/api/auth", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "change-password", ...passwords }),
      });
      const data = (await response.json()) as { ok: boolean; error?: string };
      if (!response.ok) throw new Error(data.error ?? "Could not change password.");
      setPasswords({ currentPassword: "", newPassword: "" });
      toast.success("Password updated");
    } catch (error) {
      toast.error("Password change failed", error instanceof Error ? error.message : undefined);
    }
  };

  const checkout = async (planId: string) => {
    try {
      const response = await fetch("/api/subscriptions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "checkout", plan: planId }),
      });
      const data = (await response.json()) as { ok: boolean; error?: string; authorizationUrl?: string };
      if (!response.ok || !data.authorizationUrl) throw new Error(data.error ?? "Checkout could not be started.");
      window.location.assign(data.authorizationUrl);
    } catch (error) {
      toast.error("Checkout unavailable", error instanceof Error ? error.message : undefined);
    }
  };

  const deleteAccount = async () => {
    setDeleting(true);
    try {
      const response = await fetch("/api/auth", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "delete-account", password: deletePassword }),
      });
      const data = (await response.json()) as { ok: boolean; error?: string };
      if (!response.ok) throw new Error(data.error ?? "Could not delete account.");
      toast.success("Account deleted");
      await signOut();
      window.location.assign("/");
    } catch (error) {
      toast.error("Deletion failed", error instanceof Error ? error.message : undefined);
      setDeleting(false);
    }
  };

  const TABS = [
    { id: "profile", label: "Profile", icon: UserCog },
    { id: "ai", label: "AI preferences", icon: Sparkles },
    { id: "voice", label: "Voice", icon: Gauge },
    { id: "usage", label: "Usage", icon: Gauge },
    { id: "billing", label: "Plan & billing", icon: CreditCard },
    { id: "danger", label: "Account security", icon: KeyRound },
  ] as const;

  return (
    <div className="min-h-0 flex-1 overflow-y-auto">
      <div className="mx-auto w-full max-w-5xl px-4 py-6 sm:px-6">
        <header className="mb-6">
          <h1 className="text-2xl font-semibold tracking-tight text-text">Settings</h1>
          <p className="mt-1.5 text-sm text-muted">
            Signed in as <span className="font-medium text-text">{user?.email}</span>
            {user?.emailVerified ? null : <Badge tone="warning" className="ml-2">email not verified</Badge>}
          </p>
        </header>

        <div className="grid gap-6 lg:grid-cols-[210px_1fr]">
          <nav className="flex gap-1 overflow-x-auto lg:flex-col" aria-label="Settings sections">
            {TABS.map((item) => {
              const Icon = item.icon;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setTab(item.id)}
                  aria-current={tab === item.id}
                  className={cn(
                    "flex shrink-0 items-center gap-2 rounded-lg px-3 py-2 text-[13px] font-medium transition lg:w-full",
                    tab === item.id ? "bg-primary-soft text-text" : "text-muted hover:bg-surface-3/60 hover:text-text",
                  )}
                >
                  <Icon className={cn("size-4", tab === item.id ? "text-primary" : "text-faint")} aria-hidden />
                  {item.label}
                </button>
              );
            })}
          </nav>

          <div className="min-w-0 space-y-4">
            {tab === "profile" ? (
              <Card>
                <CardHeader title="Profile" description="How you appear in the workspace." />
                <div className="space-y-4 p-5">
                  <div className="grid gap-4 sm:grid-cols-2">
                    <label className="block">
                      <span className="mb-1.5 block text-xs font-medium text-muted">Display name</span>
                      <Input value={form.displayName} onChange={(event) => setForm({ ...form, displayName: event.target.value })} maxLength={120} />
                    </label>
                    <label className="block">
                      <span className="mb-1.5 block text-xs font-medium text-muted">Full name</span>
                      <Input value={form.name} onChange={(event) => setForm({ ...form, name: event.target.value })} maxLength={120} />
                    </label>
                  </div>
                  <div>
                    <span className="mb-1.5 block text-xs font-medium text-muted">Appearance</span>
                    <div className="flex gap-2">
                      {(["dark", "light"] as const).map((option) => (
                        <button
                          key={option}
                          type="button"
                          onClick={() => setTheme(option)}
                          className={cn(
                            "flex-1 rounded-xl border px-3 py-2.5 text-left text-[13px] transition",
                            theme === option ? "border-primary bg-primary-soft text-text" : "border-border bg-surface-2 text-muted hover:border-border-strong",
                          )}
                          aria-pressed={theme === option}
                        >
                          <span className="block font-medium capitalize">{option} mode</span>
                          <span className="mt-0.5 block text-[11px] text-faint">{option === "dark" ? "Deep navy workspace" : "Bright daylight workspace"}</span>
                        </button>
                      ))}
                    </div>
                  </div>
                  {!user?.emailVerified ? (
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={async () => {
                        try {
                          const response = await fetch("/api/auth", {
                            method: "POST",
                            headers: { "Content-Type": "application/json" },
                            body: JSON.stringify({ action: "resend-verification" }),
                          });
                          const data = (await response.json()) as { message?: string };
                          toast.info(data.message ?? "Verification requested");
                        } catch {
                          toast.error("Could not resend verification");
                        }
                      }}
                    >
                      Resend verification email
                    </Button>
                  ) : null}
                  <div className="flex justify-end border-t border-border pt-4">
                    <Button size="sm" loading={saving} onClick={() => void save()}>
                      Save changes
                    </Button>
                  </div>
                </div>
              </Card>
            ) : null}

            {tab === "ai" ? (
              <Card>
                <CardHeader title="AI preferences" description="Defaults applied to every new conversation." />
                <div className="space-y-4 p-5">
                  <div className="grid gap-4 sm:grid-cols-2">
                    <label className="block">
                      <span className="mb-1.5 block text-xs font-medium text-muted">Default mode</span>
                      <Select value={form.defaultMode} onChange={(event) => setForm({ ...form, defaultMode: event.target.value as AiMode })}>
                        {modes.map((mode) => (
                          <option key={mode.id} value={mode.id}>
                            {mode.label} — {mode.blurb}
                          </option>
                        ))}
                      </Select>
                    </label>
                    <label className="block">
                      <span className="mb-1.5 block text-xs font-medium text-muted">Default working style</span>
                      <Select value={form.defaultPersona} onChange={(event) => setForm({ ...form, defaultPersona: event.target.value as PersonaId })}>
                        {personas.map((persona) => (
                          <option key={persona.id} value={persona.id}>
                            {persona.label}
                          </option>
                        ))}
                      </Select>
                    </label>
                  </div>
                  <label className="block">
                    <span className="mb-1.5 block text-xs font-medium text-muted">Preferred model</span>
                    <Select value={form.preferredModelId} onChange={(event) => setForm({ ...form, preferredModelId: event.target.value })}>
                      <option value="">Router decides (best configured model for the mode)</option>
                      {models.map((model) => (
                        <option key={model.id} value={model.id} disabled={model.allowed === false}>
                          {model.id} · {model.provider}
                          {model.allowed === false ? " (paid plan)" : ""}
                        </option>
                      ))}
                    </Select>
                    {models.length === 0 ? (
                      <span className="mt-1.5 block text-xs text-warning">
                        No provider is configured on this server yet, so no models are available.
                      </span>
                    ) : null}
                  </label>
                  <label className="block">
                    <span className="mb-1.5 flex items-center justify-between text-xs font-medium text-muted">
                      Temperature <span className="tabular-nums text-text">{form.temperature.toFixed(2)}</span>
                    </span>
                    <input
                      type="range"
                      min={0}
                      max={2}
                      step={0.05}
                      value={form.temperature}
                      onChange={(event) => setForm({ ...form, temperature: Number(event.target.value) })}
                      className="w-full accent-[var(--primary)]"
                      aria-label="Sampling temperature"
                    />
                    <span className="mt-1 block text-[11px] text-faint">Lower is more deterministic (coding, research); higher is more creative.</span>
                  </label>
                  <div className="divide-y divide-border">
                    <Toggle checked={form.streamResponses} onChange={(value) => setForm({ ...form, streamResponses: value })} label="Stream responses" description="Show tokens as they are generated." />
                    <Toggle checked={form.autoTitle} onChange={(value) => setForm({ ...form, autoTitle: value })} label="Automatic conversation titles" description="Generate a short title after your first message." />
                    <Toggle checked={form.memoryEnabled} onChange={(value) => setForm({ ...form, memoryEnabled: value })} label="Personal memory" description="Allow relevant saved memories into context. Manage entries under Memory." />
                  </div>
                  <div className="flex justify-end border-t border-border pt-4">
                    <Button size="sm" loading={saving} onClick={() => void save()}>
                      Save preferences
                    </Button>
                  </div>
                </div>
              </Card>
            ) : null}

            {tab === "voice" ? (
              <Card>
                <CardHeader title="Voice AI" description="Dictation and read-aloud run entirely in your browser." />
                <div className="p-5">
                  <VoiceSettingsPanel
                    enabled={form.voiceEnabled}
                    onEnabledChange={(value) => setForm({ ...form, voiceEnabled: value })}
                    onVoiceChange={() => undefined}
                    onRateChange={() => undefined}
                  />
                  <div className="mt-4 flex justify-end border-t border-border pt-4">
                    <Button size="sm" loading={saving} onClick={() => void save()}>
                      Save voice settings
                    </Button>
                  </div>
                </div>
              </Card>
            ) : null}

            {tab === "usage" ? (
              <Card>
                <CardHeader title="Usage & limits" description="Computed server-side from your real request history." />
                <div className="space-y-5 p-5">
                  {!usage ? (
                    <div className="space-y-3">
                      <Skeleton className="h-4 w-40" />
                      <Skeleton className="h-2 w-full" />
                      <Skeleton className="h-2 w-2/3" />
                    </div>
                  ) : (
                    <>
                      <div className="grid gap-4 sm:grid-cols-2">
                        <Meter label="Messages today" value={usage.quota.dailyUsed} max={usage.quota.dailyLimit} />
                        <Meter label="Messages this month" value={usage.quota.monthlyUsed} max={usage.quota.monthlyLimit} tone="accent" />
                      </div>
                      <div className="grid gap-3 sm:grid-cols-2">
                        <Card className="bg-surface-2 p-3.5">
                          <p className="text-[11px] uppercase tracking-wider text-faint">Tokens this month</p>
                          <p className="mt-1 text-lg font-semibold tabular-nums text-text">{formatNumber(usage.quota.tokensThisMonth)}</p>
                        </Card>
                        <Card className="bg-surface-2 p-3.5">
                          <p className="text-[11px] uppercase tracking-wider text-faint">Estimated provider cost</p>
                          <p className="mt-1 text-lg font-semibold tabular-nums text-text">{formatUsd(usage.quota.estimatedCostThisMonth)}</p>
                          <p className="mt-0.5 text-[11px] text-faint">Estimate from published per-token rates; not a charge.</p>
                        </Card>
                      </div>
                      <div>
                        <h3 className="mb-2 text-xs font-semibold uppercase tracking-wider text-faint">By model</h3>
                        {usage.byModel.length === 0 ? (
                          <p className="text-xs text-muted">No requests recorded yet.</p>
                        ) : (
                          <ul className="divide-y divide-border rounded-xl border border-border">
                            {usage.byModel.map((row) => (
                              <li key={`${row.provider}-${row.modelId}`} className="flex items-center justify-between gap-3 px-3 py-2 text-xs">
                                <span className="min-w-0 truncate text-text">{row.modelId}</span>
                                <span className="shrink-0 text-faint">
                                  {row.provider} · {row.requests} req · {formatNumber(row.tokens)} tok · {row.costLabel}
                                </span>
                              </li>
                            ))}
                          </ul>
                        )}
                      </div>
                    </>
                  )}
                </div>
              </Card>
            ) : null}

            {tab === "billing" ? (
              <div className="space-y-4">
                {payments && !payments.configured ? (
                  <Card className="flex items-start gap-3 border-warning/35 bg-warning/6 p-4">
                    <AlertTriangle className="mt-0.5 size-4 shrink-0 text-warning" aria-hidden />
                    <p className="text-xs leading-relaxed text-muted">{payments.note}</p>
                  </Card>
                ) : null}
                <div className="grid gap-3 sm:grid-cols-2">
                  {plans.map((plan) => {
                    const current = plan.id === user?.plan;
                    return (
                      <Card key={plan.id} className={cn("flex flex-col p-4", current && "border-primary/60")}>
                        <div className="flex items-center justify-between gap-2">
                          <h3 className="text-sm font-semibold text-text">{plan.name}</h3>
                          {current ? <Badge tone="primary">current plan</Badge> : null}
                        </div>
                        <p className="mt-1 text-xs text-muted">{plan.tagline}</p>
                        <p className="mt-3 text-lg font-semibold text-text">
                          {plan.id === "free"
                            ? "Free"
                            : plan.priceConfigured
                              ? `${(plan.amount! / 100).toFixed(2)} ${plan.currency}`
                              : "Price not configured"}
                        </p>
                        <ul className="mt-3 flex-1 space-y-1.5">
                          {plan.features.map((feature) => (
                            <li key={feature} className="flex gap-2 text-[12px] leading-relaxed text-muted">
                              <Check className="mt-0.5 size-3 shrink-0 text-success" aria-hidden />
                              {feature}
                            </li>
                          ))}
                        </ul>
                        {!current ? (
                          <Button
                            className="mt-4"
                            size="sm"
                            variant={plan.id === "pro" ? "primary" : "outline"}
                            disabled={plan.id === "free" || !plan.priceConfigured}
                            onClick={() => void checkout(plan.id)}
                          >
                            {plan.id === "free" ? "Downgrade via support" : plan.priceConfigured ? `Upgrade to ${plan.name}` : "Unavailable"}
                          </Button>
                        ) : null}
                      </Card>
                    );
                  })}
                </div>
              </div>
            ) : null}

            {tab === "danger" ? (
              <div className="space-y-4">
                <Card>
                  <CardHeader title="Change password" description="You will be signed out of all other sessions." />
                  <div className="grid gap-3 p-5 sm:grid-cols-2">
                    <label className="block">
                      <span className="mb-1.5 block text-xs font-medium text-muted">Current password</span>
                      <Input type="password" value={passwords.currentPassword} onChange={(event) => setPasswords({ ...passwords, currentPassword: event.target.value })} autoComplete="current-password" />
                    </label>
                    <label className="block">
                      <span className="mb-1.5 block text-xs font-medium text-muted">New password</span>
                      <Input type="password" value={passwords.newPassword} onChange={(event) => setPasswords({ ...passwords, newPassword: event.target.value })} autoComplete="new-password" />
                    </label>
                    <div className="sm:col-span-2 flex justify-end">
                      <Button size="sm" disabled={!passwords.currentPassword || passwords.newPassword.length < 8} onClick={() => void changePassword()}>
                        Update password
                      </Button>
                    </div>
                  </div>
                </Card>

                <Card className="border-danger/35">
                  <CardHeader title="Delete account" description="Permanently removes your profile, conversations, messages, memories, projects, documents and generated images." icon={<Trash2 className="size-4 text-danger" />} />
                  <div className="p-5">
                    <Button variant="danger" size="sm" onClick={() => setDeleteOpen(true)}>
                      Delete my account
                    </Button>
                  </div>
                </Card>
              </div>
            ) : null}
          </div>
        </div>
      </div>

      <Modal
        open={deleteOpen}
        onClose={() => setDeleteOpen(false)}
        title="Delete your account permanently?"
        description="This cannot be undone. Confirm with your password."
        footer={
          <>
            <Button variant="ghost" size="sm" onClick={() => setDeleteOpen(false)}>
              Cancel
            </Button>
            <Button variant="danger" size="sm" loading={deleting} disabled={!deletePassword} onClick={() => void deleteAccount()}>
              Delete everything
            </Button>
          </>
        }
      >
        <Input type="password" value={deletePassword} onChange={(event) => setDeletePassword(event.target.value)} placeholder="Your current password" autoComplete="current-password" aria-label="Confirm password" />
        <Textarea className="mt-3" readOnly rows={4} value={"What gets deleted:\n• Profile, settings and sessions\n• All conversations and messages\n• Memories, projects and project files\n• Uploaded documents and generated images"} />
      </Modal>
    </div>
  );
}
