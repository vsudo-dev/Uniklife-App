"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import type { LucideIcon } from "lucide-react";
import {
  BadgeCheck,
  Box,
  Clock,
  Cog,
  GitCompare,
  Lamp,
  Leaf,
  MapPin,
  MessageCircle,
  Phone,
  Shirt,
  Star,
  Zap,
} from "lucide-react";
import { Avatar } from "@/components/ui/avatar";
import { Verified } from "@/components/ui/badge";
import { btn } from "@/components/ui/button";
import { EnquiryModal } from "@/components/actions/enquiry-modal";
import { QuoteModal } from "@/components/market/quote-modal";
import { RfqQuotesModal } from "@/components/market/rfq-quotes-modal";
import { createBusinessEnquiry, createProductEnquiry, isRealId } from "@/lib/rfq";
import {
  canQuoteRfq,
  formatIndianBudget,
  isRfqExpired,
  postedLabel,
} from "@/lib/marketplace-rfq";
import { telHref, whatsappHref, whatsappIntro } from "@/lib/contact-links";
import { cn } from "@/lib/utils";
import { slugify } from "@/lib/entities";
import { profilePath } from "@/lib/profiles";
import {
  productLiveRating,
  respondToRfq,
  sendEnquiry,
  startChatWith,
  toast,
  toggleCompare,
  useStore,
} from "@/lib/store";
import type { Business, Product, ProductIcon, Rfq } from "@/lib/mock";

const PRODUCT_ICON: Record<ProductIcon, LucideIcon> = {
  cog: Cog,
  shirt: Shirt,
  box: Box,
  leaf: Leaf,
  lamp: Lamp,
  zap: Zap,
};

function productPath(product: Product): string {
  const key = product.slug || product.dbId || product.id;
  return `/product/${encodeURIComponent(key)}`;
}

/**
 * The price unit, or nothing.
 *
 * Free-text field, so it arrives as "piece", "kg", "per set", "1", "" and
 * everything between. A purely numeric unit carries no information and is
 * actively harmful next to a price — "₹12,344 1" reads as a broken number.
 */
function unitLabel(value?: string): string {
  const clean = (value || "").trim();
  if (!clean || /^\d+(\.\d+)?$/.test(clean)) return "";
  return /^per\b/i.test(clean) ? clean : `per ${clean}`;
}

function moqLabel(value?: string): string {
  const clean = (value || "").trim();
  if (!clean) return "";
  return /^moq\b/i.test(clean) ? clean : `MOQ ${clean}`;
}

