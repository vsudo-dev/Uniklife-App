"use client";

/**
 * Product detail — live catalogue only.
 * Gallery from product_media · specs from product_specs · related from DB.
 * No mock products, fake variants, or placeholder media.
 */
import { createProductEnquiry } from "@/lib/rfq";
import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ArrowLeft,
  BadgeCheck,
  Bookmark,
  Clock,
  FileText,
  GitCompare,
  MapPin,
  MessageCircle,
  MessageSquare,
  Package,
  Play,
  Sparkles,
  Star,
} from "lucide-react";
import { Avatar } from "@/components/ui/avatar";
import { Chip, TrustScore, Verified } from "@/components/ui/badge";
import { btn } from "@/components/ui/button";
import { ProductCard } from "@/components/market/market-cards";
import { EnquiryModal } from "@/components/actions/enquiry-modal";
import { ShareSheet } from "@/components/feed/share-sheet";
import type { Product } from "@/lib/mock";
import {
  openViewer,
  productLiveRating,
  sendEnquiry,
  startChatWith,
  submitDealReview,
  toast,
  toggleCompare,
  toggleEntityBookmark,
  useStore,
  type MediaItem,
} from "@/lib/store";
import { cn } from "@/lib/utils";
import { trackContentView } from "@/lib/user-analytics";
import { Field, Modal } from "@/components/ui/modal";

function productHref(p: Product): string {
  const key = p.slug || p.dbId || p.id;
  return `/product/${encodeURIComponent(key)}`;
}

function businessHref(p: Product): string {
  if (p.businessSlug) return `/business/${encodeURIComponent(p.businessSlug)}`;
  if (p.businessId) return `/business/${encodeURIComponent(p.businessId)}`;
  return "/directory";
}

function galleryItems(product: Product): MediaItem[] {
  const real =
    product.media
      ?.filter((m) => m.url)
      .map((m, i) => ({
        id: m.id || `${product.dbId || product.id}-m${i}`,
        kind: (m.kind === "video"
          ? "video"
          : m.kind === "doc"
            ? "doc"
            : "image") as MediaItem["kind"],
        label: m.label || `${product.title} · ${i + 1}`,
        grad: product.grad,
        url: m.url,
      })) ?? [];

  if (real.length) return real;

  // Real imageUrls without media rows
  if (product.imageUrls?.length) {
    return product.imageUrls.map((url, i) => ({
      id: `${product.dbId || product.id}-img${i}`,
      kind: "image" as const,
      label: `${product.title} · ${i + 1}`,
      grad: product.grad,
      url,
    }));
  }

  // Honest empty — no fake packaging/video slides
  return [];
}

function specsFromProduct(product: Product): [string, string][] {
  if (product.specs?.length) {
    return product.specs.map((x) => [x.key, x.value] as [string, string]);
  }
  // Only show fields that exist on the live row — never invent material/GST
  const rows: [string, string][] = [];
  if (product.unit) rows.push(["Unit", product.unit]);
  if (product.moq) rows.push(["MOQ", product.moq]);
  if (product.city) rows.push(["Location", product.city]);
  if (product.response) rows.push(["Response time", product.response]);
  if (product.price) rows.push(["Listed price", product.price]);
  return rows;
}

