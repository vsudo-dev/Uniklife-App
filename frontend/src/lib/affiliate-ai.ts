/* ---------------------------------------------------------------------------
   AI programme planner — drafts an affiliate offer, never ships one.

   WHAT THIS IS FOR. Designing an affiliate programme means picking six numbers
   that interact (rate, recurring months, cookie window, hold days, cap,
   whether to gate on application), and getting any of them wrong costs real
   money in a way that is slow to notice. The benchmarks that make those
   choices defensible are written down in `docs/AFFILIATE_MARKET_RESEARCH.md`
   but nobody re-reads a 600-line document before creating an offer. This puts
   them one button away.

   THE SAFETY MODEL, WHICH IS THE WHOLE POINT

   A language model asked about commission will cheerfully propose 60%. So the
   division of labour here is deliberate and one-directional:

     · the model PROPOSES — it reads the real catalogue and picks a shape,
     · this file CLAMPS  — every number is forced into a band the platform can
       actually afford, in code, after the model has spoken, and
     · a human APPROVES — the result opens as an unsaved draft in the normal
       offer modal. Nothing reaches `affiliate_offers` without someone
       pressing save.

   `clampDraft()` below is not validation in the "reject bad input" sense. It
   is the last line of defence, and it is applied to every field the model can
   influence, including on the fallback path where no model ran at all. If the
   bands ever need to move, they move here — not in the prompt, which is a
   suggestion, not a control.
--------------------------------------------------------------------------- */

import { supabase } from "@/lib/supabase/client";
import type { CommissionKind, OfferKind } from "@/lib/affiliates";
import {
  DEFAULT_HOLD_DAYS,
  normaliseSetupPlan,
  type CurrentValues,
  type SetupContext,
  type SetupPlan,
} from "@/lib/affiliate-setup";

/** What the planner hands back — the subset of an offer worth automating. */
export type ProgrammeDraft = {
  title: string;
  summary: string;
  kind: OfferKind;
  commissionKind: CommissionKind;
  commissionValue: number;
  recurringMonths: number | null;
  maxCommissionInr: number | null;
  cookieDays: number;
  holdDays: number;
  requiresApplication: boolean;
  eligibilityNote: string;
  badgeLabel: string;
  swipeHeadline: string;
  swipeBody: string;
  /** Plain-language justification, shown above the draft. Not saved. */
  rationale: string;
  /** Things the planner could not decide and a human must. Not saved. */
  openQuestions: string[];
  /** True when the model was unreachable and this came from the rule-based
      fallback, so the UI can say so rather than implying a model ran. */
  offline: boolean;
};

export type PlannerInput = {
  /** Free text from the operator: what they are trying to achieve. */
  goal: string;
  kind: OfferKind;
  /** Ticket price in rupees. 0 when unknown/free. */
  priceInr: number;
  /** Gross margin percent on this product, if the operator knows it. */
  marginPct?: number | null;
  productTitle?: string;
};

/* ---------------------------------------------------------------------------
   The bands. These are `docs/AFFILIATE_MARKET_RESEARCH.md` §1.1 expressed as
   code, and they are the only numbers that actually bind.

   Keep the two in step. The ceilings and recommendations here were corrected
   on 2026-09-22 after they were first written from memory and turned out to
   contradict the document on two product types — courses (capped at 30 here
   against a researched ceiling of 50) and events (15 against 20). The
   document is sourced; this file is not. When they disagree, the document
   wins and this file changes.
--------------------------------------------------------------------------- */

const BANDS: Record<
  OfferKind,
  { pct: [number, number]; flat: [number, number]; recommended: number }
> = {
  /* Self-paced course — near-zero marginal cost, so the band is the widest.
     30% matches Teachable/Thinkific/Podia/LearnWorlds/Graphy. */
  course: { pct: [10, 50], recommended: 30, flat: [100, 5000] },
  /* Recurring membership — 20% for 12 months, never lifetime. */
  membership: { pct: [10, 30], recommended: 20, flat: [100, 5000] },
  /* Cohort / coaching — delivery cost is linear in seats, so a course-sized
     band would destroy unit economics. */
  programme: { pct: [10, 25], recommended: 15, flat: [100, 10000] },
  /* Event ticket — venue and F&B come out of a fixed price. */
  event: { pct: [5, 20], recommended: 10, flat: [50, 2000] },
  /* Platform referral (bringing a creator/seller on) — fixed, not
     creator-settable. */
  platform: { pct: [10, 20], recommended: 20, flat: [50, 2000] },
};

