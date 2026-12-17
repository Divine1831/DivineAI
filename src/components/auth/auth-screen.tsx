"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { AlertTriangle, ArrowLeft, CheckCircle2, Eye, EyeOff, Loader2, Lock, Mail, ShieldCheck, User } from "lucide-react";
import { Logo } from "@/components/brand";
import { Button, Card, Field, Input } from "@/components/ui";
import { useSession } from "@/hooks/useSession";
import { useToast } from "@/components/toast";
import { isSafePath } from "@/lib/security/redirects";

type Mode = "login" | "register" | "forgot" | "reset" | "verify";

const COPY: Record<Mode, { title: string; subtitle: string; cta: string }> = {
  login: { title: "Sign in to DIVINE AI", subtitle: "Your conversations, memories and projects are private to your account.", cta: "Sign in" },
  register: { title: "Create your account", subtitle: "One intelligent platform to think, learn, research, code and create.", cta: "Create account" },
  forgot: { title: "Reset your password", subtitle: "We will prepare a recovery link for your account.", cta: "Send recovery link" },
  reset: { title: "Choose a new password", subtitle: "Use at least 8 characters with a letter and a number.", cta: "Update password" },
  verify: { title: "Verify your email", subtitle: "Confirm your address to finish activating your account.", cta: "Verify email" },
};

