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
const HERO_PHOTO = MARKETING_PHOTOS["msme-networking-hero"];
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
 * The photo hero, and nothing else.
 *
 * This used to return a fragment containing BOTH this section and the
 * network-flow block below it, which meant anything placed "after the hero"
 * actually landed two sections down — there was no seam to insert at. They are
 * separate exports now so the page can order them, which is the page's job
 * rather than this file's.
 */
export function CinematicHero() {
  return (
    <>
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
            <Wordmark showTier={false} className="text-white" />
          </Link>
          <nav className="lp-nav-links" aria-label="Landing page">
            <a href="#directory">Network</a>
            <a href="#marketplace">Marketplace</a>
            <a href="#unik-ai">Unik AI</a>
            <Link href="/pricing">Pricing</Link>
            <Link href="/about">About</Link>
          </nav>
          <div className="lp-nav-actions">
            <Link href="/login" className="lp-nav-login">Sign in</Link>
            <Link href="/signup" className="lp-nav-join">
              Join free <ArrowRight className="size-3.5" />
            </Link>
          </div>
        </header>

        <div className="lp-cinema-inner">
          <div className="lp-hero-copy">
            <p className="lp-rise lp-hero-kicker">
              <span aria-hidden /> India&rsquo;s MSME business network
            </p>
            <h1 id="hero-title" className="lp-rise lp-hero-title">
              Meet the people.
              <br /> Build the trust.
              <br /> <em>Grow business together.</em>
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
                alt="Indian MSME owners networking across different trades at a regional business-community meet"
                width={HERO_PHOTO.width}
                height={HERO_PHOTO.height}
                decoding="async"
                className="lp-photo"
              />
              <span><i /> MSME owners connecting nearby</span>
            </div>
            <p className="lp-rise lp-hero-body">
              A verified social network where MSME owners share updates, discover
              businesses, join local communities, message directly and turn the
              right connections into real opportunity.
            </p>

            <div className="lp-rise lp-hero-actions">
              <Link href="/signup" className="lp-hero-primary">
                Join the business network <ArrowRight className="size-4" />
              </Link>
              <Link href="/directory" className="lp-hero-secondary">
                Explore businesses
              </Link>
            </div>

            <div className="lp-rise lp-hero-signals" aria-label="Platform highlights">
              <span><BadgeCheck /> Verified MSME profiles</span>
              <span><MapPinned /> 59 local communities</span>
              <span><MessageCircle /> Direct business messaging</span>
            </div>
          </div>
        </div>

        <a className="lp-scroll-cue" href="#network-flow" aria-label="Scroll to explore the business network">
          <span /> Discover the network
        </a>

        <div className="lp-hero-network-rail" aria-label="Live network highlights">
          <span>
            <i className="lp-rail-icon lp-rail-blue"><BadgeCheck /></i>
            <span><strong>Verified identities</strong><small>Know who is behind the business</small></span>
          </span>
          <span>
            <i className="lp-rail-icon lp-rail-green"><MapPinned /></i>
            <span><strong>District-led discovery</strong><small>Find useful businesses nearby</small></span>
          </span>
          <span>
            <i className="lp-rail-icon lp-rail-violet"><MessageCircle /></i>
            <span><strong>Direct conversations</strong><small>Move from discovery to action</small></span>
          </span>
        </div>
      </section>
    </>
  );
}

/**
 * How discovery turns into a deal.
 *
 * The hero's scroll cue points at `#network-flow`, so this keeps that id.
 */