/**
 * Default rupee ceiling on a single conversion.
 *
 * Indian course prices span ₹499 to ₹3,00,000. A percentage rule with no cap
 * makes one fraudulent high-ticket sale catastrophic, so every draft gets a
 * cap even when the model did not think to set one.
 */
const DEFAULT_MAX_COMMISSION_INR = 10000;

const COOKIE_DAYS: [number, number] = [7, 90];

/**
 * The floor is 21, not 7, and that is the important number here.
 *
 * The published refund policy gives 14 days on a paid course
 * (`src/lib/legal-content.ts` §2). A hold shorter than that lets an affiliate
 * draw commission on a sale that is still refundable — the platform refunds
 * the buyer and is then chasing the affiliate for money already paid out,
 * which is the single most common way these programmes leak. 21 clears the
 * window with a week of slack for a refund raised on the last day.
 */
const HOLD_DAYS: [number, number] = [21, 60];
const RECURRING_MONTHS_MAX = 12;

const clamp = (n: number, lo: number, hi: number) =>
  Math.min(hi, Math.max(lo, Math.round(Number.isFinite(n) ? n : lo)));

/**
 * Force a draft into the affordable bands.
 *
 * Runs on model output AND on the offline fallback, so there is exactly one
 * place where an unaffordable programme can be rejected, and it is not the
 * prompt.
 */
export function clampDraft(d: ProgrammeDraft, input: PlannerInput): ProgrammeDraft {
  const band = BANDS[d.kind] ?? BANDS.platform;
  const notes: string[] = [...d.openQuestions];

  let value = d.commissionValue;
  if (d.commissionKind === "percent") {
    const capped = clamp(value, band.pct[0], band.pct[1]);
    if (capped !== Math.round(value)) {
      notes.push(
        `Commission was adjusted from ${Math.round(value)}% to ${capped}% — the ceiling for a ${d.kind} offer is ${band.pct[1]}%.`,
      );
    }
    value = capped;

    /* A percentage above the gross margin pays affiliates out of capital.
       Only checkable when the operator supplied a margin, so it narrows the
       band rather than replacing it. */
    if (input.marginPct && input.marginPct > 0 && value > input.marginPct * 0.6) {
      const safer = Math.max(band.pct[0], Math.floor(input.marginPct * 0.6));
      notes.push(
        `Reduced further to ${safer}% to stay inside 60% of the ${input.marginPct}% margin you gave.`,
      );
      value = safer;
    }
  } else {
    const capped = clamp(value, band.flat[0], band.flat[1]);
    if (capped !== Math.round(value)) {
      notes.push(
        `Flat payout was adjusted from ₹${Math.round(value)} to ₹${capped} for a ${d.kind} offer.`,
      );
    }
    value = capped;

    /* A flat fee larger than the ticket is an immediate loss. */
    if (input.priceInr > 0 && value > input.priceInr * 0.3) {
      const safer = Math.max(band.flat[0], Math.floor(input.priceInr * 0.3));
      notes.push(`Reduced to ₹${safer} — 30% of a ₹${input.priceInr} ticket.`);
      value = safer;
    }
  }

  /* An uncapped percentage on a product whose price an admin can raise later
     is an open cheque. Cap to the payout on today's price where the price is
     known, and to the platform default where it is not — never leave null. */
  let cap = d.maxCommissionInr;
  if (d.commissionKind === "percent" && input.priceInr > 0) {
    const implied = Math.ceil((input.priceInr * value) / 100);
    if (cap == null || cap > implied * 2) cap = implied;
  }
  if (cap == null || cap > DEFAULT_MAX_COMMISSION_INR) {
    if (cap == null) {
      notes.push(`Capped at ${DEFAULT_MAX_COMMISSION_INR} per sale — the platform default.`);
    }
    cap = Math.min(cap ?? DEFAULT_MAX_COMMISSION_INR, DEFAULT_MAX_COMMISSION_INR);
  }

  return {
    ...d,
    commissionValue: value,
    maxCommissionInr: cap,
    recurringMonths:
      d.recurringMonths == null ? null : clamp(d.recurringMonths, 1, RECURRING_MONTHS_MAX),
    cookieDays: clamp(d.cookieDays, COOKIE_DAYS[0], COOKIE_DAYS[1]),
    holdDays: clamp(d.holdDays, HOLD_DAYS[0], HOLD_DAYS[1]),
    openQuestions: notes,
  };
}

