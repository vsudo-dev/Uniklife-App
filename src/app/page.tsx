import type { Metadata } from "next";
import Link from "next/link";
import {
  ArrowRight,
  Building2,
  CalendarDays,
  GraduationCap,
  LayoutGrid,
  MessagesSquare,
  ShieldCheck,
  Smartphone,
  Sparkles,
  Store,
  TrendingUp,
  Users,
} from "lucide-react";
import { HomeGate } from "@/components/marketing/home-gate";
import { Reveal } from "@/components/marketing/reveal";
import {
  FeatureBlock,
  StatStrip,
  type FeatureSection,
} from "@/components/marketing/landing-sections";
import {
  AiFrame,
  CommunitiesFrame,
  DirectoryFrame,
  GrowthFrame,
  LearningFrame,
  MobileFrame,
  RfqFrame,
  WorkspaceFrame,
} from "@/components/marketing/product-frames";
import { QuoteDesk } from "@/components/marketing/quote-desk";
import { DistrictMarquee } from "@/components/marketing/district-marquee";
import { StoreBadges } from "@/components/marketing/store-badges";
import { Wordmark } from "@/components/layout/logo";
import { fetchSeoSettings } from "@/lib/seo";

/**
 * The public homepage.
 *
 * THIS PAGE USED TO BE `redirect("/login")`, and that one line was why the site
 * had almost no presence in Google.
 *
 * The chain it created: the sitemap submits `/` at priority 1 → Googlebot
 * requests it → 307 to `/login` → which robots.txt explicitly Disallows. The
 * single most important URL on the domain resolved into a blocked one, so
 * Google was left with no page describing what Unikbiz is. That is why the AI
 * Overview for "unikbiz.com" said the domain was "displaying basic registrar
 * records… lacking an active, well-known public website" — from a crawler's
 * point of view that was accurate. Only /faq and /terms had been indexed,
 * because they were the only reachable pages with prose on them.
 *
 * A login wall is a reasonable product decision. Applying it to the root URL is
 * not: the root is the address people type, link to and share, and it has to
 * answer "what is this" without an account. Members still land on the feed —
 * HomeGate moves them as soon as a session is confirmed — so login-first
 * behaviour is preserved for everyone who has an account, and only anonymous
 * visitors and crawlers see this page.
 *
 * Everything below is server-rendered. The 3D scroll is CSS layered on top of
 * content that is already in the HTML, never a condition of it appearing.
 */

export const metadata: Metadata = {
  /**
   * `absolute` rather than a plain string, so the layout's "%s · Unikbiz"
   * template cannot touch it either way.
   *
   * The brand leads deliberately: the query this page has to win is
   * "unikbiz", and the title is the strongest signal for it. Elsewhere the
   * template appends the brand — which is also why page titles must NOT repeat
   * it themselves; doing that produced "Sign in · Unikbiz · Unikbiz".
   */
  title: { absolute: "Unikbiz — India's Business Operating System" },
  description:
    "Unikbiz is where Indian businesses connect, trade and grow — verified business profiles, a marketplace with live requirements and quotations, district communities, events, courses and an AI copilot trained on your own business data.",
  alternates: { canonical: "/" },
  openGraph: {
    title: "Unikbiz — India's Business Operating System",
    description:
      "Verified business profiles, RFQs and quotations, district communities, events, learning and an AI copilot. Built for Indian MSMEs.",
    url: "/",
    type: "website",
  },
};

