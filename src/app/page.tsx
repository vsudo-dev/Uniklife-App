import type { Metadata } from "next";
import { HomeGate } from "@/components/marketing/home-gate";
import { Reveal } from "@/components/marketing/reveal";
import { LandingRenderer } from "@/components/marketing/landing-renderer";
import { fetchPublishedLanding } from "@/lib/landing-store";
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

/**
 * RENDERED PER REQUEST, and this is not a detail to undo.
 *
 * This page used to prerender at build time — `next build` printed it as `○
 * (Static)`. That was fine while the copy was compiled into the bundle, and is
 * wrong the moment the copy lives in the database: the layout would be read
 * once during the build and frozen into the deployed HTML, so an admin pressing
 * Publish would change nothing a visitor could see until somebody deployed
 * again. The CMS would appear to work and quietly do nothing, which is worse
 * than not having it.
 *
 * ISR is NOT the escape hatch here. `open-next.config.ts` uses the
 * static-assets incremental cache, which reads prerendered pages out of the
 * deployed assets bundle. That bundle is immutable between deploys, so a
 * `revalidate` window has nothing to write back into — the page would keep
 * serving build-time content however short the window was.
 *
 * The cost is honest: this page now costs a worker render plus two settings
 * reads (issued in parallel below) instead of an edge-cached document. It buys
 * the only behaviour that makes an editable homepage meaningful — publish, then
 * reload, and it is there.
 *
 * Note the same reasoning already applied to `fetchSeoSettings()`: while this
 * page was static, changes made in Admin → SEO also only reached it on the next
 * deploy. They reach it within a minute now (the settings read carries a 60s
 * memo — see lib/seo.ts), as a side effect of this line.
 */
export const dynamic = "force-dynamic";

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

export default async function RootPage() {
  /* Both reads are independent, so they overlap rather than queue. The homepage
     is the domain's most important URL and this is its whole server cost. */
  const [seo, layout] = await Promise.all([fetchSeoSettings(), fetchPublishedLanding()]);

  return (
    <>
      {/* Signed-in members never see this — they are moved to the feed. */}
      <HomeGate />
      {/* Adds the reveal class where the browser cannot drive the animation
          off the scroll timeline itself. Gates nothing. */}
      <Reveal />

      {/* Every section, its order and its words come from the published layout.
          With nothing published that is the page compiled into src/lib/landing.ts,
          which is this page exactly as it shipped — see the note there on why the
          fallback is not optional. */}
      <LandingRenderer layout={layout} siteName={seo.siteName} />
    </>
  );
}