/* ---------------------------------------------------------------------------
   The prompt.

   States the bands explicitly even though `clampDraft` enforces them anyway —
   a model told the constraint produces a better-reasoned draft than one whose
   answer is silently corrected afterwards, and the rationale it writes stays
   consistent with the numbers that survive.
--------------------------------------------------------------------------- */

const SYSTEM = [
  "You design affiliate programmes for an Indian MSME community platform (Uniklife).",
  "It sells business courses, a paid membership journey, and tickets to in-person events, mostly in Andhra Pradesh and Telangana.",
  "You are conservative with money: programmes must stay profitable after refunds, payment-gateway fees, TDS under section 194H, and GST.",
  "You output valid JSON only — no prose, no code fences.",
].join(" ");

function buildPrompt(input: PlannerInput): string {
  const band = BANDS[input.kind] ?? BANDS.platform;
  return `Design ONE affiliate programme.

GOAL FROM THE OPERATOR
${input.goal}

PRODUCT
- Type: ${input.kind}
- Title: ${input.productTitle || "(not specified)"}
- Price: ${input.priceInr > 0 ? `INR ${input.priceInr}` : "free or not yet priced"}
- Gross margin: ${input.marginPct ? `${input.marginPct}%` : "not supplied"}

HARD CONSTRAINTS (a draft outside these is rejected)
- percent commission for a ${input.kind}: ${band.pct[0]}-${band.pct[1]} (platform recommendation: ${band.recommended})
- flat commission for a ${input.kind}: INR ${band.flat[0]}-${band.flat[1]}
- cookie window: ${COOKIE_DAYS[0]}-${COOKIE_DAYS[1]} days
- hold before the payout is drawable: ${HOLD_DAYS[0]}-${HOLD_DAYS[1]} days
- recurring commission: at most ${RECURRING_MONTHS_MAX} months, never lifetime

GUIDANCE
- Prefer percent for anything priced above INR 2000, flat below that.
- Hold days must comfortably exceed the 14-day refund window.
- Require an application when the payout per sale is large or the product is
  sensitive; leave it open when volume matters more than vetting.
- Write the swipe copy as something a real member would send on WhatsApp, not
  as marketing.

Return JSON exactly in this shape:
{
  "title": string,
  "summary": string,
  "commissionKind": "percent" | "flat",
  "commissionValue": number,
  "recurringMonths": number | null,
  "maxCommissionInr": number | null,
  "cookieDays": number,
  "holdDays": number,
  "requiresApplication": boolean,
  "eligibilityNote": string,
  "badgeLabel": string,
  "swipeHeadline": string,
  "swipeBody": string,
  "rationale": string,
  "openQuestions": string[]
}`;
}

/** Pull the first JSON object out of a model reply that may be fenced. */
function parseJson(raw: string): Record<string, unknown> | null {
  const cleaned = raw.replace(/^```(?:json)?/i, "").replace(/```$/, "").trim();
  const start = cleaned.indexOf("{");
  const end = cleaned.lastIndexOf("}");
  if (start < 0 || end <= start) return null;
  try {
    return JSON.parse(cleaned.slice(start, end + 1)) as Record<string, unknown>;
  } catch {
    return null;
  }
}

const str = (v: unknown, fallback = "") => (typeof v === "string" ? v.trim() : fallback);
const num = (v: unknown, fallback: number) => (typeof v === "number" && Number.isFinite(v) ? v : fallback);