export function ProductDetail({
  product,
  related = [],
}: {
  product: Product;
  related?: Product[];
}) {
  const router = useRouter();
  const [quote, setQuote] = useState(false);
  const [share, setShare] = useState(false);
  const [activeMedia, setActiveMedia] = useState(0);
  const [rateOpen, setRateOpen] = useState(false);
  const [rateStars, setRateStars] = useState(5);
  const [rateText, setRateText] = useState("");

  const bookKey = `product:${product.dbId || product.id}`;
  const bookmarked = useStore((s) => !!s.bookmarks[bookKey]);
  const compareKey = product.dbId || product.id;
  const inCompare = useStore((s) => s.compare.includes(compareKey));
  const dealReviews = useStore((s) => s.dealReviews);
  const myBusiness = useStore((s) => s.userBusiness.name);
  const storeBusinesses = useStore((s) => s.businesses);

  useEffect(() => {
    const sellerBiz =
      storeBusinesses.find((b) => b.name === product.seller) ||
      storeBusinesses.find((b) => b.id === product.businessId);
    const ownerId = sellerBiz?.ownerId;
    if (!ownerId || !(product.dbId || product.id)) return;
    void trackContentView({
      kind: "product",
      subjectId: product.dbId || product.id,
      ownerId,
      meta: { title: product.title, seller: product.seller },
    });
  }, [
    product.dbId,
    product.id,
    product.seller,
    product.title,
    product.businessId,
    storeBusinesses,
  ]);

  const reviewKey = product.dbId || product.id;
  const reviews = useMemo(
    () => dealReviews.filter((r) => r.productId === reviewKey || r.productId === product.id),
    [dealReviews, reviewKey, product.id],
  );
  const liveRating = useMemo(
    () => productLiveRating(reviewKey, dealReviews, product.rating),
    [dealReviews, reviewKey, product.rating],
  );
  const isOwn = product.seller === myBusiness;

  const media = useMemo(() => galleryItems(product), [product]);
  const specs = useMemo(() => specsFromProduct(product), [product]);
  const hero = media[activeMedia] ?? null;
  const heroUrl = hero?.url || product.imageUrls?.[0];

  function chat() {
    startChatWith(product.seller);
    router.push("/messages");
  }

  return (
    <div className="space-y-4">
      <Link
        href="/marketplace"
        className="inline-flex items-center gap-1 text-xs font-semibold text-ink-2 transition hover:text-ink"
      >
        <ArrowLeft className="size-4" /> Marketplace
      </Link>

      <div className="grid gap-4 lg:grid-cols-[1.1fr_1fr]">
        {/* Gallery — real images only */}
        <div>
          <button
            type="button"
            onClick={() => {
              if (media.length) openViewer(media, activeMedia);
            }}
            disabled={!media.length}
            className={cn(
              "relative flex h-64 w-full items-center justify-center overflow-hidden rounded-2xl border border-line sm:h-80",
              !heroUrl && `bg-gradient-to-br ${product.grad}`,
            )}
            aria-label={media.length ? "Open gallery" : "No product photos yet"}
          >
            {heroUrl ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={heroUrl}
                alt={hero?.label || product.title}
                className="absolute inset-0 size-full object-cover"
              />
            ) : (
              <div className="flex flex-col items-center gap-2 text-ink-3">
                <Package className="size-12 opacity-60" />
                <span className="text-[12px] font-semibold">No photos yet</span>
              </div>
            )}
            {media.length > 0 ? (
              <span className="pill absolute right-3 bottom-3 bg-black/45 font-semibold text-white backdrop-blur-sm">
                {media.length} photo{media.length === 1 ? "" : "s"}
              </span>
            ) : null}
          </button>

          {media.length > 1 ? (
            <div className="mt-3 grid grid-cols-5 gap-2">
              {media.slice(0, 10).map((m, i) => (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => {
                    setActiveMedia(i);
                    if (m.url) openViewer(media, i);
                  }}
                  aria-label={m.label}
                  className={cn(
                    "relative flex h-16 items-center justify-center overflow-hidden rounded-xl border transition",
                    i === activeMedia
                      ? "border-brand ring-2 ring-brand/25"
                      : "border-line opacity-90 hover:opacity-100",
                    !m.url && `bg-gradient-to-br ${m.grad}`,
                  )}
                >
                  {m.url && (m.kind === "image" || !m.kind) ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={m.url}
                      alt=""
                      className="absolute inset-0 size-full object-cover"
                    />
                  ) : null}
                  {m.kind === "video" && (
                    <Play className="relative size-4 fill-white/80 text-white/80" />
                  )}
                  {m.kind === "doc" && (
                    <FileText className="relative size-4 text-ink-2" />
                  )}
                </button>
              ))}
            </div>
          ) : null}
        </div>

        {/* Buy box */}
        <div className="card p-5">
          <div className="flex flex-wrap items-center gap-1.5">
            {product.sellerVerified !== false ? (
              <Chip className="bg-black/5 font-semibold text-ink-2 dark:bg-white/10">
                <BadgeCheck className="size-3 text-brand" /> Verified supplier
              </Chip>
            ) : null}
            {product.city ? (
              <Chip className="bg-card-2 font-semibold text-ink-2">
                <MapPin className="size-3" /> {product.city}
              </Chip>
            ) : null}
          </div>
          <h1 className="mt-2 text-xl font-extrabold tracking-tight">
            {product.title}
          </h1>
          {product.description ? (
            <p className="mt-2 text-[13px] leading-relaxed text-ink-2">
              {product.description}
            </p>
          ) : null}
          <p className="mt-2 flex items-baseline gap-1.5">
            <span className="text-2xl font-extrabold">{product.price}</span>
            <span className="text-sm text-ink-3">
              {[product.unit, product.moq].filter(Boolean).join(" · ")}
            </span>
          </p>
          <p className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-ink-3">
            <span className="inline-flex items-center gap-1 font-semibold text-ink">
              <Star className="size-3.5 fill-warning text-warning" />
              {liveRating.count > 0
                ? `${liveRating.rating.toFixed(1)} · ${liveRating.count} review${liveRating.count === 1 ? "" : "s"}`
                : product.rating > 0
                  ? product.rating.toFixed(1)
                  : "No reviews yet"}
            </span>
            {product.response ? (
              <span className="inline-flex items-center gap-1">
                <Clock className="size-3.5" /> replies {product.response}
              </span>
            ) : null}
          </p>

          <div className="mt-4 flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => setQuote(true)}
              className={btn("market", "md", "flex-1")}
            >
              Request quote
            </button>
            <button type="button" onClick={chat} className={btn("soft", "md")}>
              <MessageSquare className="size-4" /> Chat
            </button>
            {!isOwn && (
              <button
                type="button"
                onClick={() => setRateOpen(true)}
                className={btn("outline", "md")}
              >
                <Star className="size-4" /> Rate deal
              </button>
            )}
          </div>
          <div className="mt-2 flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() =>
                toast("Use Chat or Request quote to reach the seller", "info")
              }
              className={btn("soft", "sm")}
            >
              <MessageCircle className="size-3.5" /> WhatsApp
            </button>
            <button
              type="button"
              onClick={() => toggleCompare(compareKey)}
              className={btn(inCompare ? "primary" : "soft", "sm")}
            >
              <GitCompare className="size-3.5" />{" "}
              {inCompare ? "Comparing" : "Compare"}
            </button>
            <button
              type="button"
              onClick={() => toggleEntityBookmark(bookKey)}
              className={btn(bookmarked ? "primary" : "soft", "sm")}
            >
              <Bookmark className={cn("size-3.5", bookmarked && "fill-current")} />{" "}
              {bookmarked ? "Saved" : "Save"}
            </button>
            <button
              type="button"
              onClick={() => setShare(true)}
              className={btn("soft", "sm")}
            >
              Share
            </button>
          </div>
        </div>
      </div>

      {/* Specifications — only real fields */}
      {specs.length > 0 ? (
        <div className="card p-4">
          <h2 className="text-sm font-bold">Details</h2>
          <dl className="mt-2 grid gap-x-6 gap-y-2 sm:grid-cols-2">
            {specs.map(([k, v]) => (
              <div
                key={k}
                className="flex items-center justify-between border-b border-line/60 py-1.5 text-sm"
              >
                <dt className="text-ink-3">{k}</dt>
                <dd className="font-semibold text-right">{v}</dd>
              </div>
            ))}
          </dl>
        </div>
      ) : null}

      {/* Seller — live fields from product join */}
      <div className="card p-4">
        <h2 className="text-sm font-bold">Seller</h2>
        <div className="mt-3 flex items-center gap-3">
          <Avatar
            name={product.seller}
            src={product.sellerLogoUrl}
            size={44}
            shape="squircle"
          />
          <div className="min-w-0 flex-1">
            <p className="flex items-center gap-1 text-sm font-bold">
              <span className="truncate">{product.seller}</span>
              {product.sellerVerified !== false ? <Verified /> : null}
            </p>
            <p className="text-xs text-ink-3">
              {[product.sellerCategory, product.city].filter(Boolean).join(" · ") ||
                "Business on Unikbiz"}
            </p>
          </div>
          {product.sellerRating != null && product.sellerRating > 0 ? (
            <TrustScore score={Math.round(product.sellerRating * 20)} />
          ) : null}
        </div>
        <div className="mt-3 flex gap-2">
          <Link
            href={businessHref(product)}
            className={btn("outline", "sm", "flex-1")}
          >
            Visit business
          </Link>
          <button
            type="button"
            onClick={chat}
            className={btn("primary", "sm", "flex-1")}
          >
            Message seller
          </button>
        </div>
      </div>

      {/* Reviews */}
      <div className="card p-4">
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-sm font-bold">Reviews</h2>
          <span className="inline-flex items-center gap-1 text-xs font-semibold">
            <Star className="size-3.5 fill-warning text-warning" />
            {liveRating.count > 0 ? liveRating.rating.toFixed(1) : "—"}
            <span className="font-normal text-ink-3">
              ({liveRating.count} review{liveRating.count === 1 ? "" : "s"})
            </span>
          </span>
        </div>
        {reviews.length === 0 ? (
          <p className="mt-3 text-sm text-ink-3">
            No marketplace reviews yet. Counterparties rate after deals —
            ratings update the product and seller score automatically.
          </p>
        ) : (
          <div className="mt-3 space-y-3">
            {reviews.map((r) => (
              <div key={r.id} className="rounded-xl bg-card-2 p-3">
                <div className="flex items-center gap-1">
                  {Array.from({ length: 5 }).map((_, i) => (
                    <Star
                      key={i}
                      className={cn(
                        "size-3",
                        i < r.rating
                          ? "fill-warning text-warning"
                          : "text-line-strong",
                      )}
                    />
                  ))}
                </div>
                {r.text ? (
                  <p className="mt-1.5 text-[13px] leading-relaxed text-ink-2">
                    “{r.text}”
                  </p>
                ) : null}
                <p className="mt-1 text-[11px] font-semibold text-ink-3">
                  {r.from}
                </p>
              </div>
            ))}
          </div>
        )}
      </div>

      <Modal
        open={rateOpen}
        onClose={() => setRateOpen(false)}
        title="Rate this deal"
        sub="Your review updates the public product rating"
        footer={
          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => setRateOpen(false)}
              className={btn("outline", "md", "flex-1")}
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={() => {
                submitDealReview({
                  productId: reviewKey,
                  productTitle: product.title,
                  from: "Verified buyer",
                  rating: rateStars,
                  text: rateText,
                });
                setRateOpen(false);
                setRateText("");
              }}
              className={btn("primary", "md", "flex-1")}
            >
              Submit review
            </button>
          </div>
        }
      >
        <div className="space-y-3.5">
          <div>
            <p className="mb-1.5 text-xs font-semibold text-ink-2">Rating</p>
            <div className="flex gap-1">
              {[1, 2, 3, 4, 5].map((n) => (
                <button
                  key={n}
                  type="button"
                  onClick={() => setRateStars(n)}
                  className="rounded-lg p-1 transition hover:bg-card-2"
                  aria-label={`${n} stars`}
                >
                  <Star
                    className={cn(
                      "size-7",
                      n <= rateStars
                        ? "fill-warning text-warning"
                        : "text-line-strong",
                    )}
                  />
                </button>
              ))}
            </div>
          </div>
          <Field label="Comment (optional)">
            <textarea
              className="input min-h-24 resize-y"
              value={rateText}
              onChange={(e) => setRateText(e.target.value)}
              placeholder="How was quality, delivery and communication?"
            />
          </Field>
        </div>
      </Modal>

      {/* Related — live products only */}
      {related.length > 0 ? (
        <section>
          <h2 className="mb-3 text-sm font-bold">Related products</h2>
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
            {related.map((p) => (
              <ProductCard key={p.dbId || p.id} product={p} />
            ))}
          </div>
        </section>
      ) : null}

      <EnquiryModal
        open={quote}
        onClose={() => setQuote(false)}
        title={`Request a quote — ${product.title}`}
        target={`${product.seller}${product.city ? ` · ${product.city}` : ""}`}
        cta="Request quote"
        quantityDefault={(product.moq || "").replace(/^MOQ\s*/i, "") || "1"}
        onSubmit={({ quantity, message }) => {
          if (!product.dbId) {
            sendEnquiry(product.seller);
            toast("Enquiry noted — open Messages to follow up", "info");
            return;
          }
          void createProductEnquiry({
            productId: product.dbId,
            quantity,
            message,
          }).then((res) => {
            if (res.error) {
              toast(res.error, "danger");
              return;
            }
            sendEnquiry(product.seller);
            toast(
              "Enquiry sent — the seller will reply in Messages",
              "success",
            );
          });
        }}
      />
      <ShareSheet
        open={share}
        onClose={() => setShare(false)}
        title={product.title}
        seed={productHref(product)}
      />
    </div>
  );
}
