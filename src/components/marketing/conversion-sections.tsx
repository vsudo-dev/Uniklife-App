import Link from "next/link";
import {
  ArrowRight,
  BadgeCheck,
  Check,
  CircleCheck,
  Minus,
  ShieldCheck,
  Sparkles,
} from "@/components/ui/icons";
import { INCLUDED_BUSINESSES, MATRIX, PLANS, type PlanId } from "@/lib/plans";
import type { PricingTeaserContent, TrustLadderContent } from "@/lib/landing";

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

const MATRIX_LABELS = ["Posts / mo", "Catalogue items", "Connections / mo", "AI requests / mo", "Search visibility"];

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
