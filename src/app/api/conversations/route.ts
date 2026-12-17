import { handleError, ok } from "@/lib/http";
import { createConversation, listConversations, listProjects } from "@/lib/data";
import { enforceRateLimit } from "@/lib/security/rate-limit";
import { requireUser } from "@/lib/security/session";
import { createConversationSchema, parse } from "@/lib/security/validation";
import { getPlan } from "@/lib/plans";
import { getAvailableModels } from "@/lib/ai/registry";
import { MODE_INSTRUCTIONS, PROMPT_SUGGESTIONS, PERSONAS } from "@/lib/ai/prompts";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** GET /api/conversations?search=&projectId=&archived= */
export async function GET(request: Request) {
  try {
    const ctx = await requireUser();
    const url = new URL(request.url);
    const projectId = url.searchParams.get("projectId");
    const items = await listConversations(ctx.userId, {
      search: url.searchParams.get("search") ?? undefined,
      projectId: projectId === "none" ? null : (projectId ?? undefined),
      includeArchived: url.searchParams.get("archived") === "true",
    });
    return ok({ conversations: items });
  } catch (error) {
    return handleError(error, "conversations.list");
  }
}

/** POST /api/conversations — creates a conversation (optionally inside a project). */
export async function POST(request: Request) {
  try {
    const ctx = await requireUser();
    enforceRateLimit(`conversations:create:${ctx.userId}`, 30, 60_000);
    const body = parse(createConversationSchema, await request.json().catch(() => ({})));

    if (body.projectId) {
      const plan = getPlan(ctx.user.plan);
      const projects = await listProjects(ctx.userId, true);
      if (projects.length >= plan.maxProjects) {
        throw Object.assign(new Error(`Your ${plan.name} plan allows up to ${plan.maxProjects} projects.`), {
          status: 403,
          code: "plan_limit",
        });
      }
    }
    const conversation = await createConversation(ctx.userId, {
      title: body.title,
      mode: body.mode ?? ctx.user.settings.defaultMode,
      persona: body.persona ?? ctx.user.settings.defaultPersona,
      modelId: body.modelId ?? ctx.user.settings.preferredModelId,
      projectId: body.projectId ?? null,
    });

    return ok({
      conversation: {
        id: conversation.id,
        title: conversation.title,
        mode: conversation.mode,
        persona: conversation.persona,
        modelId: conversation.modelId,
        projectId: conversation.projectId,
        pinned: conversation.pinned,
        archived: conversation.archived,
        messageCount: 0,
        updatedAt: conversation.updatedAt.toISOString(),
        lastMessageAt: conversation.lastMessageAt.toISOString(),
      },
      models: getAvailableModels(),
      modes: Object.entries(MODE_INSTRUCTIONS).map(([id, value]) => ({ id, label: value.label, blurb: value.blurb })),
      personas: Object.entries(PERSONAS).map(([id, value]) => ({ id, label: value.label, short: value.short, icon: value.icon })),
      suggestions: PROMPT_SUGGESTIONS,
    });
  } catch (error) {
    return handleError(error, "conversations.create");
  }
}