export function ProductCard({
  product,
  variant = "grid",
}: {
  product: Product;
  /** Grid = catalogue tiles; list = full-width rows for price / MOQ compare. */
  variant?: "grid" | "list";
}) {
  const Icon = PRODUCT_ICON[product.icon] || PRODUCT_ICON.box;
  const router = useRouter();
  const [quoteOpen, setQuoteOpen] = useState(false);
  const compareKey = product.dbId || product.id;
  const inCompare = useStore((s) => s.compare.includes(compareKey));
  const reviews = useStore((s) => s.dealReviews);
  const live = productLiveRating(compareKey, reviews, product.rating);
  const href = productPath(product);
  const rating = live.count > 0 ? live.rating : product.rating;
  const hasRating = rating > 0 || live.count > 0;
  const cover =
    product.imageUrls?.[0] ||
    product.media?.find((m) => m.url && (m.kind === "image" || !m.kind))?.url;
  const list = variant === "list";

  function chat() {
    startChatWith(product.seller);
    router.push("/messages");
  }

  const media = (
    <Link
      href={href}
      className={cn(
        "relative flex shrink-0 items-center justify-center overflow-hidden bg-card-2",
        list
          ? "aspect-square w-[6.75rem] rounded-xl sm:w-32"
          : cn("aspect-[4/3] w-full bg-gradient-to-br", !cover && product.grad),
      )}
    >
      {cover ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={cover}
          alt={product.title}
          className={cn(
            "absolute inset-0 size-full",
            /* Cover fills the tile so rows align; contain left letterboxing that
               made half-empty cards read as unfinished. */
            "object-cover",
          )}
        />
      ) : (
        <Icon className={cn("text-ink-2 opacity-70", list ? "size-7" : "size-9")} />
      )}
      {!list ? (
        <span className="pointer-events-none absolute inset-x-0 bottom-0 h-10 bg-gradient-to-t from-black/25 to-transparent" />
      ) : null}
      <span className="absolute top-2 left-2 inline-flex items-center gap-1 rounded-full bg-black/55 px-1.5 py-0.5 text-[9.5px] font-bold text-white sm:top-2.5 sm:left-2.5 sm:px-2 sm:text-[10px]">
        <BadgeCheck className="size-2.5 sm:size-3" />
        Verified
      </span>
      <button
        type="button"
        onClick={(e) => {
          e.preventDefault();
          e.stopPropagation();
          toggleCompare(compareKey);
        }}
        aria-label={inCompare ? "Remove from comparison" : "Add to comparison"}
        title="Compare"
        className={cn(
          "absolute top-2 right-2 flex size-7 items-center justify-center rounded-lg transition sm:top-2.5 sm:right-2.5",
          "before:absolute before:-inset-2 before:content-['']",
          inCompare
            ? "bg-ink text-bg shadow-sm"
            : "bg-black/55 text-white hover:bg-black/70",
        )}
      >
        <GitCompare className="size-3.5" />
      </button>
    </Link>
  );

  const body = (
    <div
      className={cn(
        "flex min-w-0 flex-1 flex-col",
        list ? "justify-between gap-2 py-0.5" : "p-3 sm:p-3.5",
      )}
    >
      <div className="min-w-0">
        <Link
          href={href}
          className={cn(
            "line-clamp-2 font-extrabold tracking-tight text-ink transition hover:text-brand",
            list ? "text-[14.5px] sm:text-[15px]" : "text-[13px] leading-snug sm:text-[13.5px]",
          )}
        >
          {product.title}
        </Link>

        <p className={cn("flex flex-wrap items-baseline gap-x-1.5 gap-y-0.5", list ? "mt-1.5" : "mt-1")}>
          <span
            className={cn(
              "font-extrabold tabular-nums tracking-tight text-ink",
              list ? "text-[16px]" : "text-[14px] sm:text-[15px]",
            )}
          >
            {product.price}
          </span>
          {unitLabel(product.unit) ? (
            <span className="text-[11px] font-medium text-ink-3">{unitLabel(product.unit)}</span>
          ) : null}
          {product.moq ? (
            <span className="text-[11px] font-semibold text-ink-3">{moqLabel(product.moq)}</span>
          ) : null}
        </p>

        <div className="mt-1 flex flex-wrap items-center gap-1">
          {hasRating ? (
            <span className="inline-flex items-center gap-0.5 rounded-md border border-line bg-bg px-1.5 py-0.5 text-[10.5px] font-extrabold text-ink">
              <Star className="size-2.5 fill-amber-400 text-amber-400" />
              {rating.toFixed(1)}
              {live.count > 0 ? (
                <span className="font-semibold text-ink-3">({live.count})</span>
              ) : null}
            </span>
          ) : (
            <span className="rounded-md border border-line bg-bg px-1.5 py-0.5 text-[10px] font-bold text-ink-3">
              New
            </span>
          )}
          {/* Response time only in list — second chip wraps in 2-up grid and
              throws equal-height rows off. */}
          {list && product.response && product.response !== "—" ? (
            <span className="inline-flex items-center gap-0.5 rounded-md border border-line bg-bg px-1.5 py-0.5 text-[10px] font-bold text-ink-3">
              <Clock className="size-2.5" />
              {product.response}
            </span>
          ) : null}
        </div>

        <p className="mt-1.5 flex min-w-0 items-center gap-1 truncate text-[11px] font-medium text-ink-3">
          <span className="truncate">{product.seller}</span>
          {product.city ? (
            <>
              <span className="text-line-strong">·</span>
              <span className="inline-flex shrink-0 items-center gap-0.5">
                <MapPin className="size-2.5" />
                {product.city}
              </span>
            </>
          ) : null}
        </p>
      </div>

      <div className={cn("flex items-center gap-1.5", list ? "pt-1" : "mt-auto pt-2.5")}>
        <button
          type="button"
          onClick={() => setQuoteOpen(true)}
          className={btn("market", "sm", list ? "min-h-9 flex-1 sm:flex-none sm:px-4" : "min-h-9 min-w-0 flex-1 !px-2 text-[11.5px] sm:text-[12px]")}
        >
          Get quote
        </button>
        {list ? (
          <button type="button" onClick={chat} className={btn("soft", "sm", "min-h-9 flex-1 sm:flex-none sm:px-4")}>
            Chat
          </button>
        ) : (
          <button
            type="button"
            onClick={chat}
            aria-label={`Message ${product.seller}`}
            className={btn("soft", "icon", "size-9 shrink-0")}
          >
            <MessageCircle className="size-3.5" />
          </button>
        )}
      </div>
    </div>
  );

  return (
    <article
      className={cn(
        "card card-hover group flex overflow-hidden",
        list ? "flex-row items-stretch gap-3 p-2.5 sm:gap-4 sm:p-3" : "h-full flex-col",
      )}
    >
      {media}
      {body}

      <EnquiryModal
        open={quoteOpen}
        onClose={() => setQuoteOpen(false)}
        title={`Request a quote — ${product.title}`}
        target={`${product.seller} · ${product.city}`}
        cta="Request quote"
        quantityDefault={product.moq.replace("MOQ ", "")}
        onSubmit={({ quantity, message }) => {
          // `product.id` is the slug — the row id lives on dbId.
          if (isRealId(product.dbId)) {
            void createProductEnquiry({ productId: product.dbId!, quantity, message }).then((r) => {
              if (r.error) return toast(r.error, "danger");
              sendEnquiry(product.seller);
              toast("Enquiry sent — the seller will reply in Messages", "success");
            });
            return;
          }
          sendEnquiry(product.seller);
        }}
      />
    </article>
  );
}

