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
  Shirt,
  Star,
  Zap,
} from "lucide-react";
import { Avatar } from "@/components/ui/avatar";
import { Chip, Verified } from "@/components/ui/badge";
import { btn } from "@/components/ui/button";
import { EnquiryModal } from "@/components/actions/enquiry-modal";
import { QuoteModal } from "@/components/market/quote-modal";
import { createBusinessEnquiry, createProductEnquiry, isRealId } from "@/lib/rfq";
import { cn } from "@/lib/utils";
import { slugify } from "@/lib/entities";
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

export function ProductCard({ product }: { product: Product }) {
  const Icon = PRODUCT_ICON[product.icon];
  const router = useRouter();
  const [quoteOpen, setQuoteOpen] = useState(false);
  const inCompare = useStore((s) => s.compare.includes(product.id));
  const reviews = useStore((s) => s.dealReviews);
  const live = productLiveRating(product.id, reviews, product.rating);

  function chat() {
    startChatWith(product.seller);
    router.push("/messages");
  }

  return (
    <div className="card card-hover overflow-hidden">
      <div className={cn("relative flex h-32 items-center justify-center bg-gradient-to-br", product.grad)}>
        <Icon className="size-9 text-ink-2" />
        <span className="pill absolute top-2.5 left-2.5 bg-black/40 font-semibold text-white backdrop-blur-sm">
          <BadgeCheck className="size-3" />
          Verified
        </span>
        <button
          onClick={() => toggleCompare(product.id)}
          aria-label={inCompare ? "Remove from comparison" : "Add to comparison"}
          title="Compare"
          className={cn(
            "absolute top-2 right-2 flex size-7 items-center justify-center rounded-lg backdrop-blur-sm transition",
            inCompare ? "bg-brand text-white" : "bg-black/40 text-white hover:bg-black/60",
          )}
        >
          <GitCompare className="size-3.5" />
        </button>
      </div>
      <div className="p-3.5">
        <Link href={`/product/${slugify(product.title)}`} className="block truncate text-sm font-bold hover:text-brand">
          {product.title}
        </Link>
        <p className="mt-1 text-sm">
          <span className="font-extrabold">{product.price}</span>
          <span className="text-xs text-ink-3">
            {product.unit} · {product.moq}
          </span>
        </p>
        <p className="mt-1 flex items-center gap-1 text-[11px] text-ink-3">
          <Star className="size-3 fill-warning text-warning" />
          {live.count > 0 ? (
            <span>
              {live.rating.toFixed(1)} · {live.count} review{live.count === 1 ? "" : "s"}
            </span>
          ) : (
            <span>No reviews yet</span>
          )}
        </p>
        <p className="mt-1.5 flex items-center gap-1.5 truncate text-[11px] text-ink-3">
          <span className="truncate">{product.seller}</span>·
          <span className="inline-flex items-center gap-0.5">
            <MapPin className="size-3" />
            {product.city}
          </span>
        </p>
        <p className="mt-1 flex items-center gap-2.5 text-[11px]">
          <span className="inline-flex items-center gap-0.5 font-semibold">
            <Star className="size-3 fill-warning text-warning" />
            {product.rating}
          </span>
          <span className="inline-flex items-center gap-0.5 text-ink-3">
            <Clock className="size-3" />
            replies {product.response}
          </span>
        </p>
        <div className="mt-3 flex gap-2">
          <button onClick={() => setQuoteOpen(true)} className={btn("market", "sm", "flex-1")}>
            Get quote
          </button>
          <button onClick={chat} className={btn("soft", "sm")}>
            Chat
          </button>
        </div>
      </div>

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
    </div>
  );
}