/**
 * Draft a programme.
 *
 * Always resolves — an unreachable gateway produces the rule-based draft below
 * rather than an error, because an admin who clicked "plan this" is better
 * served by defensible defaults they can edit than by a toast.
 */
export async function planAffiliateProgramme(input: PlannerInput): Promise<ProgrammeDraft> {
  try {
    if (supabase) {
      const { data, error } = await supabase.functions.invoke("ai-gateway", {
        body: { prompt: buildPrompt(input), source: "affiliate-planner", system: SYSTEM },
      });
      const raw = data?.text || data?.reply || (typeof data === "string" ? data : "");
      if (!error && typeof raw === "string") {
        const j = parseJson(raw);
        if (j) {
          const draft: ProgrammeDraft = {
            title: str(j.title, input.productTitle || "Affiliate programme"),
            summary: str(j.summary),
            kind: input.kind,
            commissionKind: str(j.commissionKind) === "flat" ? "flat" : "percent",
            commissionValue: num(j.commissionValue, 15),
            recurringMonths:
              j.recurringMonths == null ? null : num(j.recurringMonths, 0) || null,
            maxCommissionInr:
              j.maxCommissionInr == null ? null : num(j.maxCommissionInr, 0) || null,
            cookieDays: num(j.cookieDays, 30),
            holdDays: num(j.holdDays, 30),
            requiresApplication: j.requiresApplication === true,
            eligibilityNote: str(j.eligibilityNote),
            badgeLabel: str(j.badgeLabel),
            swipeHeadline: str(j.swipeHeadline),
            swipeBody: str(j.swipeBody),
            rationale: str(j.rationale),
            openQuestions: Array.isArray(j.openQuestions)
              ? j.openQuestions.filter((x): x is string => typeof x === "string")
              : [],
            offline: false,
          };
          return clampDraft(draft, input);
        }
      }
    }
  } catch {
    /* fall through to the offline draft */
  }
  return clampDraft(offlineDraft(input), input);
}

/* ---------------------------------------------------------------------------
   The offline draft.

   Not a placeholder — these are the defaults the research would give you for
   each product type, so an operator working with the gateway down still gets a
   programme they could defend. It goes through `clampDraft` like any other.
--------------------------------------------------------------------------- */

function offlineDraft(input: PlannerInput): ProgrammeDraft {
  const highValue = input.priceInr >= 2000;
  const kind: CommissionKind = highValue || input.priceInr === 0 ? "percent" : "flat";
  const band = BANDS[input.kind] ?? BANDS.platform;

  return {
    title: input.productTitle ? `${input.productTitle} — affiliate` : "Affiliate programme",
    summary: input.goal.slice(0, 200),
    kind: input.kind,
    commissionKind: kind,
    commissionValue:
      kind === "percent" ? band.recommended : Math.max(100, Math.floor(input.priceInr * 0.2)),
    recurringMonths: input.kind === "membership" ? 12 : null,
    maxCommissionInr: null,
    /* 60 days is the researched platform policy (§1.3): between Teachable and
       Podia at 30 and Thinkific/Circle/LearnWorlds at 90 — long enough for a
       considered 10k+ purchase, short enough to limit cookie-stuffing value. */
    cookieDays: 60,
    /* Approve at T+30 on a 14-day refund window (§1.5). */
    holdDays: 30,
    requiresApplication: input.priceInr >= 10000,
    eligibilityNote: "",
    badgeLabel: "",
    swipeHeadline: "",
    swipeBody: "",
    rationale:
      "Drafted offline from the benchmark defaults in docs/AFFILIATE_MARKET_RESEARCH.md — the AI gateway was unreachable. Review every number before saving.",
    openQuestions: ["The AI gateway was unreachable, so this is the rule-based default rather than a tailored plan."],
    offline: true,
  };
}

