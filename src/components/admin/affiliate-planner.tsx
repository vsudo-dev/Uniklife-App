"use client";

/* ---------------------------------------------------------------------------
   AI programme planner — the admin surface.

   Describe a goal, get a complete affiliate programme back as an UNSAVED
   draft that opens in the normal offer modal. Nothing here writes to
   `affiliate_offers`; the modal's own save does, after a human has read it.

   The panel deliberately shows three things the planner produced and not just
   the numbers:

     · the rationale, because an operator approving a commission should be
       able to see the reasoning they are approving,
     · the adjustments `clampDraft()` made, so a rate that came back lower than
       the model suggested is visibly a policy floor rather than a bug, and
     · the open questions, which are the parts the planner would not decide.

   See `src/lib/affiliate-ai.ts` for why the clamping lives in code rather than
   in the prompt.
--------------------------------------------------------------------------- */

import { useState } from "react";
import { Sparkles, Loader2, AlertTriangle, CloudOff } from "@/components/ui/icons";
import { btn } from "@/components/ui/button";
import { planAffiliateProgramme, type ProgrammeDraft, type PlannerInput } from "@/lib/affiliate-ai";
import type { OfferKind } from "@/lib/affiliates";
import type { OfferDraft } from "./affiliate-offer-modal";
import { blankOffer } from "./affiliate-offer-modal";

const KINDS: { id: OfferKind; label: string }[] = [
  { id: "course", label: "Course" },
  { id: "membership", label: "Membership" },
  { id: "programme", label: "Programme" },
  { id: "event", label: "Event" },
  { id: "platform", label: "Platform" },
];

/** Planner output → the shape the existing offer modal edits. */
export function draftToOffer(d: ProgrammeDraft, priceInr: number): OfferDraft {
  return {
    ...blankOffer(),
    title: d.title,
    slug: d.title.trim().toLowerCase().replace(/[^a-z0-9-]/g, "-").replace(/-+/g, "-").slice(0, 60),
    kind: d.kind,
    summary: d.summary,
    priceInr,
    commissionKind: d.commissionKind,
    commissionValue: d.commissionValue,
    recurringMonths: d.recurringMonths ?? undefined,
    maxCommissionInr: d.maxCommissionInr ?? undefined,
    cookieDays: d.cookieDays,
    holdDays: d.holdDays,
    requiresApplication: d.requiresApplication,
    eligibilityNote: d.eligibilityNote || undefined,
    badgeLabel: d.badgeLabel || undefined,
    swipeHeadline: d.swipeHeadline || undefined,
    swipeBody: d.swipeBody || undefined,
    /* Inactive on arrival, always. A programme the AI drafted should not be
       one click from taking live traffic. */
    active: false,
  } as OfferDraft;
}

