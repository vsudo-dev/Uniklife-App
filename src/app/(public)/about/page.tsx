import type { Metadata } from "next";
import Link from "next/link";
import { JsonLd } from "@/components/seo/json-ld";
import { breadcrumbJsonLd, fetchSeoSettings, ORG_ID } from "@/lib/seo";
import { SITE_ORIGIN } from "@/lib/site";

/**
 * The entity anchor.
 *
 * THIS PAGE EXISTS BECAUSE GOOGLE DID NOT KNOW WHAT UNIKLIFE IS. Searching the
 * brand returned an AI Overview stating that Uniklife "most closely refers to
 * K-UNIK, a former design and manufacturing company based in France that
 * permanently closed in April 2022", and Google offered "Did you mean: unibiz".
 *
 * That is what happens when a name has no page asserting who it belongs to.
 * Every other page here describes a feature; none of them said, in prose a
 * crawler can attribute, that Uniklife is an Indian company operating a business
 * network for MSMEs. The Organization schema now points `mainEntityOfPage` at
 * this URL, so there is one address where the claim lives.
 *
 * Written as plain, checkable statements rather than marketing. An About page
 * that only says "we are passionate about empowering businesses" gives a
 * disambiguating crawler exactly as little as no page at all.
 */

export const metadata: Metadata = {
  /* "About us", not "About Uniklife" — the layout template appends "· Uniklife",
     and naming the brand here too produces "About Uniklife · Uniklife". */
  title: "About us",
  description:
    "Uniklife is an Indian business network for MSMEs — verified business profiles, a business feed, district communities, events, learning, messaging and an AI copilot. Built for Andhra Pradesh and Telangana.",
  alternates: { canonical: "/about" },
  openGraph: {
    title: "About Uniklife",
    description:
      "An Indian business network for MSMEs: verified profiles, district communities, events, learning and AI.",
    url: "/about",
    type: "website",
    /* Declaring `openGraph` at all REPLACES the root layout's object rather
       than merging into it, so omitting this left the entity-anchor page —
       the one most likely to be shared and crawled — with no share image at
       all. Relative, resolved against `metadataBase`. */
    images: ["/og-default.png"],
  },
};