export function BusinessCard({ business }: { business: Business }) {
  const [enquiry, setEnquiry] = useState(false);
  const href = `/business/${business.slug || slugify(business.name)}`;
  const hasRating = business.rating > 0 || business.reviews > 0;
  const phoneHref = business.phone
    ? `tel:${business.phone.replace(/\s/g, "")}`
    : null;

  return (
    <article
      className={cn(
        "card flex h-full flex-col p-4 transition hover:shadow-lift",
        business.isOwn && "border-brand/25 bg-brand/[0.02] ring-1 ring-brand/20",
      )}
    >
      {/* Header row */}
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
              <span className="inline-flex shrink-0 items-center gap-0.5 rounded-full bg-brand px-2 py-0.5 text-[10px] font-bold text-white">
                <Star className="size-2.5 fill-current" /> You
              </span>
            ) : null}
          </div>
          <p className="mt-0.5 truncate text-[12px] font-medium text-ink-3">
            {business.category || "Business"}
            {business.city ? ` · ${business.city}` : ""}
          </p>
          <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
            {hasRating ? (
              <span className="inline-flex items-center gap-0.5 rounded-md border border-line bg-bg px-1.5 py-0.5 text-[11px] font-extrabold text-ink">
                <Star className="size-2.5 fill-amber-400 text-amber-400" />
                {business.rating.toFixed(1)}
                <span className="font-semibold text-ink-3">
                  ({business.reviews})
                </span>
              </span>
            ) : (
              <span className="rounded-md border border-line bg-bg px-1.5 py-0.5 text-[10px] font-bold text-ink-3">
                New
              </span>
            )}
            {(business.gst || business.verified) && (
              <span className="inline-flex items-center gap-0.5 rounded-md bg-success/10 px-1.5 py-0.5 text-[10px] font-bold text-success">
                <BadgeCheck className="size-2.5" /> GST
              </span>
            )}
            {business.exporter && (
              <span className="rounded-md bg-brand/10 px-1.5 py-0.5 text-[10px] font-bold text-brand">
                Exporter
              </span>
            )}
          </div>
        </div>
      </div>

      <p className="mt-3 line-clamp-2 min-h-[2.5rem] text-[12.5px] leading-relaxed text-ink-2">
        {business.blurb || "No description yet."}
      </p>

      <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] font-medium text-ink-3">
        {business.response && business.response !== "—" && (
          <span className="inline-flex items-center gap-0.5">
            <Clock className="size-3 shrink-0" />
            {business.response}
          </span>
        )}
        {business.years > 0 && <span>{business.years} yrs</span>}
        {business.lat !== 0 && business.lng !== 0 && (
          <span className="inline-flex items-center gap-0.5 text-brand">
            <MapPin className="size-3 shrink-0" /> Mapped
          </span>
        )}
      </div>

      {/* Actions — equal height, brand-consistent */}
      <div className="mt-auto flex items-center gap-2 pt-3.5">
        <Link href={href} className={btn("outline", "sm", "min-h-9 flex-1")}>
          View profile
        </Link>
        {business.isOwn ? (
          <Link href="/profile" className={btn("primary", "sm", "min-h-9 flex-1")}>
            Manage
          </Link>
        ) : (
          <button
            type="button"
            onClick={() => setEnquiry(true)}
            className={btn("primary", "sm", "min-h-9 flex-1")}
          >
            Enquire
          </button>
        )}
        {!business.isOwn && phoneHref ? (
          <a
            href={phoneHref}
            className={btn("soft", "sm", "min-h-9 shrink-0 px-3")}
            aria-label="Call"
            title="Call"
          >
            Call
          </a>
        ) : null}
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

export function RfqCard({ rfq }: { rfq: Rfq }) {
  const [open, setOpen] = useState(false);
  return (
    <div className="card overflow-hidden p-0">
      <div className="flex items-start justify-between gap-3 p-4">
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <Chip className="bg-success/10 font-semibold text-success">Open</Chip>
            <span className="text-[11px] font-medium text-ink-3">
              {[rfq.category, rfq.city].filter(Boolean).join(" · ") || "Requirement"}
            </span>
          </div>
          <h3 className="mt-1.5 text-[14px] leading-snug font-bold tracking-tight text-ink">
            {rfq.title}
          </h3>
          <div className="mt-2.5 grid grid-cols-2 gap-2 sm:grid-cols-3">
            {rfq.quantity ? (
              <div className="rounded-xl bg-card-2/80 px-2.5 py-1.5">
                <p className="text-[10px] font-semibold text-ink-3 uppercase">Qty</p>
                <p className="truncate text-[12px] font-bold text-ink">{rfq.quantity}</p>
              </div>
            ) : null}
            <div className="rounded-xl bg-card-2/80 px-2.5 py-1.5">
              <p className="text-[10px] font-semibold text-ink-3 uppercase">Budget</p>
              <p className="truncate text-[12px] font-bold text-ink">{rfq.budget || "—"}</p>
            </div>
            <div className="rounded-xl bg-card-2/80 px-2.5 py-1.5">
              <p className="text-[10px] font-semibold text-ink-3 uppercase">Closes</p>
              <p className="truncate text-[12px] font-bold text-ink">{rfq.closes || "Open"}</p>
            </div>
          </div>
          <p className="mt-2 text-[11px] font-medium text-ink-3">
            {rfq.quotes === 0
              ? "No quotes yet"
              : `${rfq.quotes} quote${rfq.quotes === 1 ? "" : "s"} received`}
          </p>
        </div>
        <button
          type="button"
          onClick={() => setOpen(true)}
          className={btn("market", "sm", "shrink-0")}
        >
          Send quote
        </button>
      </div>

      {/* Real requirements get the full quotation form (item, amount, lead time,
          terms) which lands in the buyer's Messages; seeded demo RFQs keep the
          lightweight local flow. */}
      {isRealId(rfq.id) ? (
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
    </div>
  );
}
