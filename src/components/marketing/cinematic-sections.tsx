import Link from "next/link";
import {
  ArrowRight,
  BadgeCheck,
  Building2,
  Heart,
  MapPinned,
  MessageCircle,
  Send,
  Sparkles,
  Users,
} from "lucide-react";
import { Wordmark } from "@/components/layout/logo";
import { MARKETING_PHOTOS } from "@/components/marketing/photo-manifest";
import { BoldLead, Emphasis, EmphasisLines, iconFor } from "@/components/marketing/landing-atoms";
import type {
  EditorialContent,
  HeroContent,
  NetworkFlowContent,
  OwnerNeedsContent,
} from "@/lib/landing";

/**
 * The landing photography, served from R2 as pre-sized, content-addressed WebP.
 *
 * IT IS NOT `next/image`, DELIBERATELY. OpenNext's image handler resizes only
 * when `env.IMAGES` is bound, and wrangler.jsonc binds `ASSETS` and nothing
 * else — with no IMAGES binding it logs a warning and streams the ORIGINAL
 * bytes back. `<Image fill sizes="100vw">` over a 2 MB PNG therefore sent 2 MB
 * to a phone, as the LCP element, on the page whose entire job is to rank. The
 * component looked like it was optimising and was doing nothing at all.
 *
 * Resizing happens at publish time instead, and the URLs come from a GENERATED
 * manifest rather than from string concatenation here. That is not ceremony:
 * hand-built URLs and a separate upload script drift, and the failure mode is a
 * srcset entry pointing at an object nobody uploaded — a 404 the browser picks
 * silently, at exactly one viewport width, which is close to undebuggable from
 * a bug report. The manifest is written by the same run that does the upload,
 * so the two cannot disagree.
 *
 * Regenerate both with:
 *   node --env-file=.env.local scripts/publish-marketing-images.mjs
 */
const HERO_PHOTO = {
  width: 1536,
  height: 864,
  src: "/marketing/msme-workshop-hero-v2-1536.webp",
  srcSet:
    "/marketing/msme-workshop-hero-v2-640.webp 640w, /marketing/msme-workshop-hero-v2-960.webp 960w, /marketing/msme-workshop-hero-v2-1280.webp 1280w, /marketing/msme-workshop-hero-v2-1536.webp 1536w",
};
const EDITORIAL_PHOTO = MARKETING_PHOTOS["msme-community-network"];

function NetworkPreview() {
  return (
    <div className="lp-network-preview" aria-label="Unikbiz business network preview">
      <span className="lp-live-pill"><i /> Network pulse · live</span>
      <span aria-hidden className="lp-network-halo lp-network-halo-a" />
      <span aria-hidden className="lp-network-halo lp-network-halo-b" />

      <div className="lp-network-profile lp-rise">
        <span className="lp-network-avatar lp-avatar-blue">AT</span>
        <span className="min-w-0 flex-1">
          <strong>Aarohi Textiles</strong>
          <small><MapPinned /> Visakhapatnam · Manufacturer</small>
        </span>
        <span className="lp-verified-chip"><BadgeCheck /> Verified</span>
      </div>

      <article className="lp-network-post lp-rise" data-d="1">
        <header>
          <span className="lp-network-avatar lp-avatar-violet">RK</span>
          <span>
            <strong>Ravi Kumar</strong>
            <small>Precision fabrication · Vijayawada</small>
          </span>
          <BadgeCheck className="lp-post-check" />
        </header>
        <p>
          Met packaging, logistics and electrical partners through our district
          community this week. The right introduction changes everything.
        </p>
        <div className="lp-post-tags">
          <span>#MSMENetwork</span><span>#Vijayawada</span><span>#Manufacturing</span>
        </div>
        <footer>
          <span><Heart /> 84</span>
          <span><MessageCircle /> 18</span>
          <span><Send /> Connect</span>
        </footer>
      </article>

      <div className="lp-community-float lp-rise" data-d="2">
        <span className="lp-community-icon"><Users /></span>
        <span><strong>Hyderabad MSME Circle</strong><small>1,842 members · 24 active now</small></span>
        <ArrowRight />
      </div>

      <div className="lp-match-float lp-rise" data-d="3">
        <Sparkles />
        <span><strong>12 relevant businesses</strong><small>Matched to your category</small></span>
      </div>
    </div>
  );
}

/**
 * The hero's three signals and the rail beneath it are the same three ideas in
 * two registers — verified, local, conversational — so both read their symbol
 * from position rather than from stored content. See the note at the signals.
 */
const HERO_SIGNAL_ICONS = [BadgeCheck, MapPinned, MessageCircle];
const HERO_RAIL_TONE = ["lp-rail-blue", "lp-rail-green", "lp-rail-violet"];

