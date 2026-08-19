import Link from "next/link";
import {
  ArrowRight,
  BadgeCheck,
  Building2,
  Check,
  CircleCheck,
  IndianRupee,
  Minus,
  PackageCheck,
  ShieldCheck,
  Sparkles,
} from "lucide-react";
import { INCLUDED_BUSINESSES, MATRIX, PLANS, type PlanId } from "@/lib/plans";
import type { DealFlowContent, PricingTeaserContent, TrustLadderContent } from "@/lib/landing";

export function DealFlow({ c }: { c: DealFlowContent }) {
  return (
    <section id="deal-flow" className="lp-conversion lp-deal-flow lp-3d" aria-labelledby="deal-flow-title">
      <header className="lp-conversion-head lp-rise">
        <span className="lp-conversion-kicker"><PackageCheck /> {c.kicker}</span>
        <h2 id="deal-flow-title">{c.title}</h2>
        <p>{c.body}</p>
      </header>

      <div className="lp-deal-lanes">
        {c.lanes.map((lane, i) => (
          <article key={`${lane.role}-${i}`} className={`lp-deal-lane lp-rise lp-deal-${lane.role}`} data-d={String(i)}>
            <div className="lp-deal-lane-top">
              <span>{lane.role === "buyer" ? <Building2 /> : <IndianRupee />}</span>
              <small>{lane.role === "buyer" ? "BUYER LANE" : "SUPPLIER LANE"}</small>
            </div>
            <h3>{lane.title}</h3>
            <p>{lane.body}</p>
            <ul>
              {lane.points.map((point) => <li key={point}><Check /> {point}</li>)}
            </ul>
          </article>
        ))}
      </div>

      <div className="lp-deal-roadmap lp-rise" aria-label="Five stages in a Unikbiz deal">
        {c.stages.map((stage, i) => (
          <div key={`${stage.label}-${i}`} className="lp-deal-stage">
            <span>{String(i + 1).padStart(2, "0")}</span>
            <strong>{stage.label}</strong>
            <small>{stage.note}</small>
          </div>
        ))}
      </div>

      <div className="lp-deal-foot lp-rise">
        <p><CircleCheck /> {c.footnote}</p>
        <Link href={c.cta.href}>{c.cta.label} <ArrowRight /></Link>
      </div>
    </section>
  );
}

export function TrustLadder({ c }: { c: TrustLadderContent }) {
  return (
    <section id="trust" className="lp-conversion lp-trust lp-3d" aria-labelledby="trust-title">
      <div className="lp-trust-grid">
        <div className="lp-rise lp-trust-copy">
          <span className="lp-conversion-kicker"><ShieldCheck /> {c.kicker}</span>
          <h2 id="trust-title">{c.title}</h2>
          <p>{c.body}</p>
          <blockquote><BadgeCheck /> {c.promise}</blockquote>
        </div>

        <div className="lp-rise lp-trust-ladder" aria-label="Seven verification levels">
          {c.levels.map((level, i) => (
            <div key={`${level.number}-${level.label}`} className={i >= 4 ? "lp-trust-level lp-trust-level-business" : "lp-trust-level"}>
              <span>{level.number}</span>
              <strong>{level.label}</strong>
              {i >= 4 ? <BadgeCheck /> : null}
            </div>
          ))}
        </div>
      </div>

      <div className="lp-trust-proofs">
        {c.proofs.map((proof, i) => (
          <article key={proof.title} className="lp-rise" data-d={String(i)}>
            <span>{i === 0 ? <BadgeCheck /> : i === 1 ? <CircleCheck /> : <ShieldCheck />}</span>
            <h3>{proof.title}</h3>
            <p>{proof.body}</p>
          </article>
        ))}
      </div>
    </section>
  );
}

const MATRIX_LABELS = ["Posts / mo", "Catalogue items", "Quotations / mo", "AI requests / mo", "Search visibility"];

function matrixValue(planId: PlanId, label: string): { text: string; included: boolean } {
  const value = MATRIX.find((row) => row.label === label)?.values[planId];
  if (value === true) return { text: "Included", included: true };
  if (value === false || value == null) return { text: "Not included", included: false };
  return { text: String(value), included: true };
}

export function PricingTeaser({ c }: { c: PricingTeaserContent }) {
  return (
    <section id="plans" className="lp-conversion lp-pricing lp-3d" aria-labelledby="plans-title">
      <header className="lp-conversion-head lp-rise">
        <span className="lp-conversion-kicker"><Sparkles /> {c.kicker}</span>
        <h2 id="plans-title">{c.title}</h2>
        <p>{c.body}</p>
      </header>

      <div className="lp-plan-grid">
        {PLANS.map((plan, i) => (
          <article key={plan.id} className={`lp-plan-card lp-rise${plan.popular ? " lp-plan-featured" : ""}`} data-d={String(i)}>
            {plan.popular ? <span className="lp-plan-popular">Most useful for active businesses</span> : null}
            <div className="lp-plan-name"><span>{plan.name}</span><small>{plan.tagline}</small></div>
            <div className="lp-plan-price">
              <strong>{plan.monthly === 0 ? "₹0" : `₹${plan.monthly?.toLocaleString("en-IN")}`}</strong>
              <span>{plan.monthly === 0 ? "forever" : "/ month"}</span>
            </div>
            <ul>
              <li><Check /> {INCLUDED_BUSINESSES[plan.id]} business {INCLUDED_BUSINESSES[plan.id] === 1 ? "profile" : "profiles"}</li>
              {MATRIX_LABELS.map((label) => {
                const value = matrixValue(plan.id, label);
                return (
                  <li key={label} className={value.included ? undefined : "lp-plan-unavailable"}>
                    {value.included ? <Check /> : <Minus />}
                    <span><small>{label}</small><strong>{value.text}</strong></span>
                  </li>
                );
              })}
            </ul>
            <Link href="/signup">{plan.id === "free" ? "Start free" : `Choose ${plan.name}`} <ArrowRight /></Link>
          </article>
        ))}
      </div>

      <div className="lp-pricing-assurance lp-rise">
        <span><CircleCheck /> {c.freeNote}</span>
        <span><CircleCheck /> {c.refundNote}</span>
        <span><CircleCheck /> {c.deleteNote}</span>
        <Link href={c.cta.href}>{c.cta.label} <ArrowRight /></Link>
      </div>
    </section>
  );
}
