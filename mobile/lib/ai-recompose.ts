/**
 * AI "recompose / enhance post" for the composer.
 *
 * Calls the platform AI method (the `ai-gateway` Edge Function) to rewrite the
 * user's draft into a cleaner, better-formatted business post. Same rule as the
 * web (frontend/src/components/ai/ai-screen.tsx): there is no client-side plan
 * budget any more (subscriptions were removed 2026-09-11) — the gateway is the
 * only judge, and a credit/limit refusal from it is surfaced as `limit`.
 */
import { supabase } from "@/lib/supabase";

export type RecomposeResult = {
  text?: string;
  tokensUsed?: number;
  /** The gateway refused for credit/limit reasons. */
  limit?: boolean;
  message?: string;
  error?: string;
};

const LIMIT_RE = /credit|limit|quota|402/i;

/** Rewrite/enhance a draft post via the platform AI. */
export async function recomposePost(input: { text: string; kind: string }): Promise<RecomposeResult> {
  if (!supabase) return { error: "Cloud is offline" };
  const draft = input.text.trim();
  if (draft.length < 8) {
    return { error: "Write a little more first so AI has something to polish." };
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

  const failure = error?.message ?? (data?.error ? String(data.error) : null);
  if (failure) {
    return LIMIT_RE.test(failure) ? { limit: true, message: failure } : { error: failure };
  }
  const out = String(data?.text ?? "").trim();
  if (!out) return { error: "AI did not return anything. Try again." };

  const tokensUsed = Number(data?.usage?.total_tokens) || 0;
  return { text: out, tokensUsed };
}