/* ---------------------------------------------------------------------------
   One-prompt setup — prices and commissions for every level and course.

   Same safety model as the planner above: the model proposes, the pure
   normaliser in `affiliate-setup.ts` clamps and drops, and a human reviews an
   unsaved table before anything is written. Unlike the planner there is no
   offline fallback — without a model there is nothing to interpret the
   operator's prompt, so the caller gets an error to show instead.
--------------------------------------------------------------------------- */

export const SETUP_SYSTEM = [
  "You configure prices and affiliate commissions for an Indian MSME community platform (Uniklife).",
  "All prices are one-time payments in Indian rupees (INR, ₹); there are no subscriptions and no renewals.",
  "An affiliate earns a ONE-TIME commission per confirmed sale: either a percent of the price (never above 50) or a flat rupee amount (never above the price).",
  "A rupee cap on a percent commission is optional (null for no cap). Hold days (how long before the affiliate can draw the credit) default to 30 and must be 0-180.",
  "Use ONLY the level keys and course ids you are given — never invent one.",
  "If the operator's request does not mention a level or course, leave it out of your answer (its current values are kept).",
  "If the request mentions only some fields of an item, copy the other fields from its current values.",
  "Output strict JSON only — no prose, no code fences.",
].join(" ");

export function buildSetupPrompt(prompt: string, ctx: SetupContext): string {
  const lv = ctx.levels
    .map((l) => `- level "${l.level}" (${l.code}): current price ${l.currentPrice ? `INR ${l.currentPrice}` : "not sold"}${currentLine(l.current)}`)
    .join("\n");
  const cs = ctx.courses.length
    ? ctx.courses
        .map((c) => `- course_id "${c.courseId}" "${c.title}": ${c.isFree ? "currently free" : `current price INR ${c.currentPrice ?? 0}`}${currentLine(c.current)}`)
        .join("\n")
    : "(no courses)";
  return `OPERATOR REQUEST
${prompt}

MEMBERSHIP LEVELS (in order)
${lv}

COURSES
${cs}

RULES
- A course price of 0 makes the course free. A level price must be above 0.
- percent commission_value: 0-50. flat commission_value: 0 to the price.
- hold_days: 0-180, default 30.

Return JSON exactly in this shape:
{
  "levels": [{"level": string, "price_inr": number, "commission_kind": "percent" | "flat", "commission_value": number, "max_commission_inr": number | null, "hold_days": number, "active": boolean}],
  "courses": [{"course_id": string, "price_inr": number, "commission_kind": "percent" | "flat", "commission_value": number, "max_commission_inr": number | null, "hold_days": number, "active": boolean}],
  "notes": string[]
}`;
}

function currentLine(c: CurrentValues | undefined): string {
  if (!c || c.commission_value == null) return "";
  const comm = c.commission_kind === "flat" ? `INR ${c.commission_value} flat` : `${c.commission_value}%`;
  return `, commission ${comm}${c.max_commission_inr ? ` capped at INR ${c.max_commission_inr}` : ""}, hold ${c.hold_days ?? DEFAULT_HOLD_DAYS} days, ${c.active === false ? "inactive" : "active"}`;
}

export async function draftAffiliateSetup(
  prompt: string,
  ctx: SetupContext,
): Promise<{ ok: boolean; plan?: SetupPlan; error?: string }> {
  const failed = { ok: false, error: "Couldn't draft that — try rephrasing." };
  if (!prompt.trim()) return { ok: false, error: "Describe the prices and commissions you want." };
  try {
    if (!supabase) return { ok: false, error: "The AI service is not configured." };
    const { data, error } = await supabase.functions.invoke("ai-gateway", {
      body: { prompt: buildSetupPrompt(prompt.trim(), ctx), source: "affiliate-setup", system: SETUP_SYSTEM },
    });
    const raw = data?.text || data?.reply || (typeof data === "string" ? data : "");
    if (error || typeof raw !== "string" || !raw) return failed;
    const plan = normaliseSetupPlan(raw, ctx);
    if (!plan) return failed;
    if (!plan.levels.length && !plan.courses.length) {
      return { ok: false, error: "Couldn't draft that — the AI proposed no usable changes. Try naming the levels or courses." };
    }
    return { ok: true, plan };
  } catch {
    return failed;
  }
}