export function AuthScreen({ mode }: { mode: Mode }) {
  const router = useRouter();
  const params = useSearchParams();
  const toast = useToast();
  const { user, signIn, signUp, refresh } = useSession();

  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [token, setToken] = useState(params?.get("token") ?? "");
  const [showPassword, setShowPassword] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);

  const next = params?.get("next");
  const destination = isSafePath(next) ? (next as string) : "/app";

  useEffect(() => {
    if (user && (mode === "login" || mode === "register")) router.replace(destination);
  }, [user, mode, router, destination]);

  useEffect(() => {
    if (mode === "verify" && token) void submit();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mode, token]);

  async function post(action: string, body: Record<string, unknown>) {
    const response = await fetch("/api/auth", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action, ...body }),
    });
    const data = (await response.json()) as { ok: boolean; error?: string; message?: string; resetToken?: string; verificationToken?: string };
    if (!response.ok) throw new Error(data.error ?? `Request failed (${response.status}).`);
    return data;
  }

  async function submit(event?: React.FormEvent) {
    event?.preventDefault();
    setBusy(true);
    setError(null);
    setInfo(null);
    try {
      if (mode === "login") {
        const result = await signIn({ email, password });
        if (!result.ok) throw new Error(result.error ?? "Sign in failed.");
        await refresh();
        toast.success("Welcome back");
        router.replace(destination);
        return;
      }
      if (mode === "register") {
        const result = await signUp({ name, email, password });
        if (!result.ok) throw new Error(result.error ?? "Sign up failed.");
        toast.success("Account created", "Your workspace is ready.");
        router.replace(destination);
        return;
      }
      if (mode === "forgot") {
        const data = await post("forgot-password", { email });
        setInfo(data.message ?? "If an account exists for that email, a recovery link has been prepared.");
        if (data.resetToken) {
          setToken(data.resetToken);
          setInfo(`${data.message} Development token issued (no email provider configured): open /reset-password?token=${data.resetToken}`);
        }
        return;
      }
      if (mode === "reset") {
        const data = await post("reset-password", { token, password });
        setInfo(data.message ?? "Password updated.");
        toast.success("Password updated", "You can sign in now.");
        setTimeout(() => router.replace("/login"), 1200);
        return;
      }
      if (mode === "verify") {
        const data = await post("verify-email", { token });
        setInfo(data.message ?? "Email verified.");
        await refresh();
        toast.success("Email verified");
        setTimeout(() => router.replace("/app"), 1200);
      }
    } catch (err) {
      const message = err instanceof Error ? err.message : "Something went wrong.";
      setError(message);
      toast.error("Request failed", message);
    } finally {
      setBusy(false);
    }
  }

  const copy = COPY[mode];

  return (
    <div className="relative flex min-h-[100dvh] flex-col bg-bg">
      <div className="surface-gradient pointer-events-none absolute inset-0 opacity-70" aria-hidden />
      <header className="relative z-10 flex items-center justify-between px-5 py-5 sm:px-8">
        <Link href="/" className="flex items-center gap-2.5" aria-label="DIVINE AI home">
          <Logo size={30} />
          <span className="text-[15px] font-semibold tracking-[0.14em] text-text">DIVINE AI</span>
        </Link>
        {mode !== "login" ? (
          <Link href="/login" className="inline-flex items-center gap-1.5 text-[13px] text-muted transition hover:text-text">
            <ArrowLeft className="size-3.5" aria-hidden /> Back to sign in
          </Link>
        ) : (
          <Link href="/register" className="text-[13px] text-muted transition hover:text-text">
            Create an account
          </Link>
        )}
      </header>

      <main className="relative z-10 flex flex-1 items-center justify-center px-4 py-8">
        <div className="w-full max-w-md">
          <Card className="p-6 shadow-[0_30px_80px_-30px_rgba(2,6,23,0.9)] sm:p-7">
            <div className="mb-6">
              <h1 className="text-xl font-semibold tracking-tight text-text">{copy.title}</h1>
              <p className="mt-1.5 text-[13px] leading-relaxed text-muted">{copy.subtitle}</p>
            </div>

            {error ? (
              <div className="mb-4 flex items-start gap-2 rounded-xl border border-danger/35 bg-danger/8 p-3 text-xs leading-relaxed text-danger" role="alert">
                <AlertTriangle className="mt-0.5 size-3.5 shrink-0" aria-hidden />
                {error}
              </div>
            ) : null}
            {info ? (
              <div className="mb-4 flex items-start gap-2 rounded-xl border border-success/35 bg-success/8 p-3 text-xs leading-relaxed text-success" role="status">
                <CheckCircle2 className="mt-0.5 size-3.5 shrink-0" aria-hidden />
                <span className="break-words">{info}</span>
              </div>
            ) : null}

            <form onSubmit={(event) => void submit(event)} className="space-y-3.5" noValidate>
              {mode === "register" ? (
                <Field label="Full name" required>
                  <div className="relative">
                    <User className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-faint" aria-hidden />
                    <Input value={name} onChange={(event) => setName(event.target.value)} className="pl-9" autoComplete="name" placeholder="Ada Lovelace" required maxLength={120} />
                  </div>
                </Field>
              ) : null}

              {mode !== "verify" && mode !== "reset" ? (
                <Field label="Email address" required>
                  <div className="relative">
                    <Mail className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-faint" aria-hidden />
                    <Input
                      type="email"
                      value={email}
                      onChange={(event) => setEmail(event.target.value)}
                      className="pl-9"
                      autoComplete="email"
                      placeholder="you@example.com"
                      required
                    />
                  </div>
                </Field>
              ) : null}

              {mode === "login" || mode === "register" || mode === "reset" ? (
                <Field label="Password" required hint={mode === "register" ? "Minimum 8 characters, with a letter and a number." : undefined}>
                  <div className="relative">
                    <Lock className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-faint" aria-hidden />
                    <Input
                      type={showPassword ? "text" : "password"}
                      value={password}
                      onChange={(event) => setPassword(event.target.value)}
                      className="pl-9 pr-10"
                      autoComplete={mode === "login" ? "current-password" : "new-password"}
                      placeholder="••••••••"
                      required
                      minLength={mode === "login" ? undefined : 8}
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword((value) => !value)}
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded-md p-1 text-faint transition hover:text-text"
                      aria-label={showPassword ? "Hide password" : "Show password"}
                    >
                      {showPassword ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
                    </button>
                  </div>
                </Field>
              ) : null}

              {mode === "reset" || mode === "verify" ? (
                <Field label="Token from your email" required>
                  <Input value={token} onChange={(event) => setToken(event.target.value)} placeholder="Paste the token or use the link from your email" required />
                </Field>
              ) : null}

              <Button type="submit" className="w-full" size="md" loading={busy} disabled={busy}>
                {busy ? <Loader2 className="size-4 animate-spin" aria-hidden /> : null}
                {copy.cta}
              </Button>
            </form>

            {mode === "login" ? (
              <div className="mt-4 flex items-center justify-between text-xs">
                <Link href="/forgot-password" className="text-muted underline-offset-2 transition hover:text-accent hover:underline">
                  Forgot password?
                </Link>
                <Link href="/register" className="font-medium text-accent underline-offset-2 hover:underline">
                  Create an account
                </Link>
              </div>
            ) : null}
            {mode === "register" ? (
              <p className="mt-4 text-center text-xs text-muted">
                Already have an account?{" "}
                <Link href="/login" className="font-medium text-accent underline-offset-2 hover:underline">
                  Sign in
                </Link>
              </p>
            ) : null}
          </Card>

          <div className="mt-4 flex items-start gap-2 rounded-xl border border-border bg-surface-2 p-3 text-[11px] leading-relaxed text-faint">
            <ShieldCheck className="mt-0.5 size-3.5 shrink-0 text-success" aria-hidden />
            Sessions use HttpOnly, SameSite=Lax cookies; passwords are hashed with scrypt and never logged. Your conversations, documents and memories
            are isolated per account and enforced server-side.
          </div>
        </div>
      </main>
    </div>
  );
}
