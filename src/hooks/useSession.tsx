"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import type { SessionUser } from "@/lib/types";

interface SessionContextValue {
  user: SessionUser | null;
  loading: boolean;
  error: string | null;
  refresh: () => Promise<void>;
  signIn: (payload: { email: string; password: string }) => Promise<{ ok: boolean; error?: string }>;
  signUp: (payload: { name: string; email: string; password: string }) => Promise<{ ok: boolean; error?: string }>;
  signOut: () => Promise<void>;
}

const SessionContext = createContext<SessionContextValue | null>(null);

export async function apiFetch<T>(input: string, init?: RequestInit): Promise<T> {
  const response = await fetch(input, {
    ...init,
    headers: {
      ...(init?.body && !(init.body instanceof FormData) ? { "Content-Type": "application/json" } : {}),
      ...(init?.headers ?? {}),
    },
    credentials: "same-origin",
  });
  const contentType = response.headers.get("content-type") ?? "";
  const payload = contentType.includes("application/json") ? await response.json() : await response.text();
  if (!response.ok) {
    const message =
      typeof payload === "object" && payload && "error" in payload
        ? String((payload as { error: unknown }).error)
        : `Request failed (${response.status})`;
    const error = new Error(message) as Error & { status: number; code?: string };
    error.status = response.status;
    error.code = typeof payload === "object" && payload && "code" in payload ? String((payload as { code: unknown }).code) : undefined;
    throw error;
  }
  return payload as T;
}

export function SessionProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<SessionUser | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    try {
      const data = await apiFetch<{ ok: boolean; user: SessionUser | null }>("/api/auth");
      setUser(data.user);
      setError(null);
    } catch {
      setUser(null);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  const signIn = useCallback(async (payload: { email: string; password: string }) => {
    try {
      const data = await apiFetch<{ ok: boolean; user: SessionUser }>("/api/auth", {
        method: "POST",
        body: JSON.stringify({ action: "login", ...payload }),
      });
      setUser(data.user);
      return { ok: true };
    } catch (err) {
      const message = err instanceof Error ? err.message : "Sign in failed.";
      setError(message);
      return { ok: false, error: message };
    }
  }, []);

  const signUp = useCallback(async (payload: { name: string; email: string; password: string }) => {
    try {
      const data = await apiFetch<{ ok: boolean; user: SessionUser }>("/api/auth", {
        method: "POST",
        body: JSON.stringify({ action: "register", ...payload }),
      });
      setUser(data.user);
      return { ok: true };
    } catch (err) {
      const message = err instanceof Error ? err.message : "Sign up failed.";
      setError(message);
      return { ok: false, error: message };
    }
  }, []);

  const signOut = useCallback(async () => {
    await fetch("/api/auth", { method: "POST", body: JSON.stringify({ action: "logout" }), headers: { "Content-Type": "application/json" } }).catch(
      () => undefined,
    );
    setUser(null);
  }, []);

  const value = useMemo(
    () => ({ user, loading, error, refresh, signIn, signUp, signOut }),
    [user, loading, error, refresh, signIn, signUp, signOut],
  );

  return <SessionContext.Provider value={value}>{children}</SessionContext.Provider>;
}

export function useSession(): SessionContextValue {
  const context = useContext(SessionContext);
  if (!context) throw new Error("useSession must be used inside SessionProvider");
  return context;
}