export function BusinessCard({ business }: { business: Business }) {
  const [enquiry, setEnquiry] = useState(false);
  const href = `/business/${business.slug || slugify(business.name)}`;
  const hasRating = business.rating > 0 || business.reviews > 0;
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
              {hasRating ? (
                <span className="inline-flex items-center gap-1 rounded-lg bg-card-2 px-2 py-1 text-[11px] font-extrabold text-ink">
                  <Star className="size-3 fill-amber-400 text-amber-400" />
                  {business.rating.toFixed(1)}
                  <span className="font-semibold text-ink-3">({business.reviews})</span>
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
          {business.lat !== 0 && business.lng !== 0 ? (
            <span className="inline-flex items-center gap-0.5">
              <MapPin className="size-3 shrink-0" /> Mapped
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
          if (isRealId(business.id)) {
            void createBusinessEnquiry({ businessId: business.id, quantity, message }).then((r) => {
              if (r.error) return toast(r.error, "danger");
              sendEnquiry(business.name);
              toast("Enquiry sent — they'll reply in Messages", "success");
            });
            return;
          }
          sendEnquiry(business.name);
        }}
      />
    </article>
  );
}

export function RfqCard({
  rfq,
  variant = "grid",
}: {
  rfq: Rfq;
  variant?: "grid" | "list";
}) {
  const [open, setOpen] = useState(false);
  const [quotesOpen, setQuotesOpen] = useState(false);
  /**
   * Whose side of this deal are you on?
   *
   * Every viewer was shown "Send quote", including the person who posted the
   * requirement — so a buyer looking at their own listing was invited to quote
   * on it. The detail page already made this distinction; the card never did,
   * and the card is what people actually see.
   *
   * The buyer's question is not "can I quote" but "has anyone replied yet", so
   * that is the action they get.
   */
  const authUserId = useStore((s) => s.authUser?.id);
  const isOwner = !!authUserId && authUserId === rfq.buyer?.id;
  const href = `/rfq/${encodeURIComponent(rfq.id)}`;
  const buyerHref = rfq.buyer
    ? profilePath({ id: rfq.buyer.id, handle: rfq.buyer.handle, name: rfq.buyer.name })
    : null;
  /* Status alone is not the answer. Nothing sweeps an expired requirement out
     of 'open', so a closing date in the past still carries status 'open' — the
     badge has to read the date too or it will show a green "Open" pill on a
     requirement that shut in March. */
  const expired = isRfqExpired(rfq.closesAt);
  const quotable = canQuoteRfq(rfq);
  /**
   * A status ramp, and the one place amber survives outside the section mark.
   *
   * open → green (live), cancelled → red, awarded / in progress → amber,
   * closed → neutral. The palette rule in globals.css says amber marks the
   * Marketplace section and nothing else; this is a deliberate exception,
   * because collapsing "under way" into neutral would make an awarded
   * requirement indistinguishable from a dead one, and that is information the
   * badge exists to carry. Do not copy the exception — a tinted badge here is
   * not licence for a tinted button anywhere.
   */
  const statusClass =
    quotable
      ? "bg-success/10 text-success"
      : rfq.status === "cancelled"
        ? "bg-danger/10 text-danger"
        : rfq.status === "awarded" || rfq.status === "in_progress"
          ? "bg-market/10 text-market"
          : "bg-card-2 text-ink-3";
  const statusLabel =
    expired && rfq.status === "open" ? "closed" : rfq.status.replace(/_/g, " ");
  const list = variant === "list";
  return (
    <article
      className={cn(
        "card card-hover relative flex flex-col overflow-hidden",
        list ? "h-auto" : "h-full",
      )}
    >
      {/* Status rail — open demand reads live; closed reads neutral. */}
      <div className={cn("flex flex-1 flex-col p-3.5 sm:p-4", list && "sm:p-5")}>
        {/* One line always: category truncates; status never wraps so titles
            align across the grid. */}
        <div className="flex items-center justify-between gap-2">
          <span
            className={cn(
              "inline-flex shrink-0 items-center rounded-full px-2 py-0.5 text-[10px] font-bold capitalize",
              statusClass,
            )}
          >
            {statusLabel}
          </span>
          <span className="min-w-0 truncate text-[11px] font-medium text-ink-3">
            {[rfq.category, rfq.city].filter(Boolean).join(" · ") || "Requirement"}
          </span>
        </div>

        {/**
         * The height that reserves two lines lives on the wrapper, never on the
         * clamped element.
         *
         * `line-clamp-2` turns the box into a legacy `-webkit-box`, and that
         * layout mode treats an explicit height as the clamp instead of the line
         * count — so a three-line title rendered all three lines and had the
         * third sliced through the middle by the `overflow: hidden` that came
         * with the utility. No ellipsis, just a row of half-glyphs bleeding into
         * the poster line underneath.
         *
         * Splitting them gives each one thing to do: the wrapper holds the row
         * open so titles align across the grid, the h3 counts lines.
         */}
        {/* The clamp lives on the h3 and the reserved height on the wrapper —
            see the note above for why they cannot be the same element. Both had
            been dropped in a restyle, and a requirement title is a whole
            sentence of sourcing detail, so untitled cards grew to eight lines
            and the grid rows stopped agreeing with each other. */}
        <div className={cn("mt-2.5", !list && "min-h-[2.5rem]")}>
          <h3
            className={cn(
              "line-clamp-2 text-[14px] leading-snug font-bold tracking-tight",
              list && "sm:text-[15px]",
            )}
          >
            {/* No underline on hover: the title is two clamped lines, so the
                rule lands mid-sentence and reads as a rendering fault rather
                than a link. Colour carries the affordance, as it does on the
                product and business cards. */}
            <Link href={href} className="text-ink transition hover:text-brand">
              {rfq.title}
            </Link>
          </h3>
        </div>

        {rfq.buyer || rfq.postedAt ? (
          <div className="mt-2.5 flex min-w-0 items-center gap-2">
            {rfq.buyer ? (
              <Avatar name={rfq.buyer.name} src={rfq.buyer.avatarUrl} size={22} />
            ) : null}
            <p className="min-w-0 flex-1 truncate text-[11px] font-medium text-ink-3">
              {rfq.buyer ? (
                buyerHref ? (
                  <Link
                    href={buyerHref}
                    className="font-bold text-ink-2 hover:text-brand"
                  >
                    {rfq.buyer.name}
                  </Link>
                ) : (
                  <span className="font-bold text-ink-2">{rfq.buyer.name}</span>
                )
              ) : null}
              {rfq.buyer?.company ? ` · ${rfq.buyer.company}` : ""}
              {rfq.postedAt ? ` · Posted ${postedLabel(rfq.postedAt)}` : ""}
            </p>
          </div>
        ) : null}

        <div className={cn("mt-3 grid grid-cols-3 divide-x divide-line border-y border-line py-2", list && "sm:max-w-xl")}>
          <div className="min-w-0 pr-2">
            <p className="text-[9px] font-semibold tracking-wide text-ink-3 uppercase">Quantity</p>
            <p className="mt-0.5 truncate text-[12px] font-bold text-ink">
              {rfq.quantity || "—"}
            </p>
          </div>
          <div className="min-w-0 px-2">
            <p className="text-[9px] font-semibold tracking-wide text-ink-3 uppercase">Budget</p>
            <p className="mt-0.5 truncate text-[12px] font-bold text-ink">
              {formatIndianBudget(rfq.budget)}
            </p>
          </div>
          <div className="min-w-0 pl-2">
            <p className="text-[9px] font-semibold tracking-wide text-ink-3 uppercase">Closes</p>
            <p className="mt-0.5 truncate text-[12px] font-bold text-ink">
              {rfq.closes || "Open"}
            </p>
          </div>
        </div>

        <p className="mt-2.5 text-[11px] font-medium text-ink-3">
          {rfq.quotes === 0
            ? isOwner
              ? "No quotes yet"
              : "No quotes yet — be first"
            : `${rfq.quotes} quote${rfq.quotes === 1 ? "" : "s"} received`}
        </p>

        <div className="mt-auto flex items-center gap-2 pt-3">
          <Link
            href={href}
            className={btn("outline", "sm", "min-h-9 flex-1 whitespace-nowrap")}
          >
            View details
          </Link>
          {isOwner ? (
            <button
              type="button"
              onClick={() => setQuotesOpen(true)}
              className={btn("market", "sm", "min-h-9 flex-1 whitespace-nowrap")}
            >
              {rfq.quotes > 0
                ? `View ${rfq.quotes} quote${rfq.quotes === 1 ? "" : "s"}`
                : "No quotes yet"}
            </button>
          ) : (
            <button
              type="button"
              onClick={() => setOpen(true)}
              disabled={!quotable}
              className={btn("market", "sm", "min-h-9 flex-1 whitespace-nowrap")}
            >
              {quotable ? "Send quote" : "Quotes closed"}
            </button>
          )}
        </div>
      </div>

      {isOwner ? (
        <RfqQuotesModal
          open={quotesOpen}
          onClose={() => setQuotesOpen(false)}
          rfqId={rfq.id}
        />
      ) : null}

      {isOwner ? null : isRealId(rfq.id) ? (
        <QuoteModal
          open={open}
          onClose={() => setOpen(false)}
          rfqId={rfq.id}
          rfqTitle={rfq.title}
          defaultItem={rfq.quantity}
        />
      ) : (
        <EnquiryModal
          open={open}
          onClose={() => setOpen(false)}
          title="Send a quote"
          target={rfq.title}
          cta="Submit quote"
          quantityDefault={rfq.quantity}
          onSubmit={({ message }) => respondToRfq(rfq.id, message)}
        />
      )}
    </article>
  );
}
