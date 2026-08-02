/**
 * The landing page's feature sections.
 *
 * Server components throughout. Every word is in the HTML that Googlebot
 * receives — the 3D and the scroll motion are added by CSS on top of content
 * that is already there, never as a condition of it appearing. That ordering
 * is the whole point: this page exists because the site previously had no
 * crawlable homepage, and "content that materialises after an observer fires"
 * would have rebuilt that problem with better graphics.
 *
 * Each section pairs prose with a product frame and links into the real public
 * page for that area, so the page is also the internal-linking hub the domain
 * was missing.
 */

import Link from "next/link";
import type { LucideIcon } from "lucide-react";
import {
  ArrowRight,
  BadgeCheck,
  Check,
  IndianRupee,
  Languages,
  MapPinned,
} from "lucide-react";

export type FeatureSection = {
  id: string;
  eyebrow: string;
  title: string;
  body: string;
  bullets: string[];
  href: string;
  cta: string;
  tint: string;
  icon: LucideIcon;
  frame: React.ReactNode;
  /**
   * The drill-down: the specifics a buyer wants before committing, laid out
   * under the section as a spec sheet rather than crammed into the bullets.
   *
   * Bullets sell; this proves. The split is deliberate — a reader skimming
   * gets the four bullets, a reader deciding gets the sheet, and neither has
   * to read the other's content. Every entry here has to correspond to
   * something the product actually does today; a spec sheet is the one place
   * on a marketing page where a reader is entitled to assume nothing is
   * aspirational.
   */
  detail: { h: string; p: string }[];
  /** Flip the frame to the left on wide screens, so the page alternates. */
  mirrored?: boolean;
};

/**
 * The spec sheet.
 *
 * Set like the specification block of a quotation, which is the document this
 * whole page is written in the vernacular of: a term on the left of a hairline,
 * its detail beneath, nothing boxed. Boxing each entry would have made twenty
 * cards on a page that already has plenty; hairlines carry the same grouping at
 * a fraction of the visual cost.
 */
function SpecSheet({
  id,
  detail,
  icon: Icon,
}: {
  id: string;
  detail: FeatureSection["detail"];
  icon: LucideIcon;
}) {
  return (
    <div className="lp-rise lp-spec-sheet">
      <header className="lp-spec-head">
        <span className="lp-spec-product-icon"><Icon /></span>
        <span className="lp-spec-mark"><i /><i /><i /></span>
        <span className="lp-spec-title">
          <small>Product depth</small>
          <strong>Everything included</strong>
        </span>
        <span className="lp-spec-count">{detail.length} capabilities</span>
      </header>
      <dl className="lp-spec-grid">
        {detail.map((d, index) => (
          <div key={`${id}-${d.h}`} className="lp-spec-item">
            <span>{String(index + 1).padStart(2, "0")}</span>
            <div>
              <dt>{d.h}</dt>
              <dd>{d.p}</dd>
            </div>
          </div>
        ))}
      </dl>
    </div>
  );
}

export function FeatureBlock({ s, index = 0 }: { s: FeatureSection; index?: number }) {
  const Icon = s.icon;
  return (
    <section
      id={s.id}
      className="lp-feature lp-3d relative scroll-mt-24 py-16 sm:py-24"
      aria-labelledby={`${s.id}-title`}
    >
      <span
        aria-hidden
        className={`lp-glow ${s.tint} ${s.mirrored ? "right-0" : "left-0"} top-10 size-[22rem]`}
      />
      <div
        className={`lp-feature-grid relative grid items-center gap-10 lg:grid-cols-2 lg:gap-16 ${
          s.mirrored ? "lg:[&>*:first-child]:order-2" : ""
        }`}
      >
        <div className="lp-rise lp-feature-copy">
          <div className="lp-chapter-kicker">
            <span className={`lp-chapter-pill ${s.tint}`}>
              <Icon className="size-3" strokeWidth={2.2} />
              {s.eyebrow}
            </span>
            <span className="lp-chapter-rule" aria-hidden />
            <span className="lp-feature-index" aria-hidden>
              {String(index + 1).padStart(2, "0")}
            </span>
          </div>
          <h2
            id={`${s.id}-title`}
            className="lp-feature-title mt-3 text-[26px] leading-tight font-extrabold tracking-tight text-balance text-ink sm:text-[38px]"
          >
            {s.title}
          </h2>
          <p className="mt-3 text-[14.5px] leading-relaxed text-ink-2">{s.body}</p>
          <ul className="mt-4 space-y-2">
            {s.bullets.map((b) => (
              <li key={b} className="flex items-start gap-2 text-[13.5px] leading-relaxed text-ink-2">
                <Check className="mt-0.5 size-4 shrink-0 text-community" strokeWidth={2.4} />
                <span>{b}</span>
              </li>
            ))}
          </ul>
          <Link
            href={s.href}
            className="mt-5 inline-flex min-h-10 items-center gap-1.5 rounded-[12px] border border-line bg-card px-4 text-[13.5px] font-semibold text-ink transition hover:border-brand/30 hover:text-brand"
          >
            {s.cta} <ArrowRight className="size-3.5" />
          </Link>
        </div>

        <div className="lp-tilt lp-feature-frame">{s.frame}</div>
      </div>

      <div className="relative">
        <SpecSheet id={s.id} detail={s.detail} icon={Icon} />
      </div>
    </section>
  );
}

export function StatStrip({
  stats,
}: {
  stats: { value: string; label: string }[];
}) {
  const icons = [BadgeCheck, MapPinned, Languages, IndianRupee];
  return (
    <section className="lp-3d lp-stat-strip py-10">
      <div className="lp-rise grid grid-cols-2 gap-2.5 sm:grid-cols-4">
        {stats.map((s, i) => {
          const Icon = icons[i] ?? BadgeCheck;
          return (
            <div
              key={s.label}
              data-d={String(Math.min(3, i))}
              className="lp-rise lp-stat-card rounded-2xl border border-line bg-card p-4 text-center"
            >
              <span className="lp-stat-icon"><Icon /></span>
              <p className="text-[22px] font-extrabold tracking-tight text-ink sm:text-[26px]">
                {s.value}
              </p>
              <p className="mt-0.5 text-[11.5px] leading-snug text-ink-3">{s.label}</p>
            </div>
          );
        })}
      </div>
    </section>
  );
}
