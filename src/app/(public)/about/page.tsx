import type { Metadata } from "next";
import Link from "next/link";
import { JsonLd } from "@/components/seo/json-ld";
import { breadcrumbJsonLd, fetchSeoSettings, ORG_ID } from "@/lib/seo";

/**
 * The entity anchor.
 *
 * THIS PAGE EXISTS BECAUSE GOOGLE DID NOT KNOW WHAT UNIKBIZ IS. Searching the
 * brand returned an AI Overview stating that Unikbiz "most closely refers to
 * K-UNIK, a former design and manufacturing company based in France that
 * permanently closed in April 2022", and Google offered "Did you mean: unibiz".
 *
 * That is what happens when a name has no page asserting who it belongs to.
 * Every other page here describes a feature; none of them said, in prose a
 * crawler can attribute, that Unikbiz is an Indian company operating a business
 * network for MSMEs. The Organization schema now points `mainEntityOfPage` at
 * this URL, so there is one address where the claim lives.
 *
 * Written as plain, checkable statements rather than marketing. An About page
 * that only says "we are passionate about empowering businesses" gives a
 * disambiguating crawler exactly as little as no page at all.
 */

export const metadata: Metadata = {
  /* "About us", not "About Unikbiz" — the layout template appends "· Unikbiz",
     and naming the brand here too produces "About Unikbiz · Unikbiz". */
  title: "About us",
  description:
    "Unikbiz is an Indian business network for MSMEs — verified business profiles, a marketplace with requirements and quotations, district communities, events, learning and an AI copilot. Built for Andhra Pradesh and Telangana.",
  alternates: { canonical: "/about" },
  openGraph: {
    title: "About Unikbiz",
    description:
      "An Indian business network for MSMEs: verified profiles, quotations, district communities, events, learning and AI.",
    url: "/about",
    type: "website",
  },
};

const FACTS: { k: string; v: React.ReactNode }[] = [
  { k: "What it is", v: "A business network and marketplace for Indian MSMEs" },
  { k: "Who it is for", v: "Traders, manufacturers, distributors and service businesses" },
  { k: "Where it operates", v: "India, focused on Andhra Pradesh and Telangana" },
  { k: "Languages", v: "English and Telugu throughout" },
  { k: "Platforms", v: "Web, and a native Android app with iOS to follow" },
  {
    k: "Website",
    v: (
      <Link href="/" className="font-semibold text-brand hover:underline">
        unikbiz.com
      </Link>
    ),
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
            name: "About Unikbiz",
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
          About Unikbiz
        </h1>

        <p className="mt-5 text-[16px] leading-relaxed text-ink-2">
          <strong className="text-ink">Unikbiz is an Indian business network for
          micro, small and medium enterprises.</strong>{" "}
          It is operated in India and built for businesses in Andhra Pradesh and
          Telangana — traders, manufacturers, distributors and service firms who
          do most of their business with people within a few districts of them.
        </p>

        <p className="mt-4 text-[15px] leading-relaxed text-ink-2">
          The platform combines things that are usually separate products: a
          verified business directory, a marketplace where buyers post
          requirements and suppliers answer with structured quotations,
          communities organised by district and by trade, events, courses for
          owners, and an AI copilot that answers from a business&rsquo;s own
          data rather than from the open web.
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
          introduction further away than the people you already know. Unikbiz
          makes that next step findable: a buyer posts what they need with a
          quantity, a budget and a closing date, verified suppliers answer in a
          comparable format, and the buyer awards the work — with the directory,
          communities and events that bring the two sides into contact in the
          first place.
        </p>

        <h2 className="mt-9 text-[19px] font-extrabold tracking-tight text-ink">
          Not to be confused with
        </h2>
        <p className="mt-3 text-[15px] leading-relaxed text-ink-2">
          Unikbiz (unikbiz.com) is an Indian company and is unrelated to
          similarly spelled names elsewhere, including K-UNIK, a French design
          and manufacturing business that closed in 2022. Unikbiz is sometimes
          written as &ldquo;Unik Biz&rdquo;.
        </p>

        <div className="mt-10 flex flex-wrap gap-2.5">
          <Link
            href="/signup"
            className="inline-flex min-h-11 items-center rounded-[14px] bg-brand px-5 text-[14px] font-semibold text-white transition hover:brightness-110"
          >
            Create a free account
          </Link>
          <Link
            href="/contact"
            className="inline-flex min-h-11 items-center rounded-[14px] border border-line bg-card px-5 text-[14px] font-semibold text-ink transition hover:bg-card-2"
          >
            Contact us
          </Link>
        </div>
      </article>
    </>
  );
}
