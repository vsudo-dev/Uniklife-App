"use client";

/**
 * Product full view — rail-free, wide canvas.
 * Gallery · buy box · specs · seller · reviews · related.
 * Live catalogue only (no mock media / fake specs).
 */
import { createProductEnquiry } from "@/lib/rfq";
import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ArrowLeft,
  BadgeCheck,
  Bookmark,
  ChevronRight,
  Clock,
  FileText,
  GitCompare,
  MapPin,
  MessageSquare,
  Package,
  Play,
  Share2,
  Star,
} from "lucide-react";
import { Avatar } from "@/components/ui/avatar";
import { TrustScore, Verified } from "@/components/ui/badge";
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

  if (product.imageUrls?.length) {
    return product.imageUrls.map((url, i) => ({
      id: `${product.dbId || product.id}-img${i}`,
      kind: "image" as const,
      label: `${product.title} · ${i + 1}`,
      grad: product.grad,
      url,
    }));
  }

  return [];
}

function specsFromProduct(product: Product): [string, string][] {
  if (product.specs?.length) {
    return product.specs.map((x) => [x.key, x.value] as [string, string]);
  }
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
    () =>
      dealReviews.filter(
        (r) => r.productId === reviewKey || r.productId === product.id,
      ),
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

  const ratingLabel =
    liveRating.count > 0
      ? `${liveRating.rating.toFixed(1)} · ${liveRating.count} review${liveRating.count === 1 ? "" : "s"}`
      : product.rating > 0
        ? product.rating.toFixed(1)
        : "New";

  return (
    <div className="ub-product-page">
      {/* ── Top bar ───────────────────────────────────────────────────── */}
      <header className="ub-product-topbar">
        <Link href="/marketplace" className="ub-product-back">
          <ArrowLeft className="size-4" strokeWidth={2.2} />
          <span className="hidden sm:inline">Marketplace</span>
        </Link>
        <div className="min-w-0 flex-1">
          <p className="truncate text-[13px] font-bold tracking-tight text-ink">
            {product.title}
          </p>
          <p className="truncate text-[11px] text-ink-3">
            {[product.seller, product.city].filter(Boolean).join(" · ")}
          </p>
        </div>
        <div className="flex shrink-0 items-center gap-1">
          <button
            type="button"
            onClick={() => toggleEntityBookmark(bookKey)}
            className={cn(
              "ub-product-icon-btn",
              bookmarked && "text-brand",
            )}
            aria-label={bookmarked ? "Saved" : "Save"}
          >
            <Bookmark
              className={cn("size-4", bookmarked && "fill-current")}
              strokeWidth={2}
            />
          </button>
          <button
            type="button"
            onClick={() => setShare(true)}
            className="ub-product-icon-btn"
            aria-label="Share"
          >
            <Share2 className="size-4" strokeWidth={2} />
          </button>
        </div>
      </header>

      {/* ── Hero stage: gallery + buy box ─────────────────────────────── */}
      <div className="ub-product-hero">
        {/* Gallery */}
        <section className="ub-product-gallery" aria-label="Product photos">
          <button
            type="button"
            onClick={() => {
              if (media.length) openViewer(media, activeMedia);
            }}
            disabled={!media.length}
            className={cn(
              "ub-product-stage",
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
              <div className="flex flex-col items-center gap-2.5 text-ink-3">
                <span className="flex size-16 items-center justify-center rounded-2xl bg-card-2/80">
                  <Package className="size-8 opacity-70" strokeWidth={1.6} />
                </span>
                <span className="text-[12px] font-semibold">No photos yet</span>
              </div>
            )}
            {media.length > 0 ? (
              <span className="ub-product-count">
                {activeMedia + 1} / {media.length}
              </span>
            ) : null}
          </button>

          {media.length > 1 ? (
            <div className="ub-product-thumbs">
              {media.slice(0, 8).map((m, i) => (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => setActiveMedia(i)}
                  onDoubleClick={() => {
                    if (m.url) openViewer(media, i);
                  }}
                  aria-label={m.label}
                  aria-current={i === activeMedia}
                  className={cn(
                    "ub-product-thumb",
                    i === activeMedia && "ub-product-thumb--active",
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
                    <Play className="relative size-3.5 fill-white/90 text-white/90" />
                  )}
                  {m.kind === "doc" && (
                    <FileText className="relative size-3.5 text-ink-2" />
                  )}
                </button>
              ))}
            </div>
          ) : null}
        </section>

        {/* Buy box — sticky on desktop */}
        <aside className="ub-product-buy">
          <div className="ub-product-buy-inner">
            <div className="flex flex-wrap items-center gap-1.5">
              {product.sellerVerified !== false ? (
                <span className="ub-product-chip ub-product-chip--brand">
                  <BadgeCheck className="size-3" strokeWidth={2.2} />
                  Verified supplier
                </span>
              ) : null}
              {product.city ? (
                <span className="ub-product-chip">
                  <MapPin className="size-3" strokeWidth={2.2} />
                  {product.city}
                </span>
              ) : null}
              {product.featured ? (
                <span className="ub-product-chip ub-product-chip--market">
                  Featured
                </span>
              ) : null}
            </div>

            <h1 className="ub-product-title">{product.title}</h1>

            <div className="ub-product-price-row">
              <p className="ub-product-price">{product.price}</p>
              {(product.unit || product.moq) && (
                <p className="ub-product-meta">
                  {[product.unit, product.moq].filter(Boolean).join(" · ")}
                </p>
              )}
            </div>

            <div className="ub-product-stats">
              <span className="inline-flex items-center gap-1 font-semibold text-ink">
                <Star className="size-3.5 fill-warning text-warning" />
                {ratingLabel}
              </span>
              {product.response ? (
                <span className="inline-flex items-center gap-1 text-ink-3">
                  <Clock className="size-3.5" />
                  Replies {product.response}
                </span>
              ) : null}
            </div>

            {product.description ? (
              <p className="ub-product-desc">{product.description}</p>
            ) : null}

            <div className="ub-product-cta">
              <button
                type="button"
                onClick={() => setQuote(true)}
                className={btn("market", "lg", "w-full")}
              >
                Request quote
              </button>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={chat}
                  className={btn("soft", "md", "w-full")}
                >
                  <MessageSquare className="size-4" />
                  Chat
                </button>
                <button
                  type="button"
                  onClick={() => toggleCompare(compareKey)}
                  className={btn(inCompare ? "primary" : "soft", "md", "w-full")}
                >
                  <GitCompare className="size-4" />
                  {inCompare ? "Comparing" : "Compare"}
                </button>
              </div>
              {!isOwn ? (
                <button
                  type="button"
                  onClick={() => setRateOpen(true)}
                  className={btn("outline", "sm", "w-full")}
                >
                  <Star className="size-3.5" />
                  Rate this deal
                </button>
              ) : null}
            </div>

            {/* Seller strip inside buy box */}
            <div className="ub-product-seller-strip">
              <Avatar
                name={product.seller}
                src={product.sellerLogoUrl}
                size={40}
                shape="squircle"
              />
              <div className="min-w-0 flex-1">
                <p className="flex items-center gap-1 text-[13px] font-bold tracking-tight">
                  <span className="truncate">{product.seller}</span>
                  {product.sellerVerified !== false ? <Verified /> : null}
                </p>
                <p className="truncate text-[11px] text-ink-3">
                  {[product.sellerCategory, product.city]
                    .filter(Boolean)
                    .join(" · ") || "Business on Unikbiz"}
                </p>
              </div>
              <Link
                href={businessHref(product)}
                className="ub-product-icon-btn shrink-0"
                aria-label="Visit business"
              >
                <ChevronRight className="size-4" />
              </Link>
            </div>
          </div>
        </aside>
      </div>

      {/* ── Details + reviews ─────────────────────────────────────────── */}
      <div className="ub-product-body">
        {specs.length > 0 ? (
          <section className="ub-product-panel ub-product-panel--wide">
            <h2 className="ub-product-h2">Specifications</h2>
            <dl className="ub-product-specs">
              {specs.map(([k, v]) => (
                <div key={k} className="ub-product-spec">
                  <dt>{k}</dt>
                  <dd>{v}</dd>
                </div>
              ))}
            </dl>
          </section>
        ) : null}

        <section className="ub-product-panel">
          <div className="flex items-center justify-between gap-2">
            <h2 className="ub-product-h2">Seller</h2>
            {product.sellerRating != null && product.sellerRating > 0 ? (
              <TrustScore score={Math.round(product.sellerRating * 20)} />
            ) : null}
          </div>
          <div className="mt-4 flex items-center gap-3">
            <Avatar
              name={product.seller}
              src={product.sellerLogoUrl}
              size={52}
              shape="squircle"
            />
            <div className="min-w-0 flex-1">
              <p className="flex items-center gap-1.5 text-[15px] font-bold tracking-tight">
                <span className="truncate">{product.seller}</span>
                {product.sellerVerified !== false ? <Verified /> : null}
              </p>
              <p className="mt-0.5 text-[12px] text-ink-3">
                {[product.sellerCategory, product.city]
                  .filter(Boolean)
                  .join(" · ") || "Verified catalogue on Unikbiz"}
              </p>
            </div>
          </div>
          <div className="mt-4 grid grid-cols-2 gap-2">
            <Link
              href={businessHref(product)}
              className={btn("outline", "md", "w-full")}
            >
              Visit business
            </Link>
            <button
              type="button"
              onClick={chat}
              className={btn("primary", "md", "w-full")}
            >
              Message seller
            </button>
          </div>
        </section>

        <section className="ub-product-panel">
          <div className="flex items-center justify-between gap-2">
            <h2 className="ub-product-h2">Reviews</h2>
            <span className="inline-flex items-center gap-1 text-[12px] font-semibold tabular-nums">
              <Star className="size-3.5 fill-warning text-warning" />
              {liveRating.count > 0 ? liveRating.rating.toFixed(1) : "—"}
              <span className="font-normal text-ink-3">
                ({liveRating.count})
              </span>
            </span>
          </div>
          {reviews.length === 0 ? (
            <div className="ub-product-empty-reviews">
              <Star className="size-5 text-ink-3 opacity-50" strokeWidth={1.6} />
              <p>
                No marketplace reviews yet. Buyers rate after deals — scores
                update this product automatically.
              </p>
            </div>
          ) : (
            <div className="mt-4 space-y-3">
              {reviews.map((r) => (
                <article key={r.id} className="ub-product-review">
                  <div className="flex items-center gap-0.5">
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
                    <p className="mt-2 text-[13px] leading-relaxed text-ink-2">
                      “{r.text}”
                    </p>
                  ) : null}
                  <p className="mt-1.5 text-[11px] font-semibold text-ink-3">
                    {r.from}
                  </p>
                </article>
              ))}
            </div>
          )}
        </section>
      </div>

      {/* ── Related ───────────────────────────────────────────────────── */}
      {related.length > 0 ? (
        <section className="ub-product-related">
          <div className="mb-4 flex items-end justify-between gap-3">
            <div>
              <h2 className="text-[15px] font-extrabold tracking-tight">
                Related products
              </h2>
              <p className="mt-0.5 text-[12px] text-ink-3">
                More from similar suppliers
              </p>
            </div>
            <Link
              href="/marketplace"
              className="inline-flex min-h-8 items-center rounded-lg px-1 text-[12px] font-bold text-brand transition hover:bg-brand/5 hover:brightness-110"
            >
              Browse all
            </Link>
          </div>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
            {related.map((p) => (
              <ProductCard key={p.dbId || p.id} product={p} />
            ))}
          </div>
        </section>
      ) : null}

      {/* ── Modals ────────────────────────────────────────────────────── */}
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
