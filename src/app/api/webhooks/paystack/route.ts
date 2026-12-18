import { createHmac, timingSafeEqual } from "node:crypto";
import { and, eq } from "drizzle-orm";
import { db } from "@/db";
import { profiles, subscriptions } from "@/db/schema";
import { audit } from "@/lib/data";
import { paystackConfig } from "@/lib/env";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * POST /api/webhooks/paystack
 *
 * Security model (never trust the browser):
 *  1. Verify the `x-paystack-signature` HMAC-SHA512 of the RAW request body.
 *  2. Re-verify the transaction with the Paystack API using the server secret.
 *  3. Only then activate the plan, and only if the paid amount matches the
 *     amount recorded when checkout was initialised.
 */
export async function POST(request: Request) {
  if (!paystackConfig.secretKey) {
    return Response.json({ ok: false, error: "Paystack is not configured on this server." }, { status: 503 });
  }
  const raw = await request.text();
  const signature = request.headers.get("x-paystack-signature") ?? "";
  const expected = createHmac("sha512", paystackConfig.secretKey).update(raw).digest("hex");

  const a = Buffer.from(signature);
  const b = Buffer.from(expected);
  if (a.length !== b.length || !timingSafeEqual(a, b)) {
    await audit({ action: "webhook.paystack.invalid_signature" });
    return Response.json({ ok: false, error: "Invalid signature." }, { status: 401 });
  }

  let event: { event?: string; data?: { reference?: string } };
  try {
    event = JSON.parse(raw) as typeof event;
  } catch {
    return Response.json({ ok: false, error: "Malformed payload." }, { status: 400 });
  }

  if (event.event !== "charge.success" || !event.data?.reference) {
    return Response.json({ ok: true, ignored: event.event ?? "unknown" });
  }

  const reference = event.data.reference;
  const verify = await fetch(`https://api.paystack.co/transaction/verify/${encodeURIComponent(reference)}`, {
    headers: { Authorization: `Bearer ${paystackConfig.secretKey}` },
  });
  const verification = (await verify.json()) as {
    status?: boolean;
    data?: { status?: string; amount?: number; currency?: string; reference?: string; paid_at?: string };
  };

  if (!verify.ok || !verification.status || verification.data?.status !== "success") {
    await audit({ action: "webhook.paystack.verification_failed", meta: { reference, status: verification.data?.status ?? null } });
    return Response.json({ ok: false, error: "Transaction could not be verified with Paystack." }, { status: 402 });
  }

  const rows = await db
    .select()
    .from(subscriptions)
    .where(and(eq(subscriptions.providerReference, reference), eq(subscriptions.provider, "paystack")))
    .limit(1);
  const subscription = rows[0];
  if (!subscription) {
    await audit({ action: "webhook.paystack.unknown_reference", meta: { reference } });
    return Response.json({ ok: false, error: "Unknown checkout reference." }, { status: 404 });
  }
  if (subscription.amount !== null && verification.data?.amount !== subscription.amount) {
    await audit({
      action: "webhook.paystack.amount_mismatch",
      entity: "subscription",
      entityId: subscription.id,
      meta: { expected: subscription.amount, received: verification.data?.amount },
    });
    return Response.json({ ok: false, error: "Paid amount does not match the expected amount." }, { status: 402 });
  }

  const periodEnd = new Date(Date.now() + 30 * 86_400_000);
  await db
    .update(subscriptions)
    .set({ status: "active", currentPeriodEnd: periodEnd, cancelAtPeriodEnd: false, updatedAt: new Date() })
    .where(eq(subscriptions.id, subscription.id));
  await db.update(profiles).set({ plan: subscription.plan, updatedAt: new Date() }).where(eq(profiles.userId, subscription.userId));
  await audit({ userId: subscription.userId, action: "subscription.activated", entity: "subscription", entityId: subscription.id, meta: { plan: subscription.plan } });

  return Response.json({ ok: true, activated: subscription.plan });
}
