import type { AiMode, PlanId } from "@/lib/types";

export interface PlanDefinition {
  id: PlanId;
  name: string;
  tagline: string;
  /** Prices are intentionally null until a payment provider is connected. */
  price: { amount: number; currency: string; interval: string } | null;
  dailyMessages: number;
  monthlyMessages: number;
  researchPerDay: number;
  imagesPerDay: number;
  documentUploadsPerDay: number;
  maxUploadBytes: number;
  historyDays: number | null;
  modes: AiMode[];
  maxProjects: number;
  features: string[];
}

export const PLANS: Record<PlanId, PlanDefinition> = {
  free: {
    id: "free",
    name: "Free",
    tagline: "Explore DIVINE AI with everyday limits.",
    price: null,
    dailyMessages: 30,
    monthlyMessages: 600,
    researchPerDay: 3,
    imagesPerDay: 2,
    documentUploadsPerDay: 5,
    maxUploadBytes: 8 * 1024 * 1024,
    historyDays: 30,
    modes: ["fast", "creative"],
    maxProjects: 2,
    features: [
      "Chat with DIVINE AI in Fast and Creative modes",
      "30 messages per day, 600 per month",
      "30-day conversation history",
      "Personal memory (up to 20 entries)",
      "2 projects",
    ],
  },
  starter: {
    id: "starter",
    name: "Starter",
    tagline: "For regular use across every workspace.",
    price: null,
    dailyMessages: 150,
    monthlyMessages: 3_000,
    researchPerDay: 15,
    imagesPerDay: 10,
    documentUploadsPerDay: 20,
    maxUploadBytes: 15 * 1024 * 1024,
    historyDays: 180,
    modes: ["fast", "smart", "creative", "coding"],
    maxProjects: 10,
    features: [
      "Everything in Free",
      "Smart and Coding modes",
      "150 messages per day, 3,000 per month",
      "AI Research with citations (15/day)",
      "Document Intelligence (20 uploads/day)",
      "Image Studio (10/day)",
      "180-day history and 10 projects",
    ],
  },
  pro: {
    id: "pro",
    name: "Pro",
    tagline: "Advanced models, research, and heavy workloads.",
    price: null,
    dailyMessages: 600,
    monthlyMessages: 12_000,
    researchPerDay: 60,
    imagesPerDay: 40,
    documentUploadsPerDay: 60,
    maxUploadBytes: 25 * 1024 * 1024,
    historyDays: null,
    modes: ["fast", "smart", "research", "coding", "creative"],
    maxProjects: 50,
    features: [
      "Everything in Starter",
      "All five modes including Research",
      "Access to advanced models when configured on the server",
      "600 messages per day, 12,000 per month",
      "Unlimited conversation history",
      "Priority tool execution and 50 projects",
    ],
  },
  business: {
    id: "business",
    name: "Business",
    tagline: "Team workspaces with administrative control.",
    price: null,
    dailyMessages: 2_000,
    monthlyMessages: 40_000,
    researchPerDay: 200,
    imagesPerDay: 120,
    documentUploadsPerDay: 200,
    maxUploadBytes: 40 * 1024 * 1024,
    historyDays: null,
    modes: ["fast", "smart", "research", "coding", "creative"],
    maxProjects: 200,
    features: [
      "Everything in Pro",
      "Shared project workspaces (roadmap: team seats)",
      "Administrative controls and audit logs",
      "2,000 messages per day, 40,000 per month",
      "Payment provider integration ready (Paystack webhook verified)",
    ],
  },
};

export const PLAN_ORDER: PlanId[] = ["free", "starter", "pro", "business"];

export function getPlan(plan: PlanId | string | null | undefined): PlanDefinition {
  return PLANS[(plan as PlanId) in PLANS ? (plan as PlanId) : "free"];
}

export function modeAllowed(plan: PlanId, mode: AiMode): boolean {
  return getPlan(plan).modes.includes(mode);
}

export function planRank(plan: PlanId): number {
  return PLAN_ORDER.indexOf(plan);
}