/**
 * The photo hero, and nothing else.
 *
 * This used to return a fragment containing BOTH this section and the
 * network-flow block below it, which meant anything placed "after the hero"
 * actually landed two sections down — there was no seam to insert at. They are
 * separate exports now so the page can order them, which is the page's job
 * rather than this file's.
 */
export function CinematicHero({ c }: { c: HeroContent }) {
  return (
    <>
      {/* No hand-written <link rel="preload"> for the hero photograph: React
          already emits one into <head> from the `fetchPriority="high"` on the
          <img> below, with the identical imageSrcSet/imageSizes. Adding a second
          one changes nothing about when the fetch starts — and if the two ever
          drifted apart it would resolve to a different srcset candidate and pull
          the largest image on the page down twice. */}
      <section className="lp-cinema" aria-labelledby="hero-title">
        {/* Decorative: the same photograph is described by the mobile copy
            below, and a backdrop a sighted reader never consciously registers
            should not be announced twice. */}
        <img
          src={HERO_PHOTO.src}
          srcSet={HERO_PHOTO.srcSet}
          sizes="100vw"
          alt=""
          aria-hidden
          width={HERO_PHOTO.width}
          height={HERO_PHOTO.height}
          fetchPriority="high"
          decoding="async"
          className="lp-photo lp-cinema-image"
        />
        <span aria-hidden className="lp-cinema-shade" />
        <span aria-hidden className="lp-cinema-grain" />
        <span aria-hidden className="lp-cinema-orbit lp-cinema-orbit-a" />
        <span aria-hidden className="lp-cinema-orbit lp-cinema-orbit-b" />

        <header className="lp-nav">
          <Link href="/" aria-label="Unikbiz home">
            {/* Ink on the light nav. The white/on-dark pair was for the old
                photo hero — on the white blur bar it was invisible. */}
            <Wordmark
              showTier={false}
              className="text-slate-900"
              accentClassName="text-brand"
            />
          </Link>
          <nav className="lp-nav-links" aria-label="Landing page">
            {/* In-page anchors must stay plain <a>. next/link intercepts the
                click and routes, which on a "#marketplace" href re-renders the
                route instead of scrolling — the nav would appear to do nothing.
                A stored link is an anchor whenever it starts with "#". */}
            {c.navLinks.map((l) =>
              l.href.startsWith("#") ? (
                <a key={l.href} href={l.href}>{l.label}</a>
              ) : (
                <Link key={l.href} href={l.href}>{l.label}</Link>
              ),
            )}
          </nav>
          <div className="lp-nav-actions">
            <Link href={c.signIn.href} className="lp-nav-login">{c.signIn.label}</Link>
            <Link href={c.join.href} className="lp-nav-join">
              {c.join.label} <ArrowRight className="size-3.5" />
            </Link>
          </div>
        </header>

        <div className="lp-cinema-inner">
          <div className="lp-hero-copy">
            <p className="lp-rise lp-hero-kicker">
              <span aria-hidden /> {c.kicker}
            </p>
            <h1 id="hero-title" className="lp-rise lp-hero-title">
              <EmphasisLines text={c.title} />
            </h1>
            <div className="lp-mobile-hero-photo lp-rise">
              {/* Shown only below 640px (see .lp-mobile-hero-photo), but
                  `display: none` does NOT stop a browser fetching an <img>, so
                  a desktop visitor pays for it too. Rather than fight that,
                  this carries the SAME srcset and sizes as the backdrop above:
                  at every viewport both elements resolve to the identical URL,
                  so it is one download served twice from cache instead of two
                  downloads. On mobile that is the 640, on desktop the 1672 the
                  backdrop already fetched. Zero extra bytes either way. */}
              <img
                src={HERO_PHOTO.src}
                srcSet={HERO_PHOTO.srcSet}
                sizes="100vw"
                alt={c.photoAlt}
                width={HERO_PHOTO.width}
                height={HERO_PHOTO.height}
                decoding="async"
                className="lp-photo"
              />
              <span><i /> {c.photoCaption}</span>
            </div>
            <p className="lp-rise lp-hero-body">{c.body}</p>

            <div className="lp-rise lp-hero-actions">
              <Link href={c.primary.href} className="lp-hero-primary">
                {c.primary.label} <ArrowRight className="size-4" />
              </Link>
              <Link href={c.secondary.href} className="lp-hero-secondary">
                {c.secondary.label}
              </Link>
            </div>

            {/* Icons are positional rather than stored: these three slots mean
                verified / local / conversation, in that order, and letting an
                editor pick a calendar for "Verified MSME profiles" would say
                something the words contradict. The wording is theirs; the
                symbol belongs to the slot. */}
            <div className="lp-rise lp-hero-signals" aria-label="Platform highlights">
              {c.signals.map((s, i) => {
                const Icon = HERO_SIGNAL_ICONS[i] ?? BadgeCheck;
                return <span key={s}><Icon /> {s}</span>;
              })}
            </div>
          </div>

          {/* The stage: a dashboard preview in a brand-shadowed card, with the
              stored rail items floating around it as badge chips. The rail
              carried these three title/body pairs along the hero's bottom edge
              before; same content, promoted to the composition's signature. */}
          <div className="lp-rise lp-hero-stage">
            {/* Three floating slots exist — a composition has edges, and a
                fourth absolutely-positioned chip would land on top of the
                third. Items past the third are not dropped: they render in the
                static row under the frame below, where any number can wrap. */}
            {c.rail.slice(0, 3).map((r, i) => {
              const Icon = HERO_SIGNAL_ICONS[i] ?? BadgeCheck;
              const pos = ["lp-hero-chip-a", "lp-hero-chip-b", "lp-hero-chip-c"][i];
              return (
                <span key={r.title} className={`lp-hero-chip ${pos}`}>
                  <i className={`lp-rail-icon ${HERO_RAIL_TONE[i] ?? "lp-rail-blue"}`}><Icon /></i>
                  {/* Both stored lines render — the body is CMS content an
                      admin edits, and the first cut of these chips silently
                      dropped it. */}
                  <span className="lp-hero-chip-copy">
                    <strong>{r.title}</strong>
                    <small>{r.body}</small>
                  </span>
                </span>
              );
            })}
            {/* The fourth chip mirrors the first stored signal — and only
                exists while that signal does. A hardcoded fallback here
                resurrected copy an admin had deleted, which turns the CMS
                into a suggestion. */}
            {c.signals[0]?.trim() ? (
              <span className="lp-hero-chip lp-hero-chip-d">
                <i className="lp-rail-icon lp-rail-green"><BadgeCheck /></i>
                {c.signals[0]}
              </span>
            ) : null}
            <div className="lp-hero-frame" role="img" aria-label="Preview of the Unikbiz workspace">
              <HeroFrame />
            </div>
            {/* The static row carries EVERY rail item, in order. On wide
                screens the first three hide here because they are already
                floating around the frame, leaving only overflow items; below
                900px the floats are gone entirely, so the row is the rail —
                all items, stored order. Without the duplication, a phone
                showed items four-plus while one-to-three vanished. */}
            {c.rail.length > 0 ? (
              <div
                className={`lp-hero-chip-row${c.rail.length > 3 ? " lp-hero-chip-row-overflow" : ""}`}
              >
                {c.rail.map((r, i) => {
                  const Icon = HERO_SIGNAL_ICONS[i] ?? BadgeCheck;
                  return (
                    <span
                      key={r.title}
                      className={`lp-hero-chip${i < 3 ? " lp-hero-chip-mfirst" : ""}`}
                    >
                      <i className={`lp-rail-icon ${HERO_RAIL_TONE[i] ?? "lp-rail-blue"}`}><Icon /></i>
                      <span className="lp-hero-chip-copy">
                        <strong>{r.title}</strong>
                        <small>{r.body}</small>
                      </span>
                    </span>
                  );
                })}
              </div>
            ) : null}
          </div>

          <a className="lp-scroll-cue" href="#network-flow" aria-label="Scroll to explore the business network">
            <span /> {c.scrollCue}
          </a>
        </div>
      </section>
    </>
  );
}