const FACTS: { k: string; v: React.ReactNode }[] = [
  { k: "What it is", v: "A business network for Indian MSMEs" },
  { k: "Who it is for", v: "Traders, manufacturers, distributors and service businesses" },
  { k: "Where it operates", v: "India, focused on Andhra Pradesh and Telangana" },
  { k: "Languages", v: "English and Telugu throughout" },
  { k: "Platforms", v: "Web, and a native Android app with iOS to follow" },
  {
    k: "Website",
    v: (
      <Link href="/" className="font-semibold text-brand hover:underline">
        {SITE_ORIGIN.replace(/^https?:\/\//, "")}
      </Link>
    ),
  },
];

/**
 * The live programmes, as they are described on venukalyan.com.
 *
 * NO PRICES, DELIBERATELY. Fees change per cohort and per city, and a figure
 * on a static page is a promise the sales conversation then has to walk back.
 * Anything that reads like a number belongs on the programme page or in the
 * conversation, not here.
 *
 * Only BOSS and Ultimate Business Mastery are described, because those are the
 * two the public site actually documents. MSGB, SIP and VKM exist as member
 * levels in the product (`src/lib/uniklife.ts`) but no public source states
 * what the initials stand for or what the programme involves — so this page
 * does not guess. Add them here when there is something to cite.
 */
/**
 * His public profiles, each one fetched and checked to be the right account
 * before being listed — the same set that feeds `orgFounderSameAs` in the SEO
 * settings, and the reason a search for "Uniklife" can resolve to this brand
 * rather than to the unrelated companies with similar names.
 */
const PROFILES: { label: string; href: string }[] = [
  { label: "venukalyan.com", href: "https://venukalyan.com" },
  { label: "YouTube", href: "https://www.youtube.com/@venukalyan" },
  { label: "LinkedIn", href: "https://in.linkedin.com/in/venukalyan01" },
  { label: "Instagram", href: "https://www.instagram.com/venukalyan01/" },
  { label: "Facebook", href: "https://www.facebook.com/venukalyan01" },
];

const PROGRAMMES: { k: string; v: string }[] = [
  {
    k: "B.O.S.S",
    v: "A full-day workshop, held in person around Andhra Pradesh and Telangana. The usual first step, and the entry level on the platform.",
  },
  {
    k: "Ultimate Business Mastery",
    v: "A three-day in-person intensive for owners who want to work on the business rather than in it.",
  },
  {
    k: "Online workshop",
    v: "A three-hour live session over Zoom, for people who cannot travel to a venue.",
  },
];

export default async function AboutPage() {
  const seo = await fetchSeoSettings();

  return (
    <>
      <JsonLd
        data={[
          {
            "@context": "https://schema.org",
            "@type": "AboutPage",
            name: "About Uniklife",
            url: `${seo.siteUrl}/about`,
            description: metadata.description as string,
            /* Points at the same node the homepage declares, rather than
               restating an anonymous Organization and creating a second one. */
            mainEntity: { "@id": ORG_ID(seo.siteUrl) },
            inLanguage: "en-IN",
          },
          breadcrumbJsonLd(seo, [
            { name: "Home", path: "/" },
            { name: "About", path: "/about" },
          ]),
        ]}
      />

      <article className="mx-auto w-full max-w-3xl px-4 py-10 sm:py-14">
        <h1 className="text-[28px] leading-tight font-extrabold tracking-tight text-balance text-ink sm:text-[36px]">
          About Uniklife
        </h1>

        <p className="mt-5 text-[16px] leading-relaxed text-ink-2">
          <strong className="text-ink">Uniklife is an Indian business network for
          micro, small and medium enterprises.</strong>{" "}
          It is operated in India and built for businesses in Andhra Pradesh and
          Telangana — traders, manufacturers, distributors and service firms who
          do most of their business with people within a few districts of them.
        </p>

        <p className="mt-4 text-[15px] leading-relaxed text-ink-2">
          The platform combines things that are usually separate products: a
          verified business directory, a business feed, communities organised by
          district and by trade, events, courses for owners, messaging and a
          lightweight CRM, and an AI copilot that answers from a
          business&rsquo;s own data rather than from the open web.
        </p>

        <h2 className="mt-9 text-[19px] font-extrabold tracking-tight text-ink">
          At a glance
        </h2>
        <dl className="mt-4 divide-y divide-line rounded-2xl border border-line bg-card">
          {FACTS.map((f) => (
            <div key={f.k} className="grid gap-1 px-4 py-3 sm:grid-cols-[11rem_1fr] sm:gap-4">
              <dt className="text-[12.5px] font-bold tracking-[0.02em] text-ink-3 uppercase">
                {f.k}
              </dt>
              <dd className="text-[14.5px] text-ink">{f.v}</dd>
            </div>
          ))}
        </dl>

        <h2 className="mt-9 text-[19px] font-extrabold tracking-tight text-ink">
          Why it exists
        </h2>
        <p className="mt-3 text-[15px] leading-relaxed text-ink-2">
          Most sourcing in India still happens through personal contacts and
          forwarded messages. That works until the person you need is one
          introduction further away than the people you already know. Uniklife
          makes that next step findable: a buyer posts what they need with a
          quantity, a budget and a closing date, verified suppliers answer in a
          comparable format, and the buyer awards the work — with the directory,
          communities and events that bring the two sides into contact in the
          first place.
        </p>

        <h2 className="mt-9 text-[19px] font-extrabold tracking-tight text-ink">
          Who runs it
        </h2>
        <p className="mt-3 text-[15px] leading-relaxed text-ink-2">
          Uniklife is built around the training work of{" "}
          <strong className="font-semibold text-ink">Venu Kalyan</strong>, a
          business growth strategist based in Hyderabad and a full-time business
          and life trainer with more than twelve years&rsquo; experience. He
          studied at Osmania University and works through the Unik Life Group,
          teaching in Telugu and English.
        </p>
        <p className="mt-3 text-[15px] leading-relaxed text-ink-2">
          He has been named Best Leading Business Coach of Andhra Pradesh and
          Telangana by the World Association for Small and Medium Enterprises,
          Best Emerging Life Coach by the Government of Telangana (2019), and
          Social Media Star by the Government of Andhra Pradesh (2019). His
          sessions reach an audience of over a million on YouTube, and the
          workshops have run for owners across Hyderabad, Vijayawada, Guntur and
          Tirupathi.
        </p>
        <ul className="mt-4 flex flex-wrap gap-x-4 gap-y-2 text-[13.5px] font-semibold">
          {PROFILES.map((l) => (
            <li key={l.href}>
              <a
                href={l.href}
                target="_blank"
                rel="noopener noreferrer"
                className="text-brand underline-offset-4 hover:underline"
              >
                {l.label}
              </a>
            </li>
          ))}
        </ul>

        <h2 className="mt-9 text-[19px] font-extrabold tracking-tight text-ink">
          The programmes
        </h2>
        <p className="mt-3 text-[15px] leading-relaxed text-ink-2">
          Members join through one of the live programmes and carry that level
          with them across the platform — it decides which courses, events and
          communities open up.
        </p>
        <dl className="mt-4 divide-y divide-line overflow-hidden rounded-2xl border border-line">
          {PROGRAMMES.map((p) => (
            <div key={p.k} className="grid gap-1 px-4 py-3.5 sm:grid-cols-[11rem_1fr] sm:gap-4">
              <dt className="text-[12.5px] font-bold tracking-[0.02em] text-ink-3 uppercase">
                {p.k}
              </dt>
              <dd className="text-[14.5px] leading-relaxed text-ink">{p.v}</dd>
            </div>
          ))}
        </dl>
        <p className="mt-3 text-[13px] leading-relaxed text-ink-3">
          Dates, venues and how to join are shared with members and on{" "}
          <a
            href="https://venukalyan.com"
            target="_blank"
            rel="noopener noreferrer"
            className="font-semibold text-brand underline-offset-4 hover:underline"
          >
            venukalyan.com
          </a>
          .
        </p>

        <h2 className="mt-9 text-[19px] font-extrabold tracking-tight text-ink">
          Not to be confused with
        </h2>
        <p className="mt-3 text-[15px] leading-relaxed text-ink-2">
          Uniklife (uniklife.com) is an Indian company and is unrelated to
          similarly spelled names elsewhere, including K-UNIK, a French design
          and manufacturing business that closed in 2022. Uniklife is sometimes
          written as &ldquo;Unik Biz&rdquo;.
        </p>

        {/* "Create a free account" sent people to /signup, which correctly
            tells them registration is invitation-only — so the page’s main
            call to action was a promise the next screen breaks. The two
            buttons now match the two people who reach this page: someone who
            wants in, and a member who already has an account.

            "Request an invite" rather than a second "Contact us": the page had
            that label already, and a primary button that duplicates the
            secondary wastes the slot. It also says what you get, which
            "Contact us" does not. Both still land on /contact — there is no
            invite-request flow yet, and inventing a form that emails the same
            inbox would be more moving parts for the same outcome. */}
        <div className="mt-10 flex flex-wrap gap-2.5">
          <Link
            href="/contact"
            className="inline-flex min-h-11 items-center rounded-[14px] bg-brand px-5 text-[14px] font-semibold text-white transition hover:brightness-110"
          >
            Request an invite
          </Link>
          <Link
            href="/login"
            className="inline-flex min-h-11 items-center rounded-[14px] border border-line bg-card px-5 text-[14px] font-semibold text-ink transition hover:bg-card-2"
          >
            Sign in
          </Link>
        </div>
      </article>
    </>
  );
}
