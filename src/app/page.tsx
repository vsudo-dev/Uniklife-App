import type { Metadata } from "next";
import Link from "next/link";
import {
  ArrowRight,
  Building2,
  CalendarDays,
  GraduationCap,
  MessagesSquare,
  ShieldCheck,
  Smartphone,
  Sparkles,
  Store,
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
  LearningFrame,
  MobileFrame,
  RfqFrame,
} from "@/components/marketing/product-frames";
import { QuoteDesk } from "@/components/marketing/quote-desk";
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
        <div className="mx-auto grid w-full max-w-6xl items-center gap-10 px-4 pt-14 pb-16 sm:px-6 sm:pt-20 sm:pb-24 lg:grid-cols-[1.05fr_1fr] lg:gap-16">
          <div>
            <p className="lp-rise text-[11.5px] font-bold tracking-[0.16em] text-amber-400 uppercase">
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

          <QuoteDesk />
        </div>
      </div>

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
                b: "Sourcing meets, networking sessions and trade gatherings — hosted by businesses and by communities, with registration and reminders.",
                href: "/events",
              },
              {
                icon: MessagesSquare,
                tint: "bg-msg/10 text-msg",
                t: "Messaging",
                b: "Talk to a supplier or a buyer directly. Quotations, invoices, product cards and meeting invites are all first-class messages, not attachments.",
                href: "/explore",
              },
              {
                icon: ShieldCheck,
                tint: "bg-community/10 text-community",
                t: "Verification & trust",
                b: "GST checks, verified badges, business hours, certifications and reviews — the signals that decide whether a stranger is worth a call.",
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
                <Smartphone className="size-3" strokeWidth={2.2} /> Android app
              </span>
              <h2
                id="mobile-title"
                className="mt-3 text-[24px] leading-tight font-extrabold tracking-tight text-balance text-ink sm:text-[32px]"
              >
                The whole platform, in your pocket
              </h2>
              <p className="mt-3 text-[14.5px] leading-relaxed text-ink-2">
                Not a wrapper around the website — a native Android app with the
                feed, marketplace, communities, messaging and Unik AI, built for
                one hand and a patchy connection.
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
            </div>
            <div className="lp-tilt">
              <MobileFrame />
            </div>
          </div>
        </section>

        {/* ── Closing CTA ──────────────────────────────────────────────── */}
        <section className="lp-3d py-14 sm:py-20">
          <div className="lp-rise relative overflow-hidden rounded-3xl border border-line bg-gradient-to-br from-brand/[0.10] via-card to-ai/[0.08] p-8 text-center sm:p-14">
            <span aria-hidden className="lp-glow -top-10 left-1/4 size-[24rem] bg-brand/20" />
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