const SECTIONS: FeatureSection[] = [
  {
    id: "directory",
    eyebrow: "Directory",
    icon: Building2,
    tint: "bg-brand/10 text-brand",
    title: "Find businesses you can check before you call",
    body: "Every profile carries the things you actually want to know before spending a phone call: GST verification status, trade category, city, catalogue and a trust score built from real activity rather than a self-description.",
    bullets: [
      "GST-verified badges, so you know who has been checked",
      "Filter by category, district and verification state",
      "Full catalogue, certifications and business hours on the profile",
      "Trust score from real platform behaviour, not a paid tier",
    ],
    href: "/directory",
    cta: "Browse the directory",
    frame: <DirectoryFrame />,
    detail: [
      {
        h: "GST verification",
        p: "A business submits its GSTIN and the profile carries a verified badge once it clears. Unverified profiles are not hidden — they are simply not badged, so you can tell the difference at a glance instead of assuming.",
      },
      {
        h: "Filters that match how you actually search",
        p: "Narrow by trade category, by district across Andhra Pradesh and Telangana, and by verification state. The three together answer the real question: who near me, in this trade, has been checked.",
      },
      {
        h: "Catalogue on the profile",
        p: "Products sit on the business profile with photographs, specifications and pricing where the seller has published it, so you can judge fit before opening a conversation.",
      },
      {
        h: "Trust score",
        p: "Computed from platform behaviour — profile completeness, verification, response rate, activity and reviews. It cannot be bought, and upgrading a plan does not move it.",
      },
      {
        h: "Business hours and location",
        p: "Opening hours by day, address and district, so a call at 8pm or a drive to the wrong city is avoidable.",
      },
      {
        h: "Certifications and reviews",
        p: "ISO and trade certifications listed on the profile, alongside reviews left by businesses that have actually dealt with them.",
      },
    ],
  },
  {
    id: "marketplace",
    eyebrow: "Marketplace",
    icon: Store,
    tint: "bg-market/10 text-market",
    title: "Post what you need. Compare what comes back.",
    body: "A requirement goes out with quantity, budget, delivery city and a closing date. Suppliers send structured quotations rather than a WhatsApp forward, and you compare them side by side before awarding the work.",
    bullets: [
      "Requirements reach the whole network and your district first",
      "Quotations arrive with price, lead time and terms in one shape",
      "Award one and the rest decline automatically, with a reason",
      "Edit or withdraw your own requirement while it is still open",
      "Track every deal from awarded through to delivered",
    ],
    href: "/marketplace",
    cta: "See open requirements",
    frame: <RfqFrame />,
    mirrored: true,
    detail: [
      {
        h: "What a requirement carries",
        p: "Title and description, quantity, budget, delivery city and a closing date. The closing date matters more than it looks — it is what turns an open-ended enquiry into something suppliers will actually prioritise.",
      },
      {
        h: "Quotations arrive in one shape",
        p: "Price, lead time, terms and notes, in the same fields every time. That is what makes side-by-side comparison possible; a folder of PDFs and WhatsApp forwards is not comparable, only readable.",
      },
      {
        h: "Awarding closes the loop",
        p: "You award one quotation. The others are declined automatically with a reason, so nobody is left waiting on a reply that was never coming — which is the single most common complaint about how sourcing works today.",
      },
      {
        h: "Edit or withdraw your own requirement",
        p: "A requirement that is still open can be corrected or taken down. Withdrawn requirements stop accepting quotations immediately and disappear from the marketplace, rather than sitting there collecting replies you will never read.",
      },
      {
        h: "Revise or withdraw your own quotation",
        p: "Priced too high, or the lead time changed? Revise the quotation while the requirement is open, or withdraw it. Both sides of the deal can correct themselves.",
      },
      {
        h: "Your district first, then the network",
        p: "Requirements reach the whole platform, with businesses in your district surfaced first — local supply is usually cheaper to ship and easier to chase.",
      },
      {
        h: "Deal tracking after the award",
        p: "An awarded requirement keeps its state through to delivered, so the marketplace is a record of what you bought and from whom rather than only a place to ask.",
      },
      {
        h: "Everything manageable from the workspace",
        p: "Your requirements and your quotations are listed in one place with their current state, so nothing is only findable by scrolling back through a feed.",
      },
    ],
  },
  {
    id: "communities",
    eyebrow: "Communities",
    icon: Users,
    tint: "bg-community/10 text-community",
    title: "The people near you, not just the people online",
    body: "Communities are organised by district and by trade across Andhra Pradesh and Telangana — all 26 AP districts and all 33 in Telangana — so the businesses you meet are ones you can actually visit.",
    bullets: [
      "Every district in both states, plus trade-specific groups",
      "Group chat, discussions and community-hosted events",
      "See how many communities you share with someone before connecting",
      "Member directories with roles and businesses",
    ],
    href: "/communities",
    cta: "Find your district",
    frame: <CommunitiesFrame />,
    detail: [
      {
        h: "Every district in both states",
        p: "All 26 districts of Andhra Pradesh and all 33 of Telangana have a community, whether or not anyone has joined yet. A district is not created once it is popular — it is there waiting for the first member.",
      },
      {
        h: "Trade communities alongside places",
        p: "Textiles, construction, food processing, electronics and the rest. Most businesses belong to one district and one or two trades, which is exactly the overlap that produces introductions.",
      },
      {
        h: "Group chat and discussions",
        p: "A running conversation per community, and threaded discussions for the questions that deserve to stay findable rather than scroll away.",
      },
      {
        h: "Community-hosted events",
        p: "A community can host a sourcing meet or a networking session, with registration and reminders handled in the app rather than in a spreadsheet.",
      },
      {
        h: "Shared communities on every profile",
        p: "Before you connect with someone you can see how many communities you already share. It is a small number that does a lot of work: it is the difference between a cold approach and a warm one.",
      },
      {
        h: "Member directories",
        p: "Who is in the community, what they do, and which business they belong to — browsable, so the community is a list of people and not only a chat window.",
      },
    ],
  },
  {
    id: "unik-ai",
    eyebrow: "Unik AI",
    icon: Sparkles,
    tint: "bg-ai/10 text-ai",
    title: "A copilot that has actually read your business",
    body: "Unik AI answers from a live snapshot of your own account — your catalogue, your open requirements, your quotations, your network and your reply speed — so it quotes your real numbers instead of inventing plausible ones.",
    bullets: [
      "Grounded in your data; it says what is missing rather than guessing",
      "Search the platform: businesses, products, RFQs, events, courses",
      "Answers in English, Telugu, or the mix you write in",
      "Named agents you can talk to, pinned in your messages",
      "Thirty days of history you can reopen, rename or delete",
    ],
    href: "/explore",
    cta: "See what it can do",
    frame: <AiFrame />,
    mirrored: true,
    detail: [
      {
        h: "Grounded in your own account",
        p: "Every answer is built against a live snapshot of your business — catalogue, open requirements, quotations sent and received, connections, reply speed. It quotes your real numbers because it is reading them, not estimating them.",
      },
      {
        h: "It tells you what it does not know",
        p: "Where your data is thin, it says so and points at the gap instead of filling it with something plausible. A confident wrong number about your own business is worse than no number.",
      },
      {
        h: "Search across the whole platform",
        p: "Businesses, products, open requirements, events and courses — ask in a sentence rather than working three sets of filters.",
      },
      {
        h: "English, Telugu, or the mix you write in",
        p: "Including the mix — most business conversation in these two states is neither language purely, and it answers in whatever you used.",
      },
      {
        h: "Named agents, pinned in messages",
        p: "Agents sit at the top of your message list like a contact. You open a thread, it remembers the conversation, and it types while it thinks — the same shape as talking to a person, because that is the only interface everybody already knows.",
      },
      {
        h: "Streaming answers",
        p: "Text arrives as it is generated rather than after a blank wait, on the web and in the app both.",
      },
      {
        h: "Thirty days of history",
        p: "Threads are kept for thirty days and can be reopened, renamed or deleted. Deleted means deleted, not hidden.",
      },
    ],
  },
  {
    id: "learning",
    eyebrow: "Learning",
    icon: GraduationCap,
    tint: "bg-learn/10 text-learn",
    title: "Courses for owners, not for students",
    body: "Practical material on generating leads, closing without discounting, building a team that runs without you, and handling exports — taught through real SME examples rather than theory.",
    bullets: [
      "Structured courses with modules, lessons and progress tracking",
      "Built around Indian SME realities: GST, exports, local sourcing",
      "Learn on the web or in the Android app, progress stays in sync",
    ],
    href: "/learning",
    cta: "Browse courses",
    frame: <LearningFrame />,
    detail: [
      {
        h: "Structured, not a video dump",
        p: "Each course is built from modules and lessons in an order that assumes you will be interrupted — progress is saved per lesson, so picking it back up on a Tuesday evening does not mean finding your place again.",
      },
      {
        h: "Written for Indian SME reality",
        p: "GST, export documentation, local sourcing, working capital and family-run team structures. The material assumes the constraints you actually operate under.",
      },
      {
        h: "Progress follows you across devices",
        p: "Start a lesson on the web at the office, finish it on the phone. Progress lives on your account, not in the browser you happened to use.",
      },
      {
        h: "Learning counts toward standing",
        p: "Completing courses feeds the same reputation that community and marketplace activity does, so time spent learning is visible rather than private.",
      },
    ],
  },
  {
    id: "workspace",
    eyebrow: "Workspace",
    icon: LayoutGrid,
    tint: "bg-brand/10 text-brand",
    title: "One index for everything you own here",
    body: "Every platform of any size eventually hides something. The workspace is the deliberate answer to that: a single screen grouping all of Unikbiz into six headings, so nothing is reachable only by remembering where it was.",
    bullets: [
      "Six groups — Connect, Deal, Learn, Grow, Rewards, Account",
      "Your requirements and quotations with their live state",
      "Billing, security, language and support in one place",
      "The same six groups in the app, in the same order",
    ],
    href: "/workspace",
    cta: "See the workspace",
    frame: <WorkspaceFrame />,
    detail: [
      {
        h: "Connect",
        p: "Communities and events — the two places where people who do not yet know you are.",
      },
      {
        h: "Deal",
        p: "Your profile, your business pages, the marketplace and the directory. Everything that either wins work or finds it.",
      },
      {
        h: "Learn",
        p: "Courses, with your progress across all of them on one screen.",
      },
      {
        h: "Grow",
        p: "Analytics and Unik AI, grouped together on purpose: one tells you what happened, the other helps you decide what to do about it.",
      },
      {
        h: "Rewards",
        p: "The leaderboard and invite & earn — standing you have built, and standing you can build by bringing others.",
      },
      {
        h: "Account",
        p: "Billing and plan, security and sessions, language, sync and support. The administrative half of the product, kept out of the way but never more than one screen away.",
      },
    ],
  },
  {
    id: "growth",
    eyebrow: "Analytics & standing",
    icon: TrendingUp,
    tint: "bg-events/10 text-events",
    title: "Numbers on your own business, not vanity counts",
    body: "Views, engagement, network growth and where the traffic came from — over any window from today to ninety days, exportable, with a plain-language health reading rather than only a chart.",
    bullets: [
      "Windows from today to 90 days, on every metric",
      "Traffic, content, network and insights, each on its own tab",
      "Export the live numbers to CSV whenever you want them",
      "Leaderboard standing built from real activity, never purchased",
    ],
    href: "/analytics",
    cta: "See what gets measured",
    frame: <GrowthFrame />,
    mirrored: true,
    detail: [
      {
        h: "Five time windows",
        p: "Today, 7, 14, 30 and 90 days. The same metric across two windows is usually more useful than any single number, which is why switching is one tap and not a settings screen.",
      },
      {
        h: "Views, split by what was viewed",
        p: "Profile views, post views, product views and business views counted separately. A spike in product views and a spike in profile views mean different things and deserve different responses.",
      },
      {
        h: "Engagement and publishing side by side",
        p: "Post engagement against posts published, so the question 'is it working, or am I just posting more' has an answer.",
      },
      {
        h: "Traffic, content, network, insights",
        p: "Four tabs beyond the overview: where people came from, which posts and products earned attention, how the network grew, and notes on what changed.",
      },
      {
        h: "CSV export",
        p: "Every live metric, exported as you see it. Your numbers should not be trapped in someone else's dashboard.",
      },
      {
        h: "Reputation from six kinds of activity",
        p: "Posts, community participation, marketplace dealing, directory presence, learning and events all feed points. Because it draws from six sources, no single activity can be farmed into a rank.",
      },
      {
        h: "Invite & earn",
        p: "Invite business owners and track signups, activations, and cash and gift rewards, with an invite leaderboard of its own. Activations, not signups, are what count — an invited account that never trades earns nothing.",
      },
      {
        h: "Cloud data only",
        p: "Nothing on this screen is seeded, sampled or demonstrative. If a number is zero it is because it is zero.",
      },
    ],
  },
];

