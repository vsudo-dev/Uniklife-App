import Link from "next/link";
import { ArrowRight } from "@/components/ui/icons";
import { iconFor } from "@/components/marketing/landing-atoms";
import type { WhyContent } from "@/lib/landing";

export function WhyUniklife({ c }: { c: WhyContent }) {
  return (
    <section className="lp-why lp-3d" aria-labelledby="why-unikbiz-title">
      <span aria-hidden className="lp-why-grid" />
      <span aria-hidden className="lp-why-glow lp-why-glow-blue" />
      <span aria-hidden className="lp-why-glow lp-why-glow-violet" />

      <div className="lp-why-inner">
        <header className="lp-why-header lp-rise">
          {/* No "01" here. The section eyebrow carried one, but there is no
              section 02 — a digit that counts to nothing is decoration
              pretending to be structure. The cards keep their numbers because
              six of them genuinely are a list. */}
          <p className="lp-why-eyebrow">
            <span aria-hidden className="lp-why-eyebrow-rule" />
            {c.eyebrow}
          </p>
          <h2 id="why-unikbiz-title">{c.title}</h2>
          <p className="lp-why-subhead">{c.subhead}</p>
        </header>

        <div className="lp-why-cards">
          {c.cards.map((reason, index) => {
            const Icon = iconFor(reason.icon);

            return (
              <article
                key={`${reason.number}-${index}`}
                className={`lp-why-card lp-why-card-${reason.accent} lp-rise`}
                data-d={String(index % 4)}
              >
                <div className="lp-why-card-top">
                  {/* One mark, not two. The emoji and the icon were sitting
                      side by side as separate tiles, and for four of the six
                      cards they were the same symbol twice — a handshake next
                      to 🤝. The emoji rides the corner of the icon tile
                      instead: both are present, neither is repeated. */}
                  <span className="lp-why-mark">
                    <span className="lp-why-icon" aria-hidden>
                      <Icon />
                    </span>
                    <span className="lp-why-emoji" aria-hidden>
                      {reason.emoji}
                    </span>
                  </span>
                  <span className="lp-why-number">{reason.number}</span>
                </div>
                <h3>{reason.heading}</h3>
                <p className="lp-why-body">{reason.body}</p>
                <span aria-hidden className="lp-why-card-line" />
              </article>
            );
          })}
        </div>

        <footer className="lp-why-closing lp-rise">
          <p>{c.closing}</p>
          <Link href={c.link.href} className="lp-why-link">
            {c.link.label} <ArrowRight aria-hidden />
          </Link>
        </footer>
      </div>
    </section>
  );
}
