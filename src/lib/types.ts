/** Shared TypeScript contracts for API requests/responses and the AI engine. */

export type AiMode = "fast" | "smart" | "research" | "coding" | "creative";

export type PersonaId =
  | "assistant"
  | "researcher"
  | "developer"
  | "math-tutor"
  | "writer"
  | "strategist"
  | "analyst"
  | "document-specialist";

export type PlanId = "free" | "starter" | "pro" | "business";

export type MessageRole = "system" | "user" | "assistant" | "tool";

export interface ChatMessage {
  role: MessageRole;
  content: string;
  name?: string;
  toolCallId?: string;
  /** Tool calls requested by the assistant in this turn (needed to close the loop). */
  toolCalls?: ToolCall[];
  /** Optional base64 image parts for vision-capable models. */
  images?: { mimeType: string; base64: string }[];
}

export interface ToolDefinition {
  name: string;
  description: string;
  /** JSON Schema describing accepted arguments. */
  parameters: Record<string, unknown>;
}

export interface ToolCall {
  id: string;
  name: string;
  arguments: Record<string, unknown>;
}

export interface ModelInfo {
  id: string;
  label: string;
  provider: "openai" | "anthropic" | "gemini";
  tier: AiMode[];
  contextWindow: number;
  supportsTools: boolean;
  supportsVision: boolean;
  supportsStreaming: boolean;
  /** USD per 1M tokens: [input, output]. */
  pricing: [number, number];
  configured: boolean;
}

export interface Citation {
  title: string;
  url: string;
  snippet?: string;
  source?: string;
  publishedAt?: string;
}

export interface StreamEvent {
  type: "meta" | "delta" | "tool" | "citations" | "done" | "error";
  [key: string]: unknown;
}

export interface ChatRequestBody {
  conversationId: string;
  message: string;
  mode?: AiMode;
  persona?: PersonaId;
  modelId?: string;
  documentIds?: string[];
  regenerate?: boolean;
  attachments?: { fileId: string; name: string }[];
}

export interface ApiErrorBody {
  error: string;
  code: string;
  details?: unknown;
  retryAfterMs?: number;
}

export interface SessionUser {
  id: string;
  email: string;
  name: string | null;
  role: string;
  emailVerified: boolean;
  plan: PlanId;
  displayName: string | null;
  memoryEnabled: boolean;
  theme: "dark" | "light";
  settings: {
    defaultMode: AiMode;
    defaultPersona: PersonaId;
    preferredModelId: string | null;
    temperature: number;
    streamResponses: boolean;
    voiceEnabled: boolean;
    voiceName: string | null;
    speechRate: number;
    autoTitle: boolean;
  };
  quota: QuotaSnapshot;
}

export interface QuotaSnapshot {
  plan: PlanId;
  dailyUsed: number;
  dailyLimit: number;
  monthlyUsed: number;
  monthlyLimit: number;
  researchUsedToday: number;
  researchLimitPerDay: number;
  imagesUsedToday: number;
  imageLimitPerDay: number;
  tokensThisMonth: number;
  estimatedCostThisMonth: number;
  blocked: boolean;
  reason?: string;
}

export interface ConversationSummary {
  id: string;
  title: string;
  mode: AiMode;
  persona: PersonaId;
  pinned: boolean;
  archived: boolean;
  projectId: string | null;
  messageCount: number;
  updatedAt: string;
  lastMessageAt: string;
}

export interface MessageView {
  id: string;
  role: MessageRole;
  content: string;
  status: string;
  error: string | null;
  modelId: string | null;
  provider: string | null;
  mode: string | null;
  persona: string | null;
  citations: Citation[] | null;
  attachments: unknown;
  feedback: string | null;
  promptTokens: number;
  completionTokens: number;
  createdAt: string;
}
