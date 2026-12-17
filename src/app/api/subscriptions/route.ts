import { desc, eq } from "drizzle-orm";
import { db } from "@/db";
import { profiles, subscriptions } from "@/db/schema";
import { handleError, ok } from "@/lib/http";
import { audit } from "@/lib/data";
import { PLANS, PLAN_ORDER } from "@/lib/plans";
import { paystackConfig } from "@/lib/env";
import { requireUser } from "@/lib/security/session";
import { enforceRateLimit } from "@/lib/security/rate-limit";
import { z } from "zod";
import { parse } from "@/lib/security/validation";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * Plan prices are read from the environment (in the smallest currency unit) so
 * this build never invents or advertises a price. When unset, checkout is
 * disabled with an explicit explanation.
 */
function configuredAmount(plan: string): { amount: number | null; currency: string } {
  const raw = process.env[`PAYSTACK_AMOUNT_${plan.toUpperCase()}`];
  const currency = process.env.PAYSTACK_CURRENCY ?? "NGN";
  const amount = raw ? Number.parseInt(raw, 10) : Number.NaN;
  return { amount: Number.isFinite(amount) && amount > 0 ? amount : null, currency };
}

/** GET /api/subscriptions — plans, current subscription and payment availability. */
export async function GET() {
  try {
    const ctx = await requireUser();
    const rows = await db
      .select()
      .from(subscriptions)
      .where(eq(subscriptions.userId, ctx.userId))
      .orderBy(desc(subscriptions.updatedAt))
      .limit(1);
    const current = rows[0];
    return ok({
      plans: PLAN_ORDER.map((id) => {
        const plan = PLANS[id];
        const { amount, currency } = configuredAmount(id);
        return {
          id: plan.id,
          name: plan.name,
          tagline: plan.tagline,
          features: plan.features,
          limits: {
            dailyMessages: plan.dailyMessages,
            monthlyMessages: plan.monthlyMessages,
            researchPerDay: plan.researchPerDay,
            imagesPerDay: plan.imagesPerDay,
            documentUploadsPerDay: plan.documentUploadsPerDay,
            maxUploadBytes: plan.maxUploadBytes,
            maxProjects: plan.maxProjects,
            historyDays: plan.historyDays,
            modes: plan.modes,
          },
          priceConfigured: amount !== null && id !== "free",
          amount,
          currency,
        };
      }),
      current: current
        ? {
            id: current.id,
            plan: current.plan,
            status: current.status,
            provider: current.provider,
            currency: current.currency,
            currentPeriodEnd: current.currentPeriodEnd?.toISOString() ?? null,
            cancelAtPeriodEnd: current.cancelAtPeriodEnd,
          }
        : null,
      payments: {
        provider: paystackConfig.secretKey ? "paystack" : null,
        configured: Boolean(paystackConfig.secretKey && paystackConfig.publicKey),
        note: paystackConfig.secretKey
          ? "Paystack is configured. Checkout is initialised and verified entirely on the server."
          : "No payment provider is configured. Set PAYSTACK_SECRET_KEY and NEXT_PUBLIC_PAYSTACK_PUBLIC_KEY, plus PAYSTACK_AMOUNT_<PLAN> values, to enable paid plans. No user is charged while this is unset.",
      },
    });
  } catch (error) {
    return handleError(error, "subscriptions.get");
  }
}

/** POST /api/subscriptions — checkout | cancel (server-side only). */
export async function POST(request: Request) {
  try {
    const ctx = await requireUser();
    enforceRateLimit(`billing:${ctx.userId}`, 10, 60_000);
    const body = parse(z.object({ action: z.enum(["checkout", "cancel"]), plan: z.enum(["starter", "pro", "business"]).optional() }), await request.json().catch(() => ({})));

    if (body.action === "cancel") {
      await db
        .update(subscriptions)
        .set({ status: "canceled", cancelAtPeriodEnd: true, updatedAt: new Date() })
        .where(eq(subscriptions.userId, ctx.userId));
      await db.update(profiles).set({ plan: "free", updatedAt: new Date() }).where(eq(profiles.userId, ctx.userId));
      await audit({ userId: ctx.userId, action: "subscription.canceled" });
      return ok({ message: "Subscription canceled. Your account is back on the Free plan." });
    }

    const plan = body.plan;
    if (!plan) throw Object.assign(new Error("Choose a plan to continue."), { status: 400, code: "validation_error" });
    if (!paystackConfig.secretKey) {
      throw Object.assign(
        new Error(
          "Checkout is not available: no payment provider is configured on this server (PAYSTACK_SECRET_KEY). Plans and limits are enforced, but no payment can be taken yet.",
        ),
        { status: 503, code: "payments_not_configured" },
      );
    }
    const { amount, currency } = configuredAmount(plan);
    if (!amount) {
      throw Object.assign(
        new Error(`No price is configured for the ${PLANS[plan].name} plan (set PAYSTACK_AMOUNT_${plan.toUpperCase()} in minor units).`),
        { status: 503, code: "price_not_configured" },
      );
    }

    const reference = `divine_${ctx.userId.slice(0, 8)}_${Date.now().toString(36)}`;
    const response = await fetch("https://api.paystack.co/transaction/initialize", {
      method: "POST",
      headers: { Authorization: `Bearer ${paystackConfig.secretKey}`, "Content-Type": "application/json" },
      body: JSON.stringify({ email: ctx.user.email, amount, currency, reference, callback_url: `${process.env.NEXT_PUBLIC_APP_URL ?? ""}/app/settings?billing=success` }),
    });
    const data = (await response.json()) as { status?: boolean; message?: string; data?: { authorization_url?: string; access_code?: string; reference?: string } };
    if (!response.ok || !data.status || !data.data?.authorization_url) {
      throw Object.assign(new Error(`Paystack could not initialise checkout: ${data.message ?? `HTTP ${response.status}`}`), {
        status: 502,
        code: "payment_initialisation_failed",
      });
    }

    await db
      .insert(subscriptions)
      .values({ userId: ctx.userId, plan, status: "pending", provider: "paystack", providerReference: reference, amount, currency })
      .onConflictDoUpdate({
        target: [subscriptions.provider, subscriptions.providerReference],
        set: { plan, status: "pending", updatedAt: new Date() },
      });
    await audit({ userId: ctx.userId, action: "subscription.checkout_started", meta: { plan, reference } });

    return ok({ authorizationUrl: data.data.authorization_url, reference });
  } catch (error) {
    return handleError(error, "subscriptions.post");
  }
}
