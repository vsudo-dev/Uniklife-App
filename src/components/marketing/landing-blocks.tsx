/**
 * The four landing sections that used to be written inline in the page.
 *
 * They were JSX in `src/app/page.tsx` — a support trio, the mobile showcase, the
 * closing card and the footer links — which was fine while the page was a fixed
 * document and impossible once it became a reorderable list. A block the
 * renderer can move has to be a component it can address by type.
 *
 * Nothing about how they look changed in the move. Every class name, every
 * wrapper and every comment came across intact; the only difference is that the
 * words now arrive as props.
 */

import Link from "next/link";
import { ArrowRight, ShieldCheck, Smartphone, Sparkles, TrendingUp } from "@/components/ui/icons";
import { MobileFrame } from "@/components/marketing/product-frames";
import { StoreBadges } from "@/components/marketing/store-badges";
import { Emphasis, iconFor, tintFor } from "@/components/marketing/landing-atoms";
import type {
  ClosingContent,
  FooterNavContent,
  MobileContent,
  SupportTrioContent,
} from "@/lib/landing";

/* ------------------------- events · messaging · trust ---------------------- */

export function SupportTrio({ c }: { c: SupportTrioContent }) {
  return (
    <section className="lp-support-section lp-3d" aria-labelledby="more-title">
      <header className="lp-section-head lp-rise">
        <p className="lp-section-overline">
          <span className="lp-section-symbol"><ShieldCheck /></span><span /> {c.overline}
        </p>
        <h2 id="more-title" className="lp-section-display">
          <Emphasis text={c.title} />
        </h2>
        <p>{c.body}</p>
      </header>
      <div className="lp-support-grid">
        {c.cards.map((card, i) => {
          const Icon = iconFor(card.icon);
          return (
            <Link
              key={`${card.title}-${i}`}
              href={card.href}
              data-d={String(Math.min(3, i))}
              className="lp-support-card lp-rise group"
            >
              <span className={`flex size-9 items-center justify-center rounded-xl ${tintFor(card.accent)}`}>
                <Icon className="size-[18px]" strokeWidth={1.9} />
              </span>
              <h3>{card.title}</h3>
              <p>{card.body}</p>
              <ul>
                {card.points.map((p, pi) => (
                  <li key={`${p}-${pi}`}>
                    <span />
                    {p}
                  </li>
                ))}
              </ul>
            </Link>
          );
        })}
      </div>
    </section>
  );
}

/* ------------------------------ mobile showcase ---------------------------- */

export function MobileShowcase({ c }: { c: MobileContent }) {
  return (
    <section className="lp-mobile-showcase lp-3d" aria-labelledby="mobile-title">
      <span aria-hidden className="lp-mobile-beam lp-mobile-beam-a" />
      <span aria-hidden className="lp-mobile-beam lp-mobile-beam-b" />
      <div className="lp-mobile-showcase-grid">
        <div className="lp-rise lp-mobile-copy">
          <span className="lp-mobile-kicker">
            <Smartphone className="size-3" strokeWidth={2.2} /> {c.kicker}
          </span>
          <h2 id="mobile-title">{c.title}</h2>
          {/* Android is live and iOS is not. The badges below say so, but a
              reader who only takes in the paragraph should not come away
              believing there is an iPhone app to download today — which is why
              this copy is worth re-reading whenever it is edited. */}
          <p>{c.body}</p>

          <ul className="lp-mobile-benefits">
            {c.benefits.map((b, i) => (
              <li key={`${b.title}-${i}`}>
                <span>{b.number}</span>
                <div><strong>{b.title}</strong><small>{b.body}</small></div>
              </li>
            ))}
          </ul>

          <div className="lp-mobile-badges">
            <p>{c.badgesLabel}</p>
            <StoreBadges />
          </div>
        </div>

        <div className="lp-mobile-device-stage lp-tilt">
          <span aria-hidden className="lp-device-orbit lp-device-orbit-a" />
          <span aria-hidden className="lp-device-orbit lp-device-orbit-b" />
          <div className="lp-phone-float lp-phone-float-community">
            <i /> {c.floatCommunity}
          </div>
          <MobileFrame />
          <div className="lp-phone-float lp-phone-float-message">
            <span>RK</span>
            <div><strong>{c.floatMessageTitle}</strong><small>{c.floatMessageBody}</small></div>
          </div>
          <div className="lp-phone-float lp-phone-float-ai">
            <Sparkles /><span>{c.floatAi}</span>
          </div>
        </div>
      </div>
    </section>
  );
}

/* ------------------------------- closing card ------------------------------ */

export function ClosingCta({ c }: { c: ClosingContent }) {
  return (
    <section className="lp-closing-section lp-3d">
      {/* One colour layer, not two. This card used to carry a brand-tinted
          gradient AND a blurred brand glow on top of it, which stacked into
          a patch that read as a rendering fault rather than as light. */}
      <div className="lp-closing-card lp-rise">
        <div className="relative">
          <p className="lp-section-overline">
            <span className="lp-section-symbol"><TrendingUp /></span><span /> {c.overline}
          </p>
          <h2><Emphasis text={c.title} /></h2>
          <p>{c.body}</p>
          <div className="lp-closing-actions">
            <Link href={c.primary.href} className="lp-closing-primary">
              {c.primary.label} <ArrowRight className="size-4" />
            </Link>
            <Link href={c.secondary.href} className="lp-closing-secondary">
              {c.secondary.label}
            </Link>
          </div>
        </div>
      </div>
    </section>
  );
}

/* -------------------------------- footer nav ------------------------------- */

export function FooterNav({ c, siteName }: { c: FooterNavContent; siteName: string }) {
  return (
    <nav
      aria-label="Company"
      className="flex flex-wrap items-center justify-center gap-x-5 gap-y-2 pb-12 text-[12.5px] text-ink-3"
    >
      {/* Order matters here in a way it does not elsewhere on the page: Google
          draws sitelinks from what the homepage links to, and About and Contact
          are the two pages it reads to decide who the brand is. They lead by
          default — worth keeping in mind before dragging them down the list. */}
      {c.links.map((l, i) => (
        <Link key={`${l.href}-${i}`} href={l.href} className="hover:text-ink">
          {l.label}
        </Link>
      ))}
      <span className="text-ink-3/70">
        © {new Date().getFullYear()} {siteName || "Uniklife"}
      </span>
    </nav>
  );
}
