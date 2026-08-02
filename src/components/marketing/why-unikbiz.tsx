import Link from "next/link";
import {
  ArrowRight,
  GraduationCap,
  Handshake,
  ShieldCheck,
  Smartphone,
  Store,
  Users,
} from "lucide-react";

const REASONS = [
  {
    number: "01",
    emoji: "🤝",
    icon: Handshake,
    accentClass: "lp-why-card-blue",
    heading: "Your next order shouldn't depend on who you already know.",
    body: "Most of us survive on the same four or five buyers. One of them slows down and the whole month is gone. Unikbiz puts your business in front of people posting real requirements today — with a quantity, a budget and a closing date.",
  },
  {
    number: "02",
    emoji: "🧭",
    icon: Users,
    accentClass: "lp-why-card-green",
    heading: "A room full of people who understand your business.",
    body: "Not strangers. Owners from your district and your trade, who know exactly what a delayed payment does to a Friday evening. Introductions here arrive with context — the communities you share, the people you both already know.",
  },
  {
    number: "03",
    emoji: "🎓",
    icon: GraduationCap,
    accentClass: "lp-why-card-violet",
    heading: "Nobody ever sat us down and taught us this.",
    body: "Most of us learned the business from our father, or from mistakes that cost real money. Short, practical lessons on pricing without discounting, GST, exports and hiring — made for an owner who can find twenty minutes, not twenty hours.",
  },
  {
    number: "04",
    emoji: "🛡️",
    icon: ShieldCheck,
    accentClass: "lp-why-card-amber",
    heading: "You have been cheated before. So have we.",
    body: "A fake order. A cheque that bounced. A buyer who stopped answering the day after delivery. Every profile here carries GST verification, business hours, reviews and a trust score built from real behaviour — so you know who you are dealing with before you load the truck.",
  },
  {
    number: "05",
    emoji: "✨",
    icon: Store,
    accentClass: "lp-why-card-cyan",
    heading: "Fifteen years of work deserves more than a WhatsApp status.",
    body: "You built something. Show it. Post the new machine, the finished order, the first export consignment — to an audience that is actually looking for what you make, not scrolling past it.",
  },
  {
    number: "06",
    emoji: "📱",
    icon: Smartphone,
    accentClass: "lp-why-card-rose",
    heading: "Social media grew up without us.",
    body: "Filters, reels, dance trends — all of it built for somebody else's life. We wanted a feed where a 48-year-old fabricator in Nizamabad feels completely at home posting a photograph of a finished job. This one is ours.",
  },
] as const;

export function WhyUnikbiz() {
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
            Why we built Unikbiz
          </p>
          <h2 id="why-unikbiz-title">
            Running a business here is lonelier than it should be.
          </h2>
          <p className="lp-why-subhead">
            Six things we kept hearing from owners. Each one became part of the product.
          </p>
        </header>

        <div className="lp-why-cards">
          {REASONS.map((reason, index) => {
            const Icon = reason.icon;

            return (
              <article
                key={reason.number}
                className={`lp-why-card ${reason.accentClass} lp-rise`}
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
          <p>Every one of these came from a conversation, not a whiteboard.</p>
          <Link href="/about" className="lp-why-link">
            Read why we started <ArrowRight aria-hidden />
          </Link>
        </footer>
      </div>
    </section>
  );
}