export function NetworkFlow() {
  return (
    <>
      <section id="network-flow" className="lp-deal-stage" aria-labelledby="flow-title">
        <span aria-hidden className="lp-deal-grid" />
        <span aria-hidden className="lp-aurora lp-aurora-a" />
        <span aria-hidden className="lp-aurora lp-aurora-b" />
        <div className="relative mx-auto grid w-full max-w-6xl items-center gap-12 px-4 py-20 sm:px-6 sm:py-28 lg:grid-cols-[0.86fr_1.14fr] lg:gap-20">
          <div className="lp-rise">
            <p className="lp-section-kicker">
              <span className="lp-kicker-icon"><MapPinned /></span> Built for business relationships
            </p>
            <h2 id="flow-title" className="lp-dark-heading">
              Your next opportunity starts with the right connection.
            </h2>
            <p className="lp-dark-body">
              Discover verified MSMEs by district and trade, follow what they are
              building, then move from a useful conversation to real collaboration.
            </p>
            <ol className="lp-flow-list">
              {[
                ["01", "Discover", "Find the right owners, businesses and communities."],
                ["02", "Connect", "Follow updates and start a direct conversation."],
                ["03", "Collaborate", "Turn trusted relationships into real business."],
              ].map(([n, title, body]) => (
                <li key={title}>
                  <span>{n}</span>
                  <div><strong>{title}</strong><p>{body}</p></div>
                </li>
              ))}
            </ol>
            <Link href="/directory" className="lp-inline-link">
              Browse the business network <ArrowRight className="size-4" />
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

export function EditorialBand() {
  return (
    <section className="lp-editorial lp-3d" aria-labelledby="editorial-title">
      <div className="lp-editorial-image lp-tilt">
        <img
          src={EDITORIAL_PHOTO.src}
          srcSet={EDITORIAL_PHOTO.srcSet}
          sizes="(min-width: 1024px) 54vw, 100vw"
          alt="Indian MSME owners from different trades networking at a district business community session"
          width={EDITORIAL_PHOTO.width}
          height={EDITORIAL_PHOTO.height}
          loading="lazy"
          decoding="async"
          className="lp-photo"
        />
        <span className="lp-editorial-tag"><i /> Made for India&rsquo;s MSMEs</span>
      </div>
      <div className="lp-rise lp-editorial-copy">
        <p className="lp-section-kicker lp-section-kicker-light">
          <span className="lp-kicker-icon"><Users /></span>
          One network, many kinds of business
        </p>
        <h2 id="editorial-title">Different trades. Shared ambition.</h2>
        <p>
          Textile traders, food makers, fabricators, service firms and distributors
          all grow through people they can trust. Unikbiz makes those local business
          relationships visible, searchable and easy to continue online.
        </p>
        <div className="lp-editorial-metrics">
          <span><strong>26</strong> AP districts</span>
          <span><strong>33</strong> Telangana districts</span>
          <span><strong>2</strong> languages throughout</span>
        </div>
      </div>
    </section>
  );
}

const OWNER_OUTCOMES = [
  {
    icon: Users,
    accent: "blue",
    number: "01",
    label: "New customers",
    title: "Be found by people ready to do business.",
    body: "Put your profile, products and proof in front of verified buyers searching by trade, district and need.",
    signal: "Discovery that leads somewhere",
  },
  {
    icon: Building2,
    accent: "green",
    number: "02",
    label: "Reliable partners",
    title: "Find suppliers you can actually trust.",
    body: "Compare real business profiles, GST status, reviews and activity before you spend time on the first call.",
    signal: "Trust before the introduction",
  },
  {
    icon: MessageCircle,
    accent: "violet",
    number: "03",
    label: "Useful connections",
    title: "Meet owners who understand your market.",
    body: "Join district and trade communities, follow updates and continue the right conversations in private.",
    signal: "Relationships beyond contacts",
  },
  {
    icon: BadgeCheck,
    accent: "cyan",
    number: "04",
    label: "Business reputation",
    title: "Make your credibility visible every day.",
    body: "Build a living business identity through verification, catalogue quality, reviews and how you show up on the network.",
    signal: "A profile that earns confidence",
  },
];

export function OwnerNeeds() {
  return (
    <section className="lp-owner-needs lp-3d" aria-labelledby="owner-needs-title">
      <header className="lp-section-head lp-rise">
        <p className="lp-section-overline">
          <span className="lp-section-symbol"><Building2 /></span><span /> Built around real outcomes
        </p>
        <h2 id="owner-needs-title" className="lp-section-display">
          What business owners <em>actually come for.</em>
        </h2>
        <p>
          Not vanity connections. Unikbiz is designed around the four things that
          make a business network worth opening every day.
        </p>
      </header>

      <div className="lp-needs-grid">
        {OWNER_OUTCOMES.map((item, index) => {
          const Icon = item.icon;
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
        <p><strong>Your next useful introduction is already in the network.</strong> Start with a complete business profile.</p>
        <Link href="/signup">Build your business network <ArrowRight /></Link>
      </div>
    </section>
  );
}
