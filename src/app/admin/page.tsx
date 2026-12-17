"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import {
  Activity,
  AlertTriangle,
  ArrowLeft,
  BarChart3,
  CheckCircle2,
  CreditCard,
  Gauge,
  LogOut,
  Power,
  RefreshCw,
  Shield,
  ShieldAlert,
  Users,
  XCircle,
} from "lucide-react";
import { Badge, Button, Card, CardHeader, EmptyState, Input, Meter, Skeleton, Toggle } from "@/components/ui";
import { Logo } from "@/components/brand";
import { useToast } from "@/components/toast";
import { cn, formatNumber, formatRelativeTime, formatUsd } from "@/lib/utils";

interface AdminData {
  totals: { users: number; newUsers: number; activeUsers7d: number; conversations: number; messages: number; images: number; requests: number; tokens: number; cost: number; errors: number };
  byProvider: { provider: string; modelId: string; requests: number; tokens: number; cost: number; errors: number }[];
  daily: { day: string; requests: number; tokens: number; cost: number }[];
  plans: { plan: string; users: number }[];
  users: { id: string; email: string; name: string | null; role: string; status: string; emailVerified: boolean; plan: string; lastLoginAt: string | null; createdAt: string; requests: number; tokens: number; cost: number }[];
  errors: { id: string; userId: string; kind: string; provider: string | null; modelId: string | null; errorMessage: string | null; createdAt: string }[];
  audit: { id: string; userId: string | null; action: string; entity: string | null; ipAddress: string | null; createdAt: string }[];
  providerHealth: { chat: Record<string, boolean>; webSearch: boolean; imageGeneration: boolean; payments: boolean; email: boolean; supabase: boolean; missing: string[] };
  models: { id: string; provider: string; label: string; configured: boolean }[];
  flags: Record<string, unknown>;
}