export function AffiliatePlanner({ onUseDraft }: { onUseDraft: (o: OfferDraft) => void }) {
  const [goal, setGoal] = useState("");
  const [kind, setKind] = useState<OfferKind>("course");
  const [priceInr, setPriceInr] = useState(0);
  const [marginPct, setMarginPct] = useState<number | "">("");
  const [productTitle, setProductTitle] = useState("");
  const [busy, setBusy] = useState(false);
  const [draft, setDraft] = useState<ProgrammeDraft | null>(null);

  async function run() {
    if (!goal.trim()) return;
    setBusy(true);
    setDraft(null);
    const input: PlannerInput = {
      goal: goal.trim(),
      kind,
      priceInr,
      marginPct: marginPct === "" ? null : Number(marginPct),
      productTitle: productTitle.trim() || undefined,
    };
    setDraft(await planAffiliateProgramme(input));
    setBusy(false);
  }

  const money = (n: number) => `₹${n.toLocaleString("en-IN")}`;

  return (
    <div className="card space-y-4 p-4">
      <header className="flex items-start gap-2.5">
        <Sparkles className="mt-0.5 size-4 shrink-0 text-brand" />
        <div>
          <h3 className="text-[14px] font-bold tracking-tight text-ink">Plan a programme</h3>
          <p className="mt-0.5 text-[12px] text-ink-3">
            Describe the goal. You get a complete draft — rate, cookie window, hold, cap,
            eligibility — which opens in the offer editor for you to approve. Nothing is saved
            until you save it.
          </p>
        </div>
      </header>

      <div className="grid gap-3 sm:grid-cols-2">
        <label className="sm:col-span-2 block">
          <span className="text-[12px] font-semibold text-ink-2">What are you trying to do?</span>
          <textarea
            value={goal}
            onChange={(e) => setGoal(e.target.value)}
            rows={3}
            placeholder="Get more Telangana members onto the 90-day programme through existing members, without cutting into margin."
            className="input mt-1 w-full resize-y py-2 text-[13px]"
          />
        </label>

        <label className="block">
          <span className="text-[12px] font-semibold text-ink-2">Product type</span>
          <select
            value={kind}
            onChange={(e) => setKind(e.target.value as OfferKind)}
            className="input mt-1 h-10 w-full text-[13px]"
          >
            {KINDS.map((k) => (
              <option key={k.id} value={k.id}>{k.label}</option>
            ))}
          </select>
        </label>

        <label className="block">
          <span className="text-[12px] font-semibold text-ink-2">Product name</span>
          <input
            value={productTitle}
            onChange={(e) => setProductTitle(e.target.value)}
            placeholder="BOSS — 90-day programme"
            className="input mt-1 h-10 w-full text-[13px]"
          />
        </label>

        <label className="block">
          <span className="text-[12px] font-semibold text-ink-2">Price (₹)</span>
          <input
            type="number"
            min={0}
            value={priceInr || ""}
            onChange={(e) => setPriceInr(Number(e.target.value) || 0)}
            className="input mt-1 h-10 w-full text-[13px]"
          />
        </label>

        <label className="block">
          <span className="text-[12px] font-semibold text-ink-2">
            Gross margin % <span className="font-normal text-ink-3">(optional)</span>
          </span>
          <input
            type="number"
            min={0}
            max={100}
            value={marginPct}
            onChange={(e) => setMarginPct(e.target.value === "" ? "" : Number(e.target.value))}
            placeholder="e.g. 60"
            className="input mt-1 h-10 w-full text-[13px]"
          />
          <span className="mt-1 block text-[11px] text-ink-3">
            Given, the commission is held under 60% of it.
          </span>
        </label>
      </div>

      <button
        type="button"
        onClick={() => void run()}
        disabled={busy || !goal.trim()}
        className={btn("primary", "md")}
      >
        {busy ? <Loader2 className="size-4 animate-spin" /> : <Sparkles className="size-4" />}
        {busy ? "Planning…" : "Plan programme"}
      </button>

      {draft && (
        <div className="space-y-3 border-t border-line pt-4">
          {draft.offline && (
            <p className="flex items-start gap-2 rounded-xl bg-warn-soft px-3 py-2 text-[12px] text-ink-2">
              <CloudOff className="mt-0.5 size-3.5 shrink-0" />
              The AI gateway was unreachable. These are the benchmark defaults, not a tailored
              plan — read every number before saving.
            </p>
          )}

          <div>
            <h4 className="text-[13px] font-bold text-ink">{draft.title}</h4>
            {draft.summary && <p className="mt-1 text-[12px] text-ink-2">{draft.summary}</p>}
          </div>

          <dl className="grid grid-cols-2 gap-x-4 gap-y-2 text-[12px] sm:grid-cols-3">
            <Stat label="Commission">
              {draft.commissionKind === "percent"
                ? `${draft.commissionValue}%`
                : `${money(draft.commissionValue)} flat`}
            </Stat>
            <Stat label="Recurring">
              {draft.recurringMonths ? `${draft.recurringMonths} months` : "One-time"}
            </Stat>
            <Stat label="Max per sale">
              {draft.maxCommissionInr ? money(draft.maxCommissionInr) : "Uncapped"}
            </Stat>
            <Stat label="Cookie window">{draft.cookieDays} days</Stat>
            <Stat label="Hold">{draft.holdDays} days</Stat>
            <Stat label="Application">{draft.requiresApplication ? "Required" : "Open"}</Stat>
          </dl>

          {draft.rationale && (
            <div>
              <h5 className="text-[12px] font-bold text-ink-2">Why these numbers</h5>
              <p className="mt-1 text-[12px] leading-relaxed text-ink-2">{draft.rationale}</p>
            </div>
          )}

          {draft.openQuestions.length > 0 && (
            <div className="rounded-xl bg-card-2 p-3">
              <h5 className="flex items-center gap-1.5 text-[12px] font-bold text-ink-2">
                <AlertTriangle className="size-3.5" />
                Adjusted, and still to decide
              </h5>
              <ul className="mt-1.5 space-y-1">
                {draft.openQuestions.map((q, i) => (
                  <li key={i} className="text-[12px] leading-relaxed text-ink-2">
                    · {q}
                  </li>
                ))}
              </ul>
            </div>
          )}

          <button
            type="button"
            onClick={() => onUseDraft(draftToOffer(draft, priceInr))}
            className={btn("primary", "md")}
          >
            Open in the offer editor
          </button>
          <p className="text-[11px] text-ink-3">
            Opens inactive. Review, then save to create it.
          </p>
        </div>
      )}
    </div>
  );
}

function Stat({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div>
      <dt className="text-[11px] text-ink-3">{label}</dt>
      <dd className="font-semibold text-ink">{children}</dd>
    </div>
  );
}
