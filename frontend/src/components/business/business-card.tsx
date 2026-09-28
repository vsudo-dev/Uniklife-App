/**
 * The business card, kept when the marketplace was removed.
 *
 * It lived in components/market/ but never belonged to the marketplace: it
 * renders a business for the Business Directory and Explore, and referenced
 * neither products nor requirements. Its former neighbours (ProductCard,
 * RfqCard) went with migration 0151; this moved here instead of dying with
 * them, because the directory is a separate surface from the marketplace.
 *
 * The product helpers those neighbours left behind went too — the builder for
 * the old standalone product URL, the product icon map, the price-unit and MOQ
 * labels. A catalogue item has no page of its own any more (it is a tab on the
 * business profile), so that URL could only have produced a 404.
 */

"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  BadgeCheck,
  Clock,
  MapPin,
  MessageCircle,
  Phone,
} from "@/components/ui/icons";
import { Avatar } from "@/components/ui/avatar";
import { Verified } from "@/components/ui/badge";
import { btn } from "@/components/ui/button";
import { EnquiryModal } from "@/components/actions/enquiry-modal";
import { telHref, whatsappHref, whatsappIntro } from "@/lib/contact-links";
import { cn } from "@/lib/utils";
import { slugify } from "@/lib/entities";
import { sendEnquiry } from "@/lib/store";
import type { Business } from "@/lib/mock";