const STATS = [
  { value: "59", label: "District & trade communities" },
  { value: "GST", label: "Verification on business profiles" },
  { value: "EN + తె", label: "English and Telugu throughout" },
  { value: "₹", label: "Priced and paid in rupees" },
];

export default async function RootPage() {
  const seo = await fetchSeoSettings();

  return (
    <>
      {/* Signed-in members never see this — they are moved to the feed. */}
      <HomeGate />
      {/* Adds the reveal class where the browser cannot drive the animation
          off the scroll timeline itself. Gates nothing. */}
      <Reveal />

      {/* ── Hero ───────────────────────────────────────────────────────────
          Full-bleed ink, because the desk needs a surface to sit on and the
          rest of the page is paper. This is the only dark band on the page —
          spending the boldness in one place. */}
      <div className="lp-ink lp-desk relative overflow-hidden">
        {/* Drifting colour, so the one dark band on the page reads as lit
            rather than flat. Two layers on coprime durations never resync. */}
        <span aria-hidden className="lp-aurora lp-aurora-a" />
        <span aria-hidden className="lp-aurora lp-aurora-b" />

        <div className="relative mx-auto grid w-full max-w-6xl items-center gap-10 px-4 pt-10 pb-16 sm:px-6 sm:pt-14 sm:pb-24 lg:grid-cols-[1.05fr_1fr] lg:gap-16">
          <div>
            {/* The wordmark, because this is the one page a visitor may reach
                without ever seeing the app chrome. */}
            <Wordmark showTier={false} className="lp-rise mb-7 text-white" />

            {/* The positioning line. The single piece of ambient motion in the
                copy points at the sentence the page most wants read. */}
            <p className="lp-rise inline-flex items-center gap-2 rounded-full border border-white/15 bg-white/[0.06] px-3 py-1.5">
              <span className="size-1.5 rounded-full bg-amber-400" aria-hidden />
              <span className="lp-claim text-[12px] font-bold tracking-[0.02em] sm:text-[13px]">
                India&rsquo;s first business social networking platform
              </span>
            </p>
            <p className="lp-rise mt-3 text-[11.5px] font-bold tracking-[0.16em] text-amber-400/90 uppercase">
              For businesses in Andhra Pradesh &amp; Telangana
            </p>
            <h1 className="lp-rise mt-3 text-[34px] leading-[1.05] font-extrabold tracking-[-0.02em] text-balance text-white sm:text-[52px]">
              Your next order is
              <br className="hidden sm:block" /> already being quoted
            </h1>
            <p className="lp-rise lp-muted mt-4 max-w-xl text-[15px] leading-relaxed sm:text-[17px]">
              Unikbiz is where Indian businesses post what they need, receive
              real quotations from verified suppliers, and award the work —
              alongside the directory, communities, events and learning that
              bring the buyers in the first place.
            </p>

            <div className="lp-rise mt-7 flex flex-wrap items-center gap-2.5">
              <Link
                href="/signup"
                className="inline-flex min-h-12 items-center gap-1.5 rounded-[14px] bg-amber-500 px-6 text-[14.5px] font-bold text-slate-950 transition hover:bg-amber-400"
              >
                Create your free account <ArrowRight className="size-4" />
              </Link>
              <Link
                href="/marketplace"
                className="inline-flex min-h-12 items-center rounded-[14px] border border-white/20 px-5 text-[14px] font-semibold text-white transition hover:bg-white/10"
              >
                See open requirements
              </Link>
            </div>
            <p className="lp-rise lp-muted mt-3.5 text-[12.5px]">
              Free to join ·{" "}
              <Link href="/login" className="font-semibold text-amber-400 hover:underline">
                Already a member? Sign in
              </Link>
            </p>
          </div>

          <div className="lp-float">
            <QuoteDesk />
          </div>
        </div>
      </div>

      {/* Real district names, moving. A graphic and a fact at once. */}
      <DistrictMarquee />

      <main className="mx-auto w-full max-w-6xl overflow-x-clip px-4 sm:px-6">
        <StatStrip stats={STATS} />

        {/* ── How a deal actually happens ───────────────────────────────
            Numbered, and numbered nowhere else on this page. These four are a
            real sequence — you cannot award before you receive — so the digits
            carry information rather than decoration. */}
        <section className="lp-3d py-14 sm:py-20" aria-labelledby="flow-title">
          <h2
            id="flow-title"
            className="lp-rise max-w-2xl text-[24px] leading-tight font-extrabold tracking-tight text-balance text-ink sm:text-[32px]"
          >
            How a deal actually happens here
          </h2>
          <ol className="mt-8 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {[
              ["Post", "Say what you need, how many, your budget and where it ships. Two minutes."],
              ["Receive", "Verified suppliers send structured quotations — price, lead time, terms."],
              ["Compare", "Everything in one shape, side by side. No PDFs to open, no forwards to chase."],
              ["Award", "Pick one. The others decline automatically with a reason, and the work begins."],
            ].map(([t, b], i) => (
              <li
                key={t}
                data-d={String(Math.min(3, i))}
                className="lp-rise rounded-2xl border border-line bg-card p-5"
              >
                <span className="lp-step-n block text-[30px]">
                  {String(i + 1).padStart(2, "0")}
                </span>
                <h3 className="mt-2 text-[15px] font-bold tracking-tight text-ink">{t}</h3>
                <p className="mt-1.5 text-[13px] leading-relaxed text-ink-3">{b}</p>
              </li>
            ))}
          </ol>
        </section>

        {/* ── Feature sections ─────────────────────────────────────────── */}
        {SECTIONS.map((s) => (
          <FeatureBlock key={s.id} s={s} />
        ))}

        {/* ── Events + Messaging, paired ───────────────────────────────── */}
        <section className="lp-3d py-14 sm:py-20" aria-labelledby="more-title">
          <h2
            id="more-title"
            className="lp-rise text-center text-[24px] font-extrabold tracking-tight text-ink sm:text-[32px]"
          >
            And the parts that hold it together
          </h2>
          <div className="mt-8 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {[
              {
                icon: CalendarDays,
                tint: "bg-events/10 text-events",
                t: "Events",
                b: "Sourcing meets, networking sessions and trade gatherings — hosted by businesses and by communities.",
                points: [
                  "Register in the app; the reminder finds you",
                  "Hosted by a business or by a district community",
                  "Attendee list, so you know who is worth meeting",
                ],
                href: "/events",
              },
              {
                icon: MessagesSquare,
                tint: "bg-msg/10 text-msg",
                t: "Messaging",
                b: "Talk to a supplier or a buyer directly, with the objects of a deal built into the conversation.",
                points: [
                  "Quotations, product cards and invites are messages, not attachments",
                  "Real-time delivery and read state on web and app",
                  "Agents pinned at the top, alongside people",
                ],
                href: "/explore",
              },
              {
                icon: ShieldCheck,
                tint: "bg-community/10 text-community",
                t: "Verification & trust",
                b: "The signals that decide whether a stranger is worth a phone call.",
                points: [
                  "GST checks with a badge you can see before you write",
                  "Certifications, business hours and reviews on the profile",
                  "Trust score from behaviour — a paid plan does not raise it",
                ],
                href: "/directory",
              },
            ].map((c, i) => {
              const Icon = c.icon;
              return (
                <Link
                  key={c.t}
                  href={c.href}
                  data-d={String(Math.min(3, i))}
                  className="lp-rise group rounded-2xl border border-line bg-card p-5 transition hover:border-brand/30 hover:shadow-soft"
                >
                  <span className={`flex size-9 items-center justify-center rounded-xl ${c.tint}`}>
                    <Icon className="size-[18px]" strokeWidth={1.9} />
                  </span>
                  <h3 className="mt-3 text-[15px] font-bold tracking-tight text-ink group-hover:text-brand">
                    {c.t}
                  </h3>
                  <p className="mt-1.5 text-[13px] leading-relaxed text-ink-3">{c.b}</p>
                  <ul className="mt-3 space-y-1.5 border-t border-line pt-3">
                    {c.points.map((p) => (
                      <li key={p} className="flex items-start gap-2 text-[12px] leading-relaxed text-ink-3">
                        <span className="mt-1.5 size-1 shrink-0 rounded-full bg-ink-3/50" />
                        {p}
                      </li>
                    ))}
                  </ul>
                </Link>
              );
            })}
          </div>
        </section>

        {/* ── Mobile app ───────────────────────────────────────────────── */}
        <section className="lp-3d relative py-14 sm:py-20" aria-labelledby="mobile-title">
          <span aria-hidden className="lp-glow top-16 right-0 size-[20rem] bg-ai/15" />
          <div className="relative grid items-center gap-10 lg:grid-cols-2 lg:gap-14">
            <div className="lp-rise">
              <span className="inline-flex items-center gap-1.5 rounded-full bg-ai/10 px-2.5 py-1 text-[10.5px] font-extrabold tracking-[0.1em] text-ai uppercase">
                <Smartphone className="size-3" strokeWidth={2.2} /> Mobile apps
              </span>
              <h2
                id="mobile-title"
                className="mt-3 text-[24px] leading-tight font-extrabold tracking-tight text-balance text-ink sm:text-[32px]"
              >
                Launching soon, in your pocket
              </h2>
              <p className="mt-3 text-[14.5px] leading-relaxed text-ink-2">
                Not a wrapper around the website — native apps with the feed,
                marketplace, communities, messaging and Unik AI, built for one
                hand and a patchy connection. Android is live today; iPhone and
                iPad follow in the coming days.
              </p>
              <ul className="mt-4 space-y-2">
                {[
                  "Post requirements and answer quotations from anywhere",
                  "Messages and notifications in real time",
                  "Unik AI with streaming answers and chat history",
                  "Updates delivered in-app, no store wait",
                ].map((b) => (
                  <li key={b} className="flex items-start gap-2 text-[13.5px] text-ink-2">
                    <span className="mt-1.5 size-1.5 shrink-0 rounded-full bg-ai" />
                    {b}
                  </li>
                ))}
              </ul>

              <div className="lp-ink mt-6 rounded-2xl p-4">
                <p className="mb-3 text-[11px] font-bold tracking-[0.12em] text-white/55 uppercase">
                  Get the app
                </p>
                <StoreBadges />
              </div>
            </div>
            <div className="lp-tilt">
              <MobileFrame />
            </div>
          </div>
        </section>

        {/* ── Closing CTA ──────────────────────────────────────────────── */}
        <section className="lp-3d py-14 sm:py-20">
          {/* One colour layer, not two. This card used to carry a brand-tinted
              gradient AND a blurred brand glow on top of it, which stacked into
              a patch that read as a rendering fault rather than as light. */}
          <div className="lp-rise relative overflow-hidden rounded-3xl border border-line bg-gradient-to-br from-brand/[0.10] via-card to-ai/[0.08] p-8 text-center sm:p-14">
            <div className="relative">
              <h2 className="text-[26px] leading-tight font-extrabold tracking-tight text-balance text-ink sm:text-[36px]">
                Start where your next customer already is
              </h2>
              <p className="mx-auto mt-3 max-w-xl text-[14.5px] leading-relaxed text-ink-2">
                Creating an account is free. Add your business, list what you
                sell, and start answering the requirements already open on the
                marketplace.
              </p>
              <div className="mt-6 flex flex-wrap items-center justify-center gap-2.5">
                <Link
                  href="/signup"
                  className="inline-flex min-h-11 items-center gap-1.5 rounded-[14px] bg-brand px-6 text-[14.5px] font-semibold text-white shadow-soft transition hover:brightness-110"
                >
                  Create your free account <ArrowRight className="size-4" />
                </Link>
                <Link
                  href="/pricing"
                  className="inline-flex min-h-11 items-center rounded-[14px] border border-line bg-card px-5 text-[14px] font-semibold text-ink transition hover:bg-card-2"
                >
                  See pricing
                </Link>
              </div>
            </div>
          </div>
        </section>

        <nav
          aria-label="Company"
          className="flex flex-wrap items-center justify-center gap-x-5 gap-y-2 pb-12 text-[12.5px] text-ink-3"
        >
          <Link href="/faq" className="hover:text-ink">FAQ</Link>
          <Link href="/terms" className="hover:text-ink">Terms</Link>
          <Link href="/privacy" className="hover:text-ink">Privacy</Link>
          <Link href="/refund" className="hover:text-ink">Refunds</Link>
          <Link href="/legal" className="hover:text-ink">Legal</Link>
          <Link href="/delete-account" className="hover:text-ink">Delete account</Link>
          <span className="text-ink-3/70">
            © {new Date().getFullYear()} {seo.siteName || "Unikbiz"}
          </span>
        </nav>
      </main>
    </>
  );
}
