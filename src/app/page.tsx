import type { Metadata } from "next";
import Link from "next/link";
import {
  ArrowRight,
  Building2,
  CalendarDays,
  GraduationCap,
  Sparkles,
  Store,
  Users,
} from "lucide-react";
import { HomeGate } from "@/components/marketing/home-gate";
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
 * Deliberately a server component with the copy in the HTML. Rendering it
 * client-side would reproduce the original bug in a subtler form: a 200
 * response carrying an empty shell.
 */

export const metadata: Metadata = {
  /**
   * `absolute` rather than a plain string, so the layout's "%s · Unikbiz"
   * template cannot touch it either way.
   *
   * The brand leads deliberately: the query this page has to win is
   * "unikbiz", and the title is the strongest signal for it. Elsewhere the
   * template appends the brand — which is also why page titles here must NOT
   * repeat it themselves; doing that is what produced "Sign in · Unikbiz ·
   * Unikbiz" across the auth pages.
   */
  title: { absolute: "Unikbiz — India's Business Operating System" },
  description:
    "Unikbiz is where Indian businesses connect, trade and grow — verified business profiles, a marketplace with live requirements, communities by district and trade, events, learning and an AI copilot.",
  alternates: { canonical: "/" },
};

const PILLARS = [
  {
    href: "/directory",
    icon: Building2,
    title: "Business directory",
    body: "Verified profiles with GST status, trade category and location — find suppliers and buyers you can check before you call.",
  },
  {
    href: "/marketplace",
    icon: Store,
    title: "Marketplace & RFQs",
    body: "Post a requirement, receive quotations, compare them side by side and award the work in one place.",
  },
  {
    href: "/communities",
    icon: Users,
    title: "Communities",
    body: "District and trade communities across Andhra Pradesh and Telangana, so the people you meet are the people near you.",
  },
  {
    href: "/events",
    icon: CalendarDays,
    title: "Events",
    body: "Sourcing meets, networking sessions and trade gatherings hosted by businesses and communities.",
  },
  {
    href: "/learning",
    icon: GraduationCap,
    title: "Learning",
    body: "Practical courses on sales, marketing, exports and running a business, built for owners rather than students.",
  },
  {
    href: "/explore",
    icon: Sparkles,
    title: "Explore",
    body: "See what businesses are posting right now — requirements, launches, wins and questions from across the network.",
  },
];

export default async function RootPage() {
  const seo = await fetchSeoSettings();

  return (
    <>
      {/* Signed-in members never see this — they are moved to the feed. */}
      <HomeGate />

      <main className="mx-auto w-full max-w-5xl px-4 py-12 sm:px-6 sm:py-16">
        <section className="text-center">
          <p className="text-[12px] font-bold tracking-[0.14em] text-brand uppercase">
            For Indian MSMEs and growing companies
          </p>
          <h1 className="mx-auto mt-3 max-w-3xl text-[30px] leading-[1.12] font-extrabold tracking-tight text-balance text-ink sm:text-[44px]">
            India&rsquo;s Business Operating System
          </h1>
          <p className="mx-auto mt-4 max-w-2xl text-[15px] leading-relaxed text-ink-2 sm:text-[17px]">
            One place to find verified businesses, post and win requirements,
            join communities in your district, attend events, learn what
            actually moves revenue, and put an AI copilot on your own business
            data.
          </p>

          <div className="mt-7 flex flex-wrap items-center justify-center gap-2.5">
            <Link
              href="/signup"
              className="inline-flex min-h-11 items-center gap-1.5 rounded-[14px] bg-brand px-5 text-[14px] font-semibold text-white shadow-soft transition hover:brightness-110"
            >
              Create your free account <ArrowRight className="size-4" />
            </Link>
            <Link
              href="/explore"
              className="inline-flex min-h-11 items-center rounded-[14px] border border-line bg-card px-5 text-[14px] font-semibold text-ink transition hover:bg-card-2"
            >
              Explore without an account
            </Link>
          </div>
          <p className="mt-3 text-[12.5px] text-ink-3">
            Already a member?{" "}
            <Link href="/login" className="font-semibold text-brand hover:underline">
              Sign in
            </Link>
          </p>
        </section>

        {/* Every card is a crawlable link into an indexable public section.
            This is the hub that was missing: before this, the only internal
            links Google could follow were the legal pages. */}
        <section className="mt-14 sm:mt-20">
          <h2 className="text-center text-[20px] font-extrabold tracking-tight text-ink sm:text-[26px]">
            What you can do here
          </h2>
          <div className="mt-6 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {PILLARS.map((p) => {
              const Icon = p.icon;
              return (
                <Link
                  key={p.href}
                  href={p.href}
                  className="group rounded-2xl border border-line bg-card p-5 transition hover:border-brand/30 hover:shadow-soft"
                >
                  <span className="flex size-9 items-center justify-center rounded-xl bg-brand/10 text-brand">
                    <Icon className="size-[18px]" strokeWidth={1.9} />
                  </span>
                  <h3 className="mt-3 text-[15px] font-bold tracking-tight text-ink group-hover:text-brand">
                    {p.title}
                  </h3>
                  <p className="mt-1.5 text-[13px] leading-relaxed text-ink-3">{p.body}</p>
                </Link>
              );
            })}
          </div>
        </section>

        <section className="mt-14 rounded-2xl border border-line bg-card p-6 text-center sm:mt-20 sm:p-9">
          <h2 className="text-[19px] font-extrabold tracking-tight text-ink sm:text-[24px]">
            Built for how Indian business actually works
          </h2>
          <p className="mx-auto mt-3 max-w-2xl text-[14px] leading-relaxed text-ink-2">
            Quotations and requirements, GST-verified profiles, district
            communities, payments in ₹, and support for English and Telugu —
            because a platform that does not speak your market is not a platform
            for your market.
          </p>
          <Link
            href="/pricing"
            className="mt-5 inline-flex min-h-10 items-center gap-1.5 rounded-[12px] border border-line bg-card-2 px-4 text-[13.5px] font-semibold text-ink transition hover:bg-card"
          >
            See pricing <ArrowRight className="size-3.5" />
          </Link>
        </section>

        <nav
          aria-label="Company"
          className="mt-12 flex flex-wrap items-center justify-center gap-x-5 gap-y-2 text-[12.5px] text-ink-3"
        >
          <Link href="/faq" className="hover:text-ink">FAQ</Link>
          <Link href="/terms" className="hover:text-ink">Terms</Link>
          <Link href="/privacy" className="hover:text-ink">Privacy</Link>
          <Link href="/refund" className="hover:text-ink">Refunds</Link>
          <Link href="/legal" className="hover:text-ink">Legal</Link>
          <span className="text-ink-3/70">
            © {new Date().getFullYear()} {seo.siteName || "Unikbiz"}
          </span>
        </nav>
      </main>
    </>
  );
}