/**
 * The dashboard preview — the product drawn with divs.
 *
 * A screenshot would be crisper today and wrong tomorrow: it ages with every
 * UI change, ships hundreds of kilobytes as the LCP's neighbour, and needs an
 * image binding the Worker doesn't have. This mock is a few hundred bytes of
 * markup that always matches the current palette, and it deliberately shows
 * the three surfaces the sections below go on to sell: the feed, the
 * marketplace numbers, and a quote moving. Purely decorative — the wrapper
 * carries the accessible name.
 */
function HeroFrame() {
  return (
    <div className="lp-frame" aria-hidden>
      <div className="lp-frame-bar">
        <span /><span /><span />
        <i>unikbiz.com/home</i>
      </div>
      <div className="lp-frame-body">
        <div className="lp-frame-side">
          <span className="lp-frame-dot lp-frame-dot-on" />
          <span className="lp-frame-dot" />
          <span className="lp-frame-dot" />
          <span className="lp-frame-dot" />
        </div>
        <div className="lp-frame-main">
          <div className="lp-frame-stats">
            <div><strong>Requirement</strong><small>Post the exact need</small></div>
            <div><strong>Quotations</strong><small>Compare on one screen</small></div>
            <div><strong>Roadmap</strong><small>Track every real stage</small></div>
          </div>
          <div className="lp-frame-post">
            <span className="lp-frame-avatar">IN</span>
            <div>
              <b>Packaging requirement · Hyderabad</b>
              <p>Food-grade boxes · recurring supply · delivery date set</p>
            </div>
            <em>Open</em>
          </div>
          <div className="lp-frame-quote">
            <span>Price · MOQ · lead time</span>
            <b>Quotation ready ✓</b>
          </div>
        </div>
      </div>
    </div>
  );
}