export default function AdminPage() {
  const toast = useToast();
  const [data, setData] = useState<AdminData | null>(null);
  const [state, setState] = useState<"loading" | "auth" | "ready" | "unconfigured">("loading");
  const [credentials, setCredentials] = useState({ username: "", password: "" });
  const [busy, setBusy] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [authMessage, setAuthMessage] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const response = await fetch("/api/admin");
      if (response.status === 403 || response.status === 401) {
        setState("auth");
        return;
      }
      const payload = (await response.json()) as { ok: boolean; error?: string; code?: string } & AdminData;
      if (!response.ok || !payload.ok) {
        if (payload.code === "admin_not_configured") setState("unconfigured");
        else throw new Error(payload.error ?? "Could not load the dashboard.");
        return;
      }
      setData(payload);
      setState("ready");
    } catch (error) {
      toast.error("Dashboard unavailable", error instanceof Error ? error.message : undefined);
      setState("auth");
    }
  }, [toast]);

  useEffect(() => {
    void load();
  }, [load]);

  const login = async (event: React.FormEvent) => {
    event.preventDefault();
    setBusy(true);
    setAuthError(null);
    setAuthMessage(null);
    try {
      const response = await fetch("/api/admin", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "login", ...credentials }),
      });
      const payload = (await response.json()) as { ok: boolean; error?: string };
      if (!response.ok) throw new Error(payload.error ?? "Login failed.");
      setPassword("");
      await load();
      toast.success("Administrator session started");
    } catch (error) {
      const message = error instanceof Error ? error.message : "Login failed.";
      setAuthError(message);
      if (message.includes("not configured")) setState("unconfigured");
    } finally {
      setBusy(false);
    }
  };

  const act = async (action: string, body: Record<string, unknown>) => {
    try {
      const response = await fetch("/api/admin", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action, ...body }),
      });
      const payload = (await response.json()) as { ok: boolean; error?: string };
      if (!response.ok) throw new Error(payload.error ?? "Action failed.");
      await load();
      toast.success("Change applied");
    } catch (error) {
      toast.error("Action failed", error instanceof Error ? error.message : undefined);
    }
  };

  function setPassword(value: string) {
    setCredentials((current) => ({ ...current, password: value }));
  }

  if (state === "loading") {
    return (
      <div className="mx-auto w-full max-w-5xl space-y-4 px-4 py-10">
        <Skeleton className="h-8 w-56" />
        <div className="grid gap-3 sm:grid-cols-4">
          {[0, 1, 2, 3].map((index) => (
            <Skeleton key={index} className="h-24" />
          ))}
        </div>
        <Skeleton className="h-64" />
      </div>
    );
  }

  if (state === "auth" || state === "unconfigured") {
    return (
      <div className="surface-gradient flex min-h-[100dvh] items-center justify-center px-4 py-12">
        <Card className="w-full max-w-md p-6">
          <div className="mb-5 flex items-center gap-2.5">
            <Logo size={30} />
            <div>
              <p className="text-[15px] font-semibold tracking-[0.14em] text-text">DIVINE AI</p>
              <p className="text-[11px] uppercase tracking-[0.16em] text-faint">Administration</p>
            </div>
          </div>

          {state === "unconfigured" ? (
            <div className="rounded-xl border border-warning/35 bg-warning/8 p-4 text-xs leading-relaxed text-warning">
              <p className="flex items-center gap-2 font-semibold">
                <ShieldAlert className="size-4" aria-hidden /> Administrator login is not configured
              </p>
              <p className="mt-2 text-muted">
                Set <code className="rounded bg-surface-3 px-1 py-0.5 font-mono">ADMIN_USERNAME</code>,{" "}
                <code className="rounded bg-surface-3 px-1 py-0.5 font-mono">ADMIN_PASSWORD</code> and{" "}
                <code className="rounded bg-surface-3 px-1 py-0.5 font-mono">ADMIN_SESSION_SECRET</code> in the server environment and restart, or sign
                in with a user account whose role is <span className="font-mono">admin</span> (add your email to{" "}
                <code className="rounded bg-surface-3 px-1 py-0.5 font-mono">ADMIN_EMAILS</code> before registering).
              </p>
            </div>
          ) : (
            <form onSubmit={(event) => void login(event)} className="space-y-3.5">
              <h1 className="text-lg font-semibold text-text">Administrator sign in</h1>
              <p className="text-[13px] leading-relaxed text-muted">
                Access is verified on the server and rate limited. Credentials are never exposed to client JavaScript.
              </p>
              {authError ? (
                <p className="rounded-xl border border-danger/35 bg-danger/8 p-3 text-xs text-danger" role="alert">
                  {authError}
                </p>
              ) : null}
              {authMessage ? <p className="text-xs text-success">{authMessage}</p> : null}
              <label className="block">
                <span className="mb-1.5 block text-xs font-medium text-muted">Username</span>
                <Input value={credentials.username} onChange={(event) => setCredentials({ ...credentials, username: event.target.value })} autoComplete="username" required />
              </label>
              <label className="block">
                <span className="mb-1.5 block text-xs font-medium text-muted">Password</span>
                <Input type="password" value={credentials.password} onChange={(event) => setPassword(event.target.value)} autoComplete="current-password" required />
              </label>
              <Button type="submit" className="w-full" loading={busy} icon={<Shield className="size-4" />}>
                Sign in
              </Button>
              <Link href="/" className="flex items-center justify-center gap-1.5 pt-1 text-xs text-muted transition hover:text-text">
                <ArrowLeft className="size-3.5" aria-hidden /> Back to site
              </Link>
            </form>
          )}
        </Card>
      </div>
    );
  }

  if (!data) return null;
  const { totals, providerHealth, flags } = data;
  const peak = Math.max(1, ...data.daily.map((day) => day.requests));

  return (
    <div className="min-h-[100dvh] bg-bg pb-16">
      <header className="sticky top-0 z-30 border-b border-border glass">
        <div className="mx-auto flex w-full max-w-6xl flex-wrap items-center gap-3 px-4 py-3 sm:px-6">
          <Logo size={28} />
          <div className="mr-auto">
            <h1 className="text-sm font-semibold text-text">Administration</h1>
            <p className="text-[11px] text-faint">DIVINE AI 1.0 · live operational data</p>
          </div>
          <Badge tone={providerHealth.chat.anyConfigured ? "success" : "warning"}>
            {providerHealth.chat.anyConfigured ? "providers online" : "no chat provider"}
          </Badge>
          <Button variant="outline" size="sm" onClick={() => void load()} icon={<RefreshCw className="size-3.5" />}>
            Refresh
          </Button>
          <Button variant="ghost" size="sm" onClick={() => void act("logout", {})} icon={<LogOut className="size-3.5" />}>
            Sign out
          </Button>
        </div>
      </header>

      <main className="mx-auto w-full max-w-6xl space-y-6 px-4 py-6 sm:px-6">
        {flags.global_shutdown === true ? (
          <Card className="flex items-start gap-3 border-danger/40 bg-danger/8 p-4">
            <Power className="mt-0.5 size-4 shrink-0 text-danger" aria-hidden />
            <div className="text-xs leading-relaxed text-danger">
              <p className="font-semibold">Global shutdown is active</p>
              <p className="mt-1 text-muted">All AI requests are refused with the shutdown message until you turn this off below.</p>
            </div>
          </Card>
        ) : null}

        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <Kpi icon={Users} label="Registered users" value={formatNumber(totals.users)} hint={`${totals.newUsers} new in range · ${totals.activeUsers7d} active in 7 days`} />
          <Kpi icon={Activity} label="Conversations" value={formatNumber(totals.conversations)} hint={`${formatNumber(totals.messages)} messages · ${totals.images} images`} />
          <Kpi icon={Gauge} label="Provider requests" value={formatNumber(totals.requests)} hint={`${formatNumber(totals.tokens)} tokens`} />
          <Kpi icon={CreditCard} label="Estimated cost" value={formatUsd(totals.cost)} hint={`${totals.errors} failed requests`} tone={totals.errors > 0 ? "warning" : "default"} />
        </div>

        <div className="grid gap-4 lg:grid-cols-[1.4fr_1fr]">
          <Card>
            <CardHeader title="Requests per day" description="From the usage_events ledger (estimated cost uses published per-token rates)." icon={<BarChart3 className="size-4" />} />
            <div className="p-5">
              {data.daily.length === 0 ? (
                <EmptyState icon={<BarChart3 className="size-5" />} title="No usage recorded yet" description="Requests appear here as soon as users chat, research or generate images." />
              ) : (
                <>
                  <div className="flex h-32 items-end gap-1">
                    {data.daily.slice(-30).map((day) => (
                      <div key={day.day} className="group relative flex-1" title={`${day.day}: ${day.requests} requests`}>
                        <div className="w-full rounded-t bg-gradient-to-t from-primary/50 to-accent/80 transition group-hover:from-primary group-hover:to-accent" style={{ height: `${Math.max(4, (day.requests / peak) * 128)}px` }} />
                      </div>
                    ))}
                  </div>
                  <div className="mt-2 flex justify-between text-[10px] text-faint">
                    <span>{data.daily[0]?.day}</span>
                    <span>{data.daily[data.daily.length - 1]?.day}</span>
                  </div>
                </>
              )}
            </div>
          </Card>

          <Card>
            <CardHeader title="Provider health" description="What this deployment can actually serve." icon={<Shield className="size-4" />} />
            <div className="space-y-2.5 p-5">
              <HealthRow label="OpenAI" ok={Boolean(providerHealth.chat.openai)} />
              <HealthRow label="Anthropic" ok={Boolean(providerHealth.chat.anthropic)} />
              <HealthRow label="Google Gemini" ok={Boolean(providerHealth.chat.gemini)} />
              <HealthRow label="Web search" ok={providerHealth.webSearch} />
              <HealthRow label="Image generation" ok={providerHealth.imageGeneration} />
              <HealthRow label="Payments (Paystack)" ok={providerHealth.payments} />
              <HealthRow label="Email delivery" ok={providerHealth.email} />
              <HealthRow label="Supabase" ok={providerHealth.supabase} />
              {providerHealth.missing.length ? (
                <p className="rounded-lg border border-warning/30 bg-warning/8 p-2.5 text-[11px] leading-relaxed text-warning">
                  Missing configuration: {providerHealth.missing.join(", ")}
                </p>
              ) : null}
              {data.models.length ? (
                <div className="pt-1">
                  <p className="mb-1.5 text-[11px] font-semibold uppercase tracking-wider text-faint">Registered models</p>
                  <ul className="space-y-1">
                    {data.models.map((model) => (
                      <li key={model.id} className="flex items-center justify-between gap-2 text-[11px]">
                        <span className="truncate font-mono text-text">{model.id}</span>
                        <span className="shrink-0 text-faint">{model.provider}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              ) : null}
            </div>
          </Card>
        </div>

        <Card>
          <CardHeader title="Feature controls" description="Changes take effect immediately for every user." icon={<Power className="size-4" />} />
          <div className="divide-y divide-border px-5">
            <Toggle
              checked={Boolean(flags.global_shutdown)}
              onChange={(value) => void act("set-flag", { key: "global_shutdown", value })}
              label="Global emergency shutdown"
              description="Refuse all AI requests platform-wide. Use during incidents or runaway cost."
            />
            <Toggle
              checked={flags.allow_signups !== false}
              onChange={(value) => void act("set-flag", { key: "allow_signups", value })}
              label="Allow new registrations"
              description="Turn off to close signups without affecting existing accounts."
            />
            {["feature_research", "feature_images", "feature_documents", "feature_voice"].map((key) => (
              <Toggle
                key={key}
                checked={flags[key] !== false}
                onChange={(value) => void act("set-flag", { key, value })}
                label={key.replace("feature_", "").replace(/^./, (c) => c.toUpperCase())}
                description={`Gate the ${key.replace("feature_", "")} workspace for all users.`}
              />
            ))}
            <div className="py-3">
              <label className="block text-sm font-medium text-text" htmlFor="shutdown-message">
                Shutdown message
              </label>
              <div className="mt-2 flex gap-2">
                <Input
                  id="shutdown-message"
                  defaultValue={String(flags.shutdown_message ?? "")}
                  onBlur={(event) => {
                    if (event.target.value !== String(flags.shutdown_message ?? "")) {
                      void act("set-flag", { key: "shutdown_message", value: event.target.value });
                    }
                  }}
                />
              </div>
              <label className="mt-3 block text-sm font-medium text-text" htmlFor="rpm">
                Requests per minute per user
              </label>
              <Input
                id="rpm"
                type="number"
                min={1}
                max={600}
                defaultValue={Number(flags.max_requests_per_minute ?? 60)}
                className="mt-2 max-w-40"
                onBlur={(event) => {
                  const value = Number(event.target.value);
                  if (value > 0 && value !== Number(flags.max_requests_per_minute ?? 60)) {
                    void act("set-flag", { key: "max_requests_per_minute", value });
                  }
                }}
              />
            </div>
          </div>
        </Card>

        <Card>
          <CardHeader title="Usage by model" description="Requests, tokens, estimated cost and failures." icon={<Gauge className="size-4" />} />
          <div className="overflow-x-auto p-5">
            {data.byProvider.length === 0 ? (
              <p className="text-xs text-muted">No provider usage recorded in this range.</p>
            ) : (
              <table className="w-full min-w-[560px] border-collapse text-left text-[12.5px]">
                <thead className="text-[11px] uppercase tracking-wider text-faint">
                  <tr>
                    <th className="pb-2 font-medium">Model</th>
                    <th className="pb-2 font-medium">Provider</th>
                    <th className="pb-2 font-medium">Requests</th>
                    <th className="pb-2 font-medium">Tokens</th>
                    <th className="pb-2 font-medium">Est. cost</th>
                    <th className="pb-2 font-medium">Errors</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {data.byProvider.map((row) => (
                    <tr key={`${row.provider}-${row.modelId}`}>
                      <td className="py-2 font-mono text-[11.5px] text-text">{row.modelId}</td>
                      <td className="py-2 text-muted">{row.provider}</td>
                      <td className="py-2 tabular-nums text-muted">{formatNumber(row.requests)}</td>
                      <td className="py-2 tabular-nums text-muted">{formatNumber(row.tokens)}</td>
                      <td className="py-2 tabular-nums text-muted">{formatUsd(row.cost)}</td>
                      <td className="py-2 tabular-nums">
                        {row.errors > 0 ? <span className="text-danger">{row.errors}</span> : <span className="text-faint">0</span>}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        </Card>

        <Card>
          <CardHeader title="Users" description="Newest first, with usage in the selected range." icon={<Users className="size-4" />} />
          <div className="overflow-x-auto p-5">
            <table className="w-full min-w-[720px] border-collapse text-left text-[12.5px]">
              <thead className="text-[11px] uppercase tracking-wider text-faint">
                <tr>
                  <th className="pb-2 font-medium">User</th>
                  <th className="pb-2 font-medium">Plan</th>
                  <th className="pb-2 font-medium">Status</th>
                  <th className="pb-2 font-medium">Requests</th>
                  <th className="pb-2 font-medium">Est. cost</th>
                  <th className="pb-2 font-medium">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {data.users.map((row) => (
                  <tr key={row.id}>
                    <td className="py-2.5">
                      <p className="font-medium text-text">{row.email}</p>
                      <p className="text-[11px] text-faint">
                        {row.name ?? "—"} · joined {formatRelativeTime(row.createdAt)}
                        {row.emailVerified ? "" : " · unverified"}
                      </p>
                    </td>
                    <td className="py-2.5">
                      <select
                        key={`${row.id}-${row.plan}`}
                        defaultValue={row.plan}
                        aria-label={`Plan for ${row.email}`}
                        className="h-8 rounded-lg border border-border bg-surface-2 px-2 text-[12px] text-text"
                        onChange={(event) => void act("set-plan", { userId: row.id, plan: event.target.value })}
                      >
                        {["free", "starter", "pro", "business"].map((plan) => (
                          <option key={plan} value={plan}>
                            {plan}
                          </option>
                        ))}
                      </select>
                    </td>
                    <td className="py-2.5">
                      <Badge tone={row.status === "active" ? "success" : "danger"}>{row.status}</Badge>
                      {row.role === "admin" ? <Badge tone="primary" className="ml-1">admin</Badge> : null}
                    </td>
                    <td className="py-2.5 tabular-nums text-muted">{formatNumber(row.requests)}</td>
                    <td className="py-2.5 tabular-nums text-muted">{formatUsd(row.cost)}</td>
                    <td className="py-2.5">
                      <div className="flex gap-1.5">
                        <Button variant="outline" size="xs" onClick={() => void act("set-status", { userId: row.id, status: row.status === "active" ? "suspended" : "active" })}>
                          {row.status === "active" ? "Suspend" : "Restore"}
                        </Button>
                        <Button variant="ghost" size="xs" className="text-danger hover:bg-danger/10" onClick={() => { if (window.confirm(`Delete ${row.email} and all their data?`)) void act("delete-user", { userId: row.id }); }}>
                          Delete
                        </Button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>

        <div className="grid gap-4 lg:grid-cols-2">
          <Card>
            <CardHeader title="Error log" description="Most recent failed provider requests (messages are secret-redacted)." icon={<AlertTriangle className="size-4" />} />
            <div className="max-h-80 overflow-y-auto p-5">
              {data.errors.length === 0 ? (
                <p className="flex items-center gap-2 text-xs text-success">
                  <CheckCircle2 className="size-3.5" aria-hidden /> No recorded failures.
                </p>
              ) : (
                <ul className="space-y-2">
                  {data.errors.map((row) => (
                    <li key={row.id} className="rounded-lg border border-border bg-surface-2 p-2.5">
                      <p className="flex items-center gap-2 text-[11px] text-faint">
                        <XCircle className="size-3 text-danger" aria-hidden />
                        {row.kind} · {row.provider ?? "?"} · {row.modelId ?? "?"} · {formatRelativeTime(row.createdAt)}
                      </p>
                      <p className="mt-1 text-[12px] leading-relaxed text-muted">{row.errorMessage ?? "No message recorded."}</p>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </Card>

          <Card>
            <CardHeader title="Audit trail" description="Authentication, administrative and destructive actions." icon={<Shield className="size-4" />} />
            <div className="max-h-80 overflow-y-auto p-5">
              {data.audit.length === 0 ? (
                <p className="text-xs text-muted">No audit entries yet.</p>
              ) : (
                <ul className="space-y-1.5">
                  {data.audit.map((row) => (
                    <li key={row.id} className="flex items-center justify-between gap-3 rounded-lg border border-border bg-surface-2 px-2.5 py-1.5 text-[11.5px]">
                      <span className="min-w-0 truncate font-mono text-text">{row.action}</span>
                      <span className="shrink-0 text-faint">
                        {row.ipAddress ?? "—"} · {formatRelativeTime(row.createdAt)}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </Card>
        </div>

        <Card>
          <CardHeader title="Plan distribution" description="Accounts per subscription tier." icon={<CreditCard className="size-4" />} />
          <div className="grid gap-4 p-5 sm:grid-cols-2 lg:grid-cols-4">
            {data.plans.map((row) => (
              <div key={row.plan}>
                <Meter label={row.plan} value={row.users} max={Math.max(1, totals.users)} tone="accent" />
              </div>
            ))}
          </div>
        </Card>

        <Link href="/app" className="inline-flex items-center gap-1.5 text-xs text-muted transition hover:text-text">
          <ArrowLeft className="size-3.5" aria-hidden /> Back to workspace
        </Link>
      </main>
    </div>
  );
}

function Kpi({ icon: Icon, label, value, hint, tone = "default" }: { icon: typeof Users; label: string; value: string; hint: string; tone?: "default" | "warning" }) {
  return (
    <Card className={cn("p-4", tone === "warning" && "border-warning/40")}>
      <div className="flex items-start justify-between gap-2">
        <p className="text-[11px] font-semibold uppercase tracking-wider text-faint">{label}</p>
        <Icon className={cn("size-4", tone === "warning" ? "text-warning" : "text-primary")} aria-hidden />
      </div>
      <p className="mt-2 text-2xl font-semibold tracking-tight tabular-nums text-text">{value}</p>
      <p className="mt-1 text-[11px] leading-relaxed text-faint">{hint}</p>
    </Card>
  );
}

function HealthRow({ label, ok }: { label: string; ok: boolean }) {
  return (
    <div className="flex items-center justify-between gap-3 text-[12.5px]">
      <span className="text-muted">{label}</span>
      <span className={cn("inline-flex items-center gap-1.5 font-medium", ok ? "text-success" : "text-faint")}>
        {ok ? <CheckCircle2 className="size-3.5" aria-hidden /> : <XCircle className="size-3.5" aria-hidden />}
        {ok ? "configured" : "not configured"}
      </span>
    </div>
  );
}
