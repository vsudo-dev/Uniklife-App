/**
 * RFQ / quotation insights — mobile.
 *
 * Mirrors src/lib/rfq-insights.ts so both platforms compute the same figures from
 * the same columns. The one difference is the AI call: mobile has a shared
 * askUnikAi (with its own offline fallback), where web had to invoke the gateway
 * directly because it has no such helper.
 *
 * TWO CLEARLY SEPARATED HALVES, the same discipline as business insights:
 *
 *  1. Measured — computed here from the user's own RFQs and the quotes they sent.
 *     Deterministic; every figure on screen traces back to a column.
 *  2. Assessment — a qualitative read from Unik AI given ONLY those figures,
 *     labelled as AI, with an explicit note when it falls back offline.
 *
 * The model is never asked to produce a number, so it cannot invent "your win rate
 * is 62%" — which is what keeps the panel honest when the model is wrong or the
 * gateway is unreachable.
 */
import { askUnikAi } from "@/lib/ai";
import type { MyQuote, MyRfq } from "@/lib/rfq";

export type RfqMetric = {
  key: string;
  label: string;
  value: string;
  hint?: string;
  tone: "good" | "warn" | "neutral";
};

export type RfqInsights = {
  metrics: RfqMetric[];
  /** Recurring decline reasons, most common first — the actionable part. */
  declineThemes: { reason: string; count: number }[];
  analysis: string[];
  providerLabel?: string;
  aiOffline: boolean;
};

const money = (n: number) =>
  n >= 100000
    ? `₹${(n / 100000).toFixed(1)}L`
    : n >= 1000
      ? `₹${(n / 1000).toFixed(0)}k`
      : `₹${n}`;

function daysBetween(a: string, b: string): number | null {
  const t1 = Date.parse(a);
  const t2 = Date.parse(b);
  if (Number.isNaN(t1) || Number.isNaN(t2)) return null;
  return Math.max(0, Math.round((t2 - t1) / 86400000));
}

export async function loadRfqInsights(
  rfqs: MyRfq[],
  quotes: MyQuote[],
): Promise<RfqInsights> {
  /* ---------------------------- half 1: measured ---------------------------- */
  const won = quotes.filter((q) => q.status === "accepted");
  const lost = quotes.filter((q) => q.status === "declined");
  const pending = quotes.filter((q) => q.status === "sent");
  const decided = won.length + lost.length;
  const winRate = decided ? Math.round((won.length / decided) * 100) : 0;
  const wonValue = won.reduce((n, q) => n + q.total, 0);
  const avgQuote = quotes.length
    ? Math.round(quotes.reduce((n, q) => n + q.total, 0) / quotes.length)
    : 0;

  // Only from quotes that were actually decided, so an old un-answered quote does
  // not masquerade as a slow decision.
  const decisionDays = [...won, ...lost]
    .map((q) => {
      const end = q.acceptedAt || q.declinedAt;
      return end ? daysBetween(q.createdAt, end) : null;
    })
    .filter((d): d is number => d !== null);
  const avgDecision = decisionDays.length
    ? Math.round(decisionDays.reduce((a, b) => a + b, 0) / decisionDays.length)
    : null;

  const quotesReceived = rfqs.reduce((n, r) => n + r.quoteCount, 0);
  const silentRfqs = rfqs.filter((r) => r.status === "open" && r.quoteCount === 0).length;

  const metrics: RfqMetric[] = [
    {
      key: "winrate",
      label: "Win rate",
      value: decided ? `${winRate}%` : "—",
      hint: decided ? `${won.length} won of ${decided} decided` : "No decisions yet",
      tone: !decided ? "neutral" : winRate >= 40 ? "good" : "warn",
    },
    {
      key: "wonvalue",
      label: "Won value",
      value: wonValue ? money(wonValue) : "—",
      hint: won.length ? `${won.length} accepted` : "Nothing accepted yet",
      tone: wonValue > 0 ? "good" : "neutral",
    },
    {
      key: "pending",
      label: "Awaiting decision",
      value: String(pending.length),
      hint: pending.length ? "Still open with buyers" : "Nothing outstanding",
      tone: pending.length > 0 ? "warn" : "neutral",
    },
    {
      key: "avgquote",
      label: "Average quote",
      value: avgQuote ? money(avgQuote) : "—",
      hint: quotes.length ? `Across ${quotes.length} sent` : undefined,
      tone: "neutral",
    },
    {
      key: "decision",
      label: "Buyer decides in",
      value: avgDecision === null ? "—" : `${avgDecision}d`,
      hint: avgDecision === null ? "No decided quotes yet" : "Decided quotes only",
      tone: "neutral",
    },
    {
      key: "received",
      label: "Quotes received",
      value: String(quotesReceived),
      hint: `On ${rfqs.length} requirement${rfqs.length === 1 ? "" : "s"} you posted`,
      tone: quotesReceived > 0 ? "good" : "neutral",
    },
    {
      key: "silent",
      label: "Open, no quotes",
      value: String(silentRfqs),
      hint: silentRfqs ? "Try more detail or a wider category" : undefined,
      tone: silentRfqs > 0 ? "warn" : "good",
    },
  ];

  /**
   * Recurring decline reasons — the single most actionable thing here, and the
   * only place a supplier can see that several buyers said the same thing.
   */
  const themeCount = new Map<string, number>();
  for (const q of lost) {
    const r = (q.declineReason || "").trim();
    if (!r) continue;
    themeCount.set(r, (themeCount.get(r) ?? 0) + 1);
  }
  const declineThemes = [...themeCount.entries()]
    .map(([reason, count]) => ({ reason, count }))
    .sort((a, b) => b.count - a.count)
    .slice(0, 5);

  /* --------------------------- half 2: assessment --------------------------- */
  const facts = [
    `Quotations sent: ${quotes.length}`,
    `Accepted: ${won.length}`,
    `Declined: ${lost.length}`,
    `Still awaiting a decision: ${pending.length}`,
    decided ? `Win rate: ${winRate}% of ${decided} decided` : "No quotations decided yet",
    wonValue ? `Total accepted value: ${money(wonValue)}` : "No accepted value yet",
    avgQuote ? `Average quotation value: ${money(avgQuote)}` : "",
    avgDecision !== null ? `Buyers decide in about ${avgDecision} days` : "",
    `Requirements posted by me: ${rfqs.length}`,
    `Quotations received on them: ${quotesReceived}`,
    silentRfqs ? `${silentRfqs} of my open requirements have received no quotations` : "",
    declineThemes.length
      ? `Reasons my quotations were declined: ${declineThemes
          .map((t) => `${t.reason} (x${t.count})`)
          .join("; ")}`
      : "No decline reasons recorded",
  ]
    .filter(Boolean)
    .join("\n");

  const res = await askUnikAi({
    prompt:
      "You are advising a business on their quoting performance on Unikbiz, an " +
      "Indian B2B marketplace. Using ONLY the figures below, give a short, concrete " +
      "read: what is working, what is losing them deals, and the single " +
      "highest-impact change. Do not invent numbers or facts that are not listed. " +
      "Reply as 4 to 6 short bullet points.\n\n" +
      facts,
  });

  const analysis = res.message.bullets?.length
    ? res.message.bullets
    : res.message.text
      ? [res.message.text]
      : [];

  return {
    metrics,
    declineThemes,
    analysis,
    providerLabel: res.providerLabel,
    aiOffline: !!res.offline,
  };
}
