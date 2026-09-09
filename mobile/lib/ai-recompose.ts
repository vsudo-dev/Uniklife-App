/**
 * AI "recompose / enhance post" for the composer.
 *
 * Calls the platform AI method (the `ai-gateway` Edge Function) to rewrite the
 * user's draft into a cleaner, better-formatted business post — and meters the
 * tokens against the user's plan. The gateway already logs every call's token
 * usage into `ai_usage_events`, so the monthly allowance is enforced by summing
 * that log for the current calendar month and comparing to the plan's budget.
 */
import { currentUserId } from "@/lib/auth-cache";
import { supabase } from "@/lib/supabase";
import { loadUserSubscription, type PlanId } from "@/lib/user-settings";

/* Monthly AI-token budget per plan. Tunable — these gate the recompose feature
   and any other AI the composer adds later. Free gets a small trial; paid tiers
   scale up. (~500 tokens per enhance, so free ≈ 24 enhances/mo.) */
export const AI_TOKEN_ALLOWANCE: Record<PlanId, number> = {
  free: 12_000,
  pro: 200_000,
  max: 1_000_000,
};

export type RecomposeResult = {
  text?: string;
  tokensUsed?: number;
  remaining?: number;
  /** Plan allowance exhausted (or feature not in plan) — show an upsell. */
  limit?: boolean;
  message?: string;
  error?: string;
};

function monthStartISO(now = new Date()): string {
  return new Date(now.getFullYear(), now.getMonth(), 1).toISOString();
}

/** Sum of AI tokens this user has spent in the current calendar month. */
export async function fetchMonthlyAiTokens(userId: string): Promise<number> {
  if (!supabase || !userId) return 0;
  const { data } = await supabase
    .from("ai_usage_events")
    .select("total_tokens")
    .eq("user_id", userId)
    .gte("created_at", monthStartISO());
  return (data ?? []).reduce((sum, r) => sum + (Number((r as { total_tokens: number }).total_tokens) || 0), 0);
}

/** Current plan + remaining AI-token budget for the signed-in user. */
export async function fetchAiBudget(): Promise<{ plan: PlanId; allowance: number; used: number; remaining: number }> {
  const fallback = { plan: "free" as PlanId, allowance: AI_TOKEN_ALLOWANCE.free, used: 0, remaining: AI_TOKEN_ALLOWANCE.free };
  if (!supabase) return fallback;
  const userId = await currentUserId();
  if (!userId) return fallback;
  const sub = await loadUserSubscription().catch(() => null);
  const plan = ((sub?.planKey as PlanId) || "free");
  const allowance = AI_TOKEN_ALLOWANCE[plan] ?? AI_TOKEN_ALLOWANCE.free;
  const used = await fetchMonthlyAiTokens(userId);
  return { plan, allowance, used, remaining: Math.max(0, allowance - used) };
}

/** Rewrite/enhance a draft post via the platform AI, respecting the plan budget. */
export async function recomposePost(input: { text: string; kind: string }): Promise<RecomposeResult> {
  if (!supabase) return { error: "Cloud is offline" };
  const draft = input.text.trim();
  if (draft.length < 8) {
    return { error: "Write a little more first so AI has something to polish." };
  }

  const { plan, allowance, used, remaining } = await fetchAiBudget();
  if (allowance <= 0) {
    return { limit: true, message: "AI enhance isn't included in your plan. Upgrade to Pro to use it." };
  }
  if (remaining <= 0) {
    return {
      limit: true,
      message: `You've used your ${allowance.toLocaleString()} monthly AI tokens on the ${plan} plan. Upgrade for more.`,
    };
  }

  const typeHint = input.kind && input.kind !== "update" ? ` This is a ${input.kind} post.` : "";
  const system =
    "You are a sharp copy editor for Uniklife, a professional network for Indian businesses. " +
    "Rewrite the user's draft feed post so it reads clearly and engagingly and is well formatted. " +
    "Keep it authentic, first-person and in the user's language; preserve every fact, number and name; " +
    "fix grammar, tighten wording and add tasteful line breaks. Never invent facts. " +
    "Do not add hashtags or emoji unless the draft already uses them. " +
    "Return ONLY the rewritten post text — no preamble, no quotes, no explanation.";
  const prompt = `Rewrite and polish this business post.${typeHint}\n\n---\n${draft}\n---`;

  const { data, error } = await supabase.functions.invoke<{
    text?: string;
    error?: string;
    usage?: { total_tokens?: number };
  }>("ai-gateway", { body: { prompt, system, source: "composer-recompose-mobile" } });

  if (error) return { error: error.message };
  if (data?.error) return { error: String(data.error) };
  const out = String(data?.text ?? "").trim();
  if (!out) return { error: "AI did not return anything. Try again." };

  const tokensUsed = Number(data?.usage?.total_tokens) || 0;
  return { text: out, tokensUsed, remaining: Math.max(0, remaining - tokensUsed) };
}