export function BusinessCard({ business }: { business: Business }) {
  const [enquiry, setEnquiry] = useState(false);
  const href = `/business/${business.slug || slugify(business.name)}`;
  const phoneHref = telHref(business.phone);
  const waHref = whatsappHref(
    business.phone,
    whatsappIntro(business.name, business.category || undefined),
  );

  const router = useRouter();

  /* The whole card opens the profile, because "View profile" is no longer a
     button and pressing a card is where a reader already expects that to lead.
     Kept as an article with a click handler rather than wrapping everything in
     an anchor: the card contains its own links (the name, Call, WhatsApp) and
     nesting interactive elements inside an anchor is invalid and unpredictable
     for keyboard and screen-reader users. The name inside stays a real link, so
     there is still a proper focusable route to the profile. */
  /**
   * The card opens the profile — unless the click was meant for something
   * inside it.
   *
   * This started as `onClick={() => router.push(href)}` with a
   * `stopPropagation` on each button. Three links did not get one, and
   * "Manage" was among them: it navigated to /profile while the card pushed to
   * the business page in the same tick, so the owner's own action landed
   * somewhere else entirely.
   *
   * Per-child guards are the wrong shape for this. They have to be remembered
   * every time anyone adds a link to the card, and forgetting is silent —
   * which is exactly what happened. One check at the source covers every child
   * that exists now and every one added later.
   */
  function openCard(event: React.MouseEvent<HTMLElement>) {
    if ((event.target as HTMLElement).closest("a,button")) return;
    router.push(href);
  }

  return (
    <article
      onClick={openCard}
      className={cn(
        "card card-hover relative flex h-full cursor-pointer flex-col overflow-hidden",
      )}
    >
      {/**
       * "This one is yours" is said in words, not in a coloured edge.
       *
       * The border, tint, ring and left rail said it four times over in the
       * action colour, and a review read the result as a stray focus state —
       * reasonably, since a blue edge on one card and not its neighbour is
       * what a focus ring looks like. The "Your business" chip below carries
       * the whole message and cannot be mistaken for a state.
       */}

      <div className="flex flex-1 flex-col p-3.5 sm:p-4">
        <div className="flex items-start gap-3">
          <Avatar name={business.name} src={business.logoUrl} size={48} shape="squircle" />
          <div className="min-w-0 flex-1">
            <div className="flex items-start justify-between gap-2">
              <Link
                href={href}
                className="flex min-w-0 items-center gap-1 text-[14px] font-extrabold tracking-tight text-ink hover:text-brand"
              >
                <span className="truncate">{business.name}</span>
                {(business.gst || business.verified) && <Verified className="shrink-0" />}
              </Link>
              {business.isOwn ? (
                /* Neutral, and it says what it means. A filled chip in the
                   action colour looked like something to press. */
                <span className="inline-flex shrink-0 items-center rounded-full bg-card-2 px-2 py-0.5 text-[10px] font-bold whitespace-nowrap text-ink-2 ring-1 ring-line">
                  Your business
                </span>
              ) : null}
            </div>
            <p className="mt-0.5 truncate text-[12px] font-medium text-ink-3">
              {business.category || "Business"}
              {business.city ? ` · ${business.city}` : ""}
            </p>
            {/* Trust first: GST, tenure, rating, exporter — the signals that
                decide whether a buyer phones a stranger. */}
            <div className="mt-2 flex flex-wrap items-center gap-1.5">
              {business.gst || business.verified ? (
                <span className="inline-flex items-center gap-1 rounded-lg bg-success/12 px-2 py-1 text-[11px] font-extrabold text-success">
                  <BadgeCheck className="size-3.5" strokeWidth={2.4} /> GST verified
                </span>
              ) : (
                <span className="inline-flex items-center gap-1 rounded-lg bg-card-2 px-2 py-1 text-[11px] font-bold text-ink-3">
                  Not yet verified
                </span>
              )}
              {business.years > 0 ? (
                <span className="inline-flex items-center gap-1 rounded-lg bg-card-2 px-2 py-1 text-[11px] font-bold text-ink-2">
                  {business.years} yr{business.years === 1 ? "" : "s"} in business
                </span>
              ) : null}
              {business.exporter ? (
                <span className="rounded-lg bg-card-2 px-2 py-1 text-[11px] font-bold text-ink-2">
                  Exporter
                </span>
              ) : null}
            </div>
          </div>
        </div>

        {/* Reserved height on the wrapper, clamp on the text — see the note on
            the RFQ title for what putting both on one element does. */}
        <div className="mt-3 min-h-[2.5rem]">
          <p className="line-clamp-2 text-[12.5px] leading-relaxed text-ink-2">
            {business.blurb || "No description yet."}
          </p>
        </div>

        <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] font-medium text-ink-3">
          {business.response && business.response !== "—" ? (
            <span className="inline-flex items-center gap-0.5">
              <Clock className="size-3 shrink-0" />
              {business.response}
            </span>
          ) : null}
          {/* An imported listing sits on its city centre, not an address —
              "Mapped" would promise a pin that is only the town. */}
          {business.lat !== 0 && business.lng !== 0 ? (
            <span className="inline-flex items-center gap-0.5">
              <MapPin className="size-3 shrink-0" />
              {business.approximate ? `Approx. · ${business.city || "city"}` : "Mapped"}
            </span>
          ) : null}
        </div>

        {/* Call + WhatsApp are the real B2B first contact. Profile is the card
            itself; enquire falls back when no number exists. */}
        <div className="mt-auto flex items-center gap-2 pt-3.5">
          {business.isOwn ? (
            <>
              <Link href={href} className={btn("outline", "sm", "min-h-9 flex-1")}>
                View profile
              </Link>
              <Link href="/profile" className={btn("primary", "sm", "min-h-9 flex-1")}>
                Manage
              </Link>
            </>
          ) : phoneHref || waHref ? (
            <>
              {phoneHref ? (
                <a
                  href={phoneHref}
                  className={btn("primary", "sm", "min-h-9 flex-1 whitespace-nowrap")}
                >
                  <Phone className="size-3.5" /> Call
                </a>
              ) : null}
              {waHref ? (
                <a
                  href={waHref}
                  target="_blank"
                  rel="noopener noreferrer"
                  className={btn(
                    "outline",
                    "sm",
                    "min-h-9 flex-1 whitespace-nowrap",
                  )}
                >
                  <MessageCircle className="size-3.5" /> WhatsApp
                </a>
              ) : null}
            </>
          ) : (
            <>
              <Link href={href} className={btn("outline", "sm", "min-h-9 flex-1")}>
                View profile
              </Link>
              <button
                type="button"
                onClick={() => setEnquiry(true)}
                className={btn("primary", "sm", "min-h-9 flex-1")}
              >
                Enquire
              </button>
            </>
          )}
        </div>
      </div>

      <EnquiryModal
        open={enquiry}
        onClose={() => setEnquiry(false)}
        title={`Enquire — ${business.name}`}
        target={`${business.category} · ${business.city}`}
        onSubmit={({ quantity, message }) => {
          /* The server-side enquiry wrote into product_enquiries, which went
             with the marketplace (0151). The thread is still opened locally so
             the member can message the business directly. */
          sendEnquiry(business.name);
        }}
      />
    </article>
  );
}
