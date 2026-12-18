
/**
 * Central, typed access to environment configuration.
 *
 * Secrets are read on the server only.
 * Features are enabled only when their credentials exist.
 */

function str(key: string): string | undefined {
  const value = process.env[key];
  if (!value || value.trim().length === 0) return undefined;
  return value.trim();
}

function int(key: string, fallback: number): number {
  const raw = str(key);
  if (!raw) return fallback;
  const parsed = Number.parseInt(raw, 10);
  return Number.isFinite(parsed) ? parsed : fallback;
}

export const APP_URL =
  str("NEXT_PUBLIC_APP_URL") ??
  str("APP_URL") ??
  "http://localhost:3000";

export const supabaseConfig = {
  url: str("NEXT_PUBLIC_SUPABASE_URL"),
  anonKey: str("NEXT_PUBLIC_SUPABASE_ANON_KEY"),
  serviceRoleKey: str("SUPABASE_SERVICE_ROLE_KEY"),
  bucket: str("SUPABASE_STORAGE_BUCKET") ?? "divine-ai-files",
};

export const supabaseEnabled = Boolean(
  supabaseConfig.url && supabaseConfig.anonKey
);

export const openaiConfig = {
  apiKey: str("OPENAI_API_KEY"),
  baseUrl: str("OPENAI_BASE_URL") ?? "https://api.openai.com/v1",
  chatModel: str("OPENAI_MODEL") ?? "gpt-4o-mini",
  smartModel:
    str("OPENAI_SMART_MODEL") ?? str("OPENAI_MODEL") ?? "gpt-4o",
  fastModel: str("OPENAI_FAST_MODEL") ?? "gpt-4o-mini",
  imageModel: str("OPENAI_IMAGE_MODEL") ?? "gpt-image-1",
  visionModel:
    str("OPENAI_VISION_MODEL") ??
    str("OPENAI_MODEL") ??
    "gpt-4o-mini",
};

export const anthropicConfig = {
  apiKey: str("ANTHROPIC_API_KEY"),
  baseUrl:
    str("ANTHROPIC_BASE_URL") ?? "https://api.anthropic.com/v1",
  fastModel:
    str("ANTHROPIC_FAST_MODEL") ?? "claude-haiku-4-5-20251001",
  smartModel:
    str("ANTHROPIC_SMART_MODEL") ?? "claude-sonnet-4-5-20250929",
};

export const geminiConfig = {
  apiKey: str("GEMINI_API_KEY"),
  baseUrl:
    str("GEMINI_BASE_URL") ??
    "https://generativelanguage.googleapis.com/v1beta",
  fastModel: str("GEMINI_FAST_MODEL") ?? "gemini-2.0-flash",
  smartModel: str("GEMINI_SMART_MODEL") ?? "gemini-2.5-pro",
  imageModel:
    str("GEMINI_IMAGE_MODEL") ?? "gemini-2.5-flash-image",
};

export const searchConfig = {
  provider: (str("WEB_SEARCH_PROVIDER") ?? "tavily") as
    | "tavily"
    | "serper"
    | "brave",
  apiKey:
    str("WEB_SEARCH_API_KEY") ??
    str("TAVILY_API_KEY") ??
    str("SERPER_API_KEY") ??
    str("BRAVE_SEARCH_API_KEY"),
};

export const imageProviderConfig = {
  provider: (str("IMAGE_PROVIDER") ??
    (openaiConfig.apiKey
      ? "openai"
      : geminiConfig.apiKey
        ? "gemini"
        : "none")) as "openai" | "gemini" | "none",
  apiKey:
    str("IMAGE_PROVIDER_API_KEY") ??
    openaiConfig.apiKey ??
    geminiConfig.apiKey,
};

export const paystackConfig = {
  secretKey: str("PAYSTACK_SECRET_KEY"),
  publicKey: str("NEXT_PUBLIC_PAYSTACK_PUBLIC_KEY"),
};

export const adminConfig = {
  username: str("ADMIN_USERNAME"),
  password: str("ADMIN_PASSWORD"),
  sessionSecret: str("ADMIN_SESSION_SECRET"),
  adminEmails: (str("ADMIN_EMAILS") ?? "")
    .split(",")
    .map((s) => s.trim().toLowerCase())
    .filter(Boolean),
};

export const securityConfig = {
  sessionSecret:
    str("SESSION_SECRET") ??
    str("ADMIN_SESSION_SECRET") ??
    "divine-ai-dev-session-secret",
  sessionDays: int("SESSION_DAYS", 30),
  requireEmailVerification:
    str("REQUIRE_EMAIL_VERIFICATION") === "true",
  smtpEnabled: Boolean(str("SMTP_HOST") && str("SMTP_USER")),
  maxUploadBytes: int("MAX_UPLOAD_BYTES", 15 * 1024 * 1024),
  rateLimitWindowMs: int("RATE_LIMIT_WINDOW_MS", 60_000),
  rateLimitMax: int("RATE_LIMIT_MAX", 60),
};

export const limitsConfig = {
  // Keep recent context while reducing unnecessary prompt size.
  contextMessages: int("AI_CONTEXT_MESSAGES", 10),
  contextCharBudget: int("AI_CONTEXT_CHAR_BUDGET", 16_000),

  // Reduce excessive generation time for ordinary responses.
  maxOutputTokens: int("AI_MAX_OUTPUT_TOKENS", 1024),

  // Maximum provider request duration.
  requestTimeoutMs: int("AI_REQUEST_TIMEOUT_MS", 60_000),

  // Limit repeated tool round-trips.
  maxToolRounds: int("AI_MAX_TOOL_ROUNDS", 2),
};

export const providers = {
  openai: Boolean(openaiConfig.apiKey),
  anthropic: Boolean(anthropicConfig.apiKey),
  gemini: Boolean(geminiConfig.apiKey),
  webSearch: Boolean(searchConfig.apiKey),
  imageGeneration:
    imageProviderConfig.provider !== "none" &&
    Boolean(imageProviderConfig.apiKey),
  payments: Boolean(paystackConfig.secretKey),
  supabase: supabaseEnabled,
  email: securityConfig.smtpEnabled,
};

export const anyChatProvider =
  providers.openai || providers.anthropic || providers.gemini;

export function configurationReport() {
  return {
    chat: {
      openai: providers.openai,
      anthropic: providers.anthropic,
      gemini: providers.gemini,
      anyConfigured: anyChatProvider,
    },
    webSearch: providers.webSearch,
    imageGeneration: providers.imageGeneration,
    payments: providers.payments,
    email: providers.email,
    supabase: providers.supabase,
    missing: [
      ...(!anyChatProvider
        ? ["OPENAI_API_KEY / ANTHROPIC_API_KEY / GEMINI_API_KEY"]
        : []),
      ...(!providers.webSearch ? ["WEB_SEARCH_API_KEY"] : []),
      ...(!providers.imageGeneration
        ? ["IMAGE_PROVIDER_API_KEY"]
        : []),
      ...(!providers.payments ? ["PAYSTACK_SECRET_KEY"] : []),
      ...(!providers.email
        ? ["SMTP_HOST / SMTP_USER (password recovery emails)"]
        : []),
    ],
  };
}
