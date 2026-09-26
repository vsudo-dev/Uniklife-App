import type { Metadata } from "next";
import Link from "next/link";
import { JsonLd } from "@/components/seo/json-ld";
import { breadcrumbJsonLd, fetchSeoSettings, ORG_ID } from "@/lib/seo";

/**
 * Contact.
 *
 * Two jobs. The obvious one is letting somebody reach a human. The other is
 * that "Contact Us" is one of the five sitelinks Google gives comparable
 * platforms, and it cannot award a sitelink to a URL that does not exist — this
 * one returned 404.
 *
 * Contact details come from the admin SEO settings rather than being written in
 * here, so the address and phone shown to a visitor are the same strings the
 * Organization schema publishes. Two hand-maintained copies of an address is
 * how a business ends up with a knowledge panel that contradicts its own site,
 * and Google resolves contradictions by showing neither.
 */

export const metadata: Metadata = {
  /* The layout template appends "· Uniklife"; naming it here too would give
     "Contact Uniklife · Uniklife". */
  title: "Contact us",
  description:
    "Get in touch with the Uniklife team — support for businesses using the directory, communities, events and mobile apps across Andhra Pradesh and Telangana.",
  alternates: { canonical: "/contact" },
  openGraph: {
    title: "Contact Uniklife",
    description: "Reach the Uniklife team for support, partnerships or press.",
    url: "/contact",
    type: "website",
    /* See the note in about/page.tsx: a page-level `openGraph` replaces the
       layout's, so the image has to be repeated here or the card ships bare. */
    images: ["/og-default.png"],
  },
};

export default async function ContactPage() {
  const seo = await fetchSeoSettings();
  const email = seo.orgEmail || "info@uniklife.com";
  const phone = seo.orgPhone?.trim();
  const address = seo.orgAddress?.trim();
  const mapUrl = seo.orgMapUrl?.trim();
  const geo = seo.orgGeo?.trim();
  /* Coordinates beat a text search: "Care Hospital Back Side" as a query can
     resolve to the hospital rather than the office behind it. Falls back to
     the address only when no coordinates are set. */
  const mapQuery = geo || (address ? address.replace(/\n/g, ", ") : "");

  return (
    <>
      <JsonLd
        data={[
          {
            "@context": "https://schema.org",
            "@type": "ContactPage",
            name: "Contact Uniklife",
            url: `${seo.siteUrl}/contact`,
            description: metadata.description as string,
            mainEntity: { "@id": ORG_ID(seo.siteUrl) },
            inLanguage: "en-IN",
          },
          breadcrumbJsonLd(seo, [
            { name: "Home", path: "/" },
            { name: "Contact", path: "/contact" },
          ]),
        ]}
      />

      <article className="mx-auto w-full max-w-3xl px-4 py-10 sm:py-14">
        <h1 className="text-[28px] leading-tight font-extrabold tracking-tight text-balance text-ink sm:text-[36px]">
          Contact Uniklife
        </h1>
        <p className="mt-4 text-[15.5px] leading-relaxed text-ink-2">
          For help with your account, a question about the platform, or a
          partnership or press enquiry — email us and we will come back to you.
        </p>

        <dl className="mt-7 divide-y divide-line rounded-2xl border border-line bg-card">
          <div className="grid gap-1 px-4 py-3.5 sm:grid-cols-[9rem_1fr] sm:gap-4">
            <dt className="text-[12.5px] font-bold tracking-[0.02em] text-ink-3 uppercase">
              Email
            </dt>
            <dd className="text-[14.5px] text-ink">
              <a href={`mailto:${email}`} className="font-semibold text-brand hover:underline">
                {email}
              </a>
            </dd>
          </div>

          {phone ? (
            <div className="grid gap-1 px-4 py-3.5 sm:grid-cols-[9rem_1fr] sm:gap-4">
              <dt className="text-[12.5px] font-bold tracking-[0.02em] text-ink-3 uppercase">
                Phone
              </dt>
              <dd className="text-[14.5px] text-ink">
                <a
                  href={`tel:${phone.replace(/[^\d+]/g, "")}`}
                  className="font-semibold text-brand hover:underline"
                >
                  {phone}
                </a>
              </dd>
            </div>
          ) : null}

          {address ? (
            <div className="grid gap-1 px-4 py-3.5 sm:grid-cols-[9rem_1fr] sm:gap-4">
              <dt className="text-[12.5px] font-bold tracking-[0.02em] text-ink-3 uppercase">
                Address
              </dt>
              <dd className="text-[14.5px] whitespace-pre-line text-ink">{address}</dd>
            </div>
          ) : null}

          <div className="grid gap-1 px-4 py-3.5 sm:grid-cols-[9rem_1fr] sm:gap-4">
            <dt className="text-[12.5px] font-bold tracking-[0.02em] text-ink-3 uppercase">
              Hours
            </dt>
            <dd className="text-[14.5px] text-ink">Monday to Saturday, 10am – 6pm IST</dd>
          </div>

          <div className="grid gap-1 px-4 py-3.5 sm:grid-cols-[9rem_1fr] sm:gap-4">
            <dt className="text-[12.5px] font-bold tracking-[0.02em] text-ink-3 uppercase">
              Languages
            </dt>
            <dd className="text-[14.5px] text-ink">English and Telugu</dd>
          </div>
        </dl>

        {/* The map is driven by the same `address` string as the row above, so
            there is no second copy to fall out of step — the reason the phone
            and address are read from settings in the first place. Rendered
            only when an address exists, and lazily, because a 300px iframe on
            a page most people reach for the email address should not be part
            of first paint. */}
        {address ? (
          <div className="mt-5 overflow-hidden rounded-2xl border border-line">
            <iframe
              title="Uniklife office location on Google Maps"
              src={`https://www.google.com/maps?q=${encodeURIComponent(mapQuery)}&z=17&output=embed`}
              loading="lazy"
              referrerPolicy="no-referrer-when-downgrade"
              className="block h-[300px] w-full border-0"
            />
          </div>
        ) : null}

        {address ? (
          <a
            href={mapUrl || `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(mapQuery)}`}
            target="_blank"
            rel="noopener noreferrer"
            className="mt-2.5 inline-flex min-h-11 items-center text-[13.5px] font-semibold text-brand underline-offset-4 hover:underline"
          >
            Open in Google Maps
          </a>
        ) : null}

        <h2 className="mt-9 text-[19px] font-extrabold tracking-tight text-ink">
          Before you write
        </h2>
        <p className="mt-3 text-[15px] leading-relaxed text-ink-2">
          Most account questions are answered in the{" "}
          <Link href="/faq" className="font-semibold text-brand hover:underline">
            FAQ
          </Link>
          . For billing and refunds see the{" "}
          <Link href="/refund" className="font-semibold text-brand hover:underline">
            refund policy
          </Link>
          , and to close an account use{" "}
          <Link href="/delete-account" className="font-semibold text-brand hover:underline">
            delete account
          </Link>
          .
        </p>

        <div className="mt-9 flex flex-wrap gap-2.5">
          <a
            href={`mailto:${email}`}
            className="inline-flex min-h-11 items-center rounded-[14px] bg-brand px-5 text-[14px] font-semibold text-white transition hover:brightness-110"
          >
            Email {email}
          </a>
          <Link
            href="/about"
            className="inline-flex min-h-11 items-center rounded-[14px] border border-line bg-card px-5 text-[14px] font-semibold text-ink transition hover:bg-card-2"
          >
            About Uniklife
          </Link>
        </div>
      </article>
    </>
  );
}