/**
 * How discovery turns into a deal.
 *
 * The hero's scroll cue points at `#network-flow`, so this keeps that id.
 */
export function NetworkFlow({ c }: { c: NetworkFlowContent }) {
  return (
    <>
      <section id="network-flow" className="lp-deal-stage" aria-labelledby="flow-title">
        <span aria-hidden className="lp-deal-grid" />
        <span aria-hidden className="lp-aurora lp-aurora-a" />
        <span aria-hidden className="lp-aurora lp-aurora-b" />
        <div className="relative mx-auto grid w-full max-w-6xl items-center gap-12 px-4 py-20 sm:px-6 sm:py-28 lg:grid-cols-[0.86fr_1.14fr] lg:gap-20">
          <div className="lp-rise">
            <p className="lp-section-kicker">
              <span className="lp-kicker-icon"><MapPinned /></span> {c.kicker}
            </p>
            <h2 id="flow-title" className="lp-dark-heading">
              <Emphasis text={c.title} />
            </h2>
            <p className="lp-dark-body">{c.body}</p>
            <ol className="lp-flow-list">
              {c.steps.map((s) => (
                <li key={s.title}>
                  <span>{s.number}</span>
                  <div><strong>{s.title}</strong><p>{s.body}</p></div>
                </li>
              ))}
            </ol>
            <Link href={c.link.href} className="lp-inline-link">
              {c.link.label} <ArrowRight className="size-4" />
            </Link>
          </div>
          <div className="lp-deal-visual lp-network-visual">
            <NetworkPreview />
          </div>
        </div>
      </section>
    </>
  );
}

export function EditorialBand({ c }: { c: EditorialContent }) {
  return (
    <section className="lp-editorial lp-3d" aria-labelledby="editorial-title">
      <div className="lp-editorial-image lp-tilt">
        <img
          src={EDITORIAL_PHOTO.src}
          srcSet={EDITORIAL_PHOTO.srcSet}
          sizes="(min-width: 1024px) 54vw, 100vw"
          alt={c.photoAlt}
          width={EDITORIAL_PHOTO.width}
          height={EDITORIAL_PHOTO.height}
          loading="lazy"
          decoding="async"
          className="lp-photo"
        />
        <span className="lp-editorial-tag"><i /> {c.tag}</span>
      </div>
      <div className="lp-rise lp-editorial-copy">
        <p className="lp-section-kicker lp-section-kicker-light">
          <span className="lp-kicker-icon"><Users /></span>
          {c.kicker}
        </p>
        <h2 id="editorial-title"><Emphasis text={c.title} /></h2>
        <p>{c.body}</p>
        <div className="lp-editorial-metrics">
          {c.metrics.map((m) => (
            <span key={m.label}><strong>{m.value}</strong> {m.label}</span>
          ))}
        </div>
      </div>
    </section>
  );
}

export function OwnerNeeds({ c }: { c: OwnerNeedsContent }) {
  return (
    <section className="lp-owner-needs lp-3d" aria-labelledby="owner-needs-title">
      <header className="lp-section-head lp-rise">
        <p className="lp-section-overline">
          <span className="lp-section-symbol"><Building2 /></span><span /> {c.overline}
        </p>
        <h2 id="owner-needs-title" className="lp-section-display">
          <Emphasis text={c.title} />
        </h2>
        <p>{c.body}</p>
      </header>

      <div className="lp-needs-grid">
        {c.cards.map((item, index) => {
          const Icon = iconFor(item.icon);
          return (
            <article
              key={item.label}
              className={`lp-need-card lp-need-${item.accent} lp-rise`}
              data-d={String(index % 4)}
            >
              <header>
                <span className="lp-need-icon"><Icon /></span>
                <span className="lp-need-number">{item.number}</span>
              </header>
              <p className="lp-need-label">{item.label}</p>
              <h3>{item.title}</h3>
              <p className="lp-need-body">{item.body}</p>
              <footer><i /> {item.signal}</footer>
            </article>
          );
        })}
      </div>

      <div className="lp-needs-action lp-rise">
        <p><BoldLead text={c.closing} /></p>
        <Link href={c.cta.href}>{c.cta.label} <ArrowRight /></Link>
      </div>
    </section>
  );
}
