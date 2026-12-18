import { z } from "zod";

export const emailSchema = z.string().trim().toLowerCase().email("Enter a valid email address.").max(320);

export const passwordSchema = z
  .string()
  .min(8, "Password must be at least 8 characters.")
  .max(200, "Password must be under 200 characters.")
  .refine((v) => /[A-Za-z]/.test(v), "Password must contain a letter.")
  .refine((v) => /\d/.test(v) || v.length >= 12, "Password must contain a number or be 12+ characters.");

export const modeSchema = z.enum(["fast", "smart", "research", "coding", "creative"]);

export const personaSchema = z.enum([
  "assistant",
  "researcher",
  "developer",
  "math-tutor",
  "writer",
  "strategist",
  "analyst",
  "document-specialist",
]);

export const registerSchema = z.object({
  email: emailSchema,
  password: passwordSchema,
  name: z.string().trim().min(1, "Name is required.").max(120),
});

export const loginSchema = z.object({
  email: emailSchema,
  password: z.string().min(1, "Password is required.").max(200),
});

export const forgotPasswordSchema = z.object({ email: emailSchema });

export const resetPasswordSchema = z.object({
  token: z.string().min(8).max(200),
  password: passwordSchema,
});

export const verifyEmailSchema = z.object({ token: z.string().min(8).max(200) });

export const chatSchema = z.object({
  conversationId: z.string().uuid(),
  message: z.string().trim().min(1, "Message cannot be empty.").max(24_000),
  mode: modeSchema.optional(),
  persona: personaSchema.optional(),
  modelId: z.string().max(120).optional(),
  documentIds: z.array(z.string().uuid()).max(8).optional(),
  regenerate: z.boolean().optional(),
  attachments: z.array(z.object({ fileId: z.string().uuid(), name: z.string().max(255) })).max(8).optional(),
});

export const createConversationSchema = z.object({
  title: z.string().trim().max(200).optional(),
  mode: modeSchema.optional(),
  persona: personaSchema.optional(),
  modelId: z.string().max(120).optional(),
  projectId: z.string().uuid().nullable().optional(),
});

export const patchConversationSchema = z.object({
  title: z.string().trim().min(1).max(200).optional(),
  pinned: z.boolean().optional(),
  archived: z.boolean().optional(),
  mode: modeSchema.optional(),
  persona: personaSchema.optional(),
  modelId: z.string().max(120).nullable().optional(),
  projectId: z.string().uuid().nullable().optional(),
});

export const patchMessageSchema = z.object({
  content: z.string().trim().min(1).max(24_000).optional(),
  feedback: z.enum(["up", "down"]).nullable().optional(),
  comment: z.string().max(2000).optional(),
});

export const memorySchema = z.object({
  title: z.string().trim().min(1, "Title is required.").max(200),
  content: z.string().trim().min(1, "Content is required.").max(4000),
  category: z
    .enum(["preference", "project", "learning-goal", "instruction", "writing-style", "workflow"])
    .default("preference"),
  enabled: z.boolean().optional(),
});

export const memoryPatchSchema = memorySchema.partial();

export const projectSchema = z.object({
  name: z.string().trim().min(1, "Project name is required.").max(160),
  description: z.string().trim().max(2000).optional().nullable(),
  instructions: z.string().trim().max(8000).optional().nullable(),
  color: z
    .string()
    .regex(/^#[0-9a-fA-F]{6}$/, "Color must be a hex value.")
    .optional(),
  archived: z.boolean().optional(),
});

export const projectPatchSchema = projectSchema.partial();

export const settingsSchema = z.object({
  displayName: z.string().trim().min(1).max(120).optional(),
  name: z.string().trim().min(1).max(120).optional(),
  bio: z.string().trim().max(1000).optional().nullable(),
  occupation: z.string().trim().max(120).optional().nullable(),
  theme: z.enum(["dark", "light"]).optional(),
  memoryEnabled: z.boolean().optional(),
  defaultMode: modeSchema.optional(),
  defaultPersona: personaSchema.optional(),
  preferredModelId: z.string().max(120).nullable().optional(),
  temperature: z.number().min(0).max(2).optional(),
  streamResponses: z.boolean().optional(),
  voiceEnabled: z.boolean().optional(),
  voiceName: z.string().max(120).nullable().optional(),
  speechRate: z.number().min(0.5).max(2).optional(),
  autoTitle: z.boolean().optional(),
});

export const feedbackSchema = z.object({
  messageId: z.string().uuid(),
  rating: z.enum(["up", "down"]),
  comment: z.string().trim().max(2000).optional(),
});

export const imageRequestSchema = z.object({
  prompt: z.string().trim().min(3, "Describe the image you want.").max(2000),
  size: z.enum(["1024x1024", "1536x1024", "1024x1536"]).default("1024x1024"),
  conversationId: z.string().uuid().optional(),
});

export const analyzeDocumentSchema = z.object({
  action: z.enum(["summarize", "qa", "extract", "report", "translate", "compare"]),
  question: z.string().trim().max(4000).optional(),
  documentIds: z.array(z.string().uuid()).min(1).max(6),
  mode: modeSchema.optional(),
});

export const toolCallSchema = z.discriminatedUnion("tool", [
  z.object({
    tool: z.literal("calculator"),
    input: z.object({ expression: z.string().min(1).max(500) }),
  }),
  z.object({
    tool: z.literal("web_search"),
    input: z.object({ query: z.string().min(2).max(300), maxResults: z.number().int().min(1).max(10).optional() }),
  }),
]);

export const adminLoginSchema = z.object({
  username: z.string().min(1).max(120),
  password: z.string().min(1).max(200),
});

export const adminFlagSchema = z.object({
  key: z.enum([
    "global_shutdown",
    "shutdown_message",
    "allow_signups",
    "feature_research",
    "feature_images",
    "feature_documents",
    "feature_voice",
    "max_requests_per_minute",
  ]),
  value: z.union([z.boolean(), z.string(), z.number()]),
});

/** Validates and narrows unknown JSON input, returning a friendly error message. */
export function parse<T extends z.ZodTypeAny>(schema: T, data: unknown): z.infer<T> {
  const result = schema.safeParse(data);
  if (!result.success) {
    const issue = result.error.issues[0];
    const error = new Error(issue ? `${issue.path.join(".") || "field"}: ${issue.message}` : "Invalid request.") as Error & {
      status: number;
      code: string;
    };
    error.status = 400;
    error.code = "validation_error";
    throw error;
  }
  return result.data;
}
