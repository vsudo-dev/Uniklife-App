"use client";

import { createProductEnquiry } from "@/lib/rfq";
import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ArrowLeft,
  BadgeCheck,
  Bookmark,
  Clock,
  Download,
  FileText,
  GitCompare,
  Maximize2,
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
import { businesses, products as allProducts, type Product } from "@/lib/mock";
import { slugify } from "@/lib/entities";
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

const VARIANTS = ["Standard", "Premium", "Bulk pack", "Custom / OEM"];

export function ProductDetail({ product }: { product: Product }) {
  const router = useRouter();
  const [quote, setQuote] = useState(false);
  const [share, setShare] = useState(false);
  const [variant, setVariant] = useState(0);
  const [rateOpen, setRateOpen] = useState(false);
  const [rateStars, setRateStars] = useState(5);
  const [rateText, setRateText] = useState("");

  const bookKey = `product:${product.id}`;
  const bookmarked = useStore((s) => !!s.bookmarks[bookKey]);
  const inCompare = useStore((s) => s.compare.includes(product.id));
  const dealReviews = useStore((s) => s.dealReviews);
  const myBusiness = useStore((s) => s.userBusiness.name);
  const storeBusinesses = useStore((s) => s.businesses);

  // Attribute product views to the business owner when we can resolve them
  useEffect(() => {
    const sellerBiz =
      storeBusinesses.find((b) => b.name === product.seller) ||
      businesses.find((b) => b.name === product.seller);
    const ownerId = sellerBiz?.ownerId;
    if (!ownerId || !product.id) return;
    void trackContentView({
      kind: "product",
      subjectId: product.id,
      ownerId,
      meta: { title: product.title, seller: product.seller },
    });
  }, [product.id, product.seller, product.title, storeBusinesses]);
  const reviews = useMemo(
    () => dealReviews.filter((r) => r.productId === product.id),
    [dealReviews, product.id],
  );
  const liveRating = useMemo(
    () => productLiveRating(product.id, dealReviews, product.rating),
    [dealReviews, product.id, product.rating],
  );
  const isOwn = product.seller === myBusiness;

  const seller = businesses.find((b) => b.name === product.seller);
  const related = allProducts.filter((p) => p.id !== product.id).slice(0, 4);

  const media: MediaItem[] = [
    { id: `${product.id}-m0`, kind: "image", label: `${product.title} — main view`, grad: product.grad },
    { id: `${product.id}-m1`, kind: "image", label: `${product.title} — close-up`, grad: product.grad },
    { id: `${product.id}-m2`, kind: "image", label: `${product.title} — packaging`, grad: product.grad },
    { id: `${product.id}-m3`, kind: "video", label: `${product.title} — production line`, grad: product.grad },
    { id: `${product.id}-m4`, kind: "doc", label: `${product.title} — spec sheet (PDF)`, grad: product.grad },
  ];

  const specs: [string, string][] = [
    ["Material / grade", "Prime, IS-certified"],
    ["Finish", "Standard export-grade"],
    ["Packaging", "Palletised, export-ready"],
    ["Lead time", "5–7 days"],
    ["GST", "18%"],
    ["Delivery", "Pan-India · courier & freight"],
  ];

  function chat() {
    startChatWith(product.seller);
    router.push("/messages");
  }

  return (
    <div className="space-y-4">
      <Link href="/marketplace" className="inline-flex items-center gap-1 text-xs font-semibold text-ink-2 transition hover:text-ink">
        <ArrowLeft className="size-4" /> Marketplace
      </Link>

      <div className="grid gap-4 lg:grid-cols-[1.1fr_1fr]">
        {/* Gallery — opens the fullscreen media viewer */}
        <div>
          <button
            onClick={() => openViewer(media, 0)}
            className={cn("relative flex h-64 w-full items-center justify-center overflow-hidden rounded-2xl border border-line bg-gradient-to-br sm:h-80", product.grad)}
            aria-label="Open gallery"
          >
            <Package className="size-14 text-ink-2" />
            <span className="pill absolute right-3 bottom-3 bg-black/40 font-semibold text-white backdrop-blur-sm">
              <Maximize2 className="size-3" /> {media.length} media
            </span>
          </button>
          <div className="mt-3 grid grid-cols-5 gap-2">
            {media.map((m, i) => (
              <button
                key={m.id}
                onClick={() => openViewer(media, i)}
                aria-label={m.label}
                className={cn("relative flex h-16 items-center justify-center rounded-xl border border-line bg-gradient-to-br transition hover:opacity-90", m.grad, i === 0 ? "" : "opacity-80")}
              >
                {m.kind === "video" && <Play className="size-4 fill-white/80 text-white/80" />}
                {m.kind === "doc" && <FileText className="size-4 text-ink-2" />}
              </button>
            ))}
          </div>
        </div>

        {/* Buy box */}
        <div className="card p-5">
          <div className="flex flex-wrap items-center gap-1.5">
            <Chip className="bg-black/5 font-semibold text-ink-2 dark:bg-white/10">
              <BadgeCheck className="size-3 text-brand" /> Verified supplier
            </Chip>
            <Chip className="bg-success/10 font-semibold text-success">GST 18%</Chip>
          </div>
          <h1 className="mt-2 text-xl font-extrabold tracking-tight">{product.title}</h1>
          <p className="mt-1 flex items-baseline gap-1.5">
            <span className="text-2xl font-extrabold">{product.price}</span>
            <span className="text-sm text-ink-3">{product.unit} · {product.moq}</span>
          </p>
          <p className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-ink-3">
            <span className="inline-flex items-center gap-1 font-semibold text-ink">
              <Star className="size-3.5 fill-warning text-warning" />
              {liveRating.count > 0
                ? `${liveRating.rating.toFixed(1)} · ${liveRating.count} review${liveRating.count === 1 ? "" : "s"}`
                : "No reviews yet"}
            </span>
            <span className="inline-flex items-center gap-1">
              <Clock className="size-3.5" /> replies {product.response}
            </span>
            <span className="inline-flex items-center gap-1">
              <MapPin className="size-3.5" /> {product.city}
            </span>
          </p>

          <div className="mt-3">
            <p className="mb-1.5 text-xs font-semibold text-ink-2">Variant</p>
            <div className="flex flex-wrap gap-1.5">
              {VARIANTS.map((v, i) => (
                <button
                  key={v}
                  onClick={() => setVariant(i)}
                  className={cn("pill font-semibold", variant === i ? "bg-brand text-white" : "bg-card-2 text-ink-2 hover:text-ink")}
                >
                  {v}
                </button>
              ))}
            </div>
          </div>

          <div className="mt-4 flex flex-wrap gap-2">
            <button type="button" onClick={() => setQuote(true)} className={btn("market", "md", "flex-1")}>
              Request quote
            </button>
            <button type="button" onClick={chat} className={btn("soft", "md")}>
              <MessageSquare className="size-4" /> Chat
            </button>
            {!isOwn && (
              <button type="button" onClick={() => setRateOpen(true)} className={btn("outline", "md")}>
                <Star className="size-4" /> Rate deal
              </button>
            )}
          </div>
          <div className="mt-2 flex flex-wrap gap-2">
            <button onClick={() => toast("Opening WhatsApp…", "info")} className={btn("soft", "sm")}>
              <MessageCircle className="size-3.5" /> WhatsApp
            </button>
            <button onClick={() => toggleCompare(product.id)} className={btn(inCompare ? "primary" : "soft", "sm")}>
              <GitCompare className="size-3.5" /> {inCompare ? "Comparing" : "Compare"}
            </button>
            <button onClick={() => toggleEntityBookmark(bookKey)} className={btn(bookmarked ? "primary" : "soft", "sm")}>
              <Bookmark className={cn("size-3.5", bookmarked && "fill-current")} /> {bookmarked ? "Saved" : "Save"}
            </button>
            <button onClick={() => setShare(true)} className={btn("soft", "sm")}>
              Share
            </button>
            <button onClick={() => toast("Catalogue PDF downloaded", "success")} className={btn("soft", "sm")}>
              <Download className="size-3.5" /> Catalogue
            </button>
          </div>
        </div>
      </div>

      {/* Specifications */}
      <div className="card p-4">
        <h2 className="text-sm font-bold">Specifications</h2>
        <dl className="mt-2 grid gap-x-6 gap-y-2 sm:grid-cols-2">
          {specs.map(([k, v]) => (
            <div key={k} className="flex items-center justify-between border-b border-line/60 py-1.5 text-sm">
              <dt className="text-ink-3">{k}</dt>
              <dd className="font-semibold">{v}</dd>
            </div>
          ))}
        </dl>
      </div>

      {/* Seller */}
      <div className="card p-4">
        <h2 className="text-sm font-bold">Seller</h2>
        <div className="mt-3 flex items-center gap-3">
          <Avatar name={product.seller} size={44} shape="squircle" />
          <div className="min-w-0 flex-1">
            <p className="flex items-center gap-1 text-sm font-bold">
              <span className="truncate">{product.seller}</span>
              <Verified />
            </p>
            <p className="text-xs text-ink-3">
              {seller ? `${seller.category} · ${seller.city}` : product.city}
            </p>
          </div>
          {seller && <TrustScore score={Math.round(seller.rating * 20)} />}
        </div>
        <div className="mt-3 flex gap-2">
          <Link href={`/business/${slugify(product.seller)}`} className={btn("outline", "sm", "flex-1")}>
            Visit business
          </Link>
          <button onClick={chat} className={btn("primary", "sm", "flex-1")}>
            Message seller
          </button>
        </div>
      </div>

      {/* Reviews — from marketplace counterparties only */}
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
            No marketplace reviews yet. Counterparties rate after deals — ratings update the product
            and seller score automatically.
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
                        i < r.rating ? "fill-warning text-warning" : "text-line-strong",
                      )}
                    />
                  ))}
                </div>
                {r.text ? (
                  <p className="mt-1.5 text-[13px] leading-relaxed text-ink-2">“{r.text}”</p>
                ) : null}
                <p className="mt-1 text-[11px] font-semibold text-ink-3">{r.from}</p>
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
            <button type="button" onClick={() => setRateOpen(false)} className={btn("outline", "md", "flex-1")}>
              Cancel
            </button>
            <button
              type="button"
              onClick={() => {
                submitDealReview({
                  productId: product.id,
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
                      n <= rateStars ? "fill-warning text-warning" : "text-line-strong",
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

      {/* AI summary */}
      <div className="card border-ai/20 bg-gradient-to-br from-ai/10 via-transparent to-brand/10 p-4">
        <p className="flex items-start gap-2 text-xs leading-relaxed text-ink-2">
          <Sparkles className="mt-0.5 size-4 shrink-0 text-ai" />
          <span>
            <span className="font-semibold text-ink">AI summary:</span> Competitively priced with a
            fast-responding, GST-verified seller. Strong fit for repeat B2B orders — request a quote
            to lock quarterly pricing.
          </span>
        </p>
      </div>

      {/* Related */}
      <section>
        <h2 className="mb-3 text-sm font-bold">Related products</h2>
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
          {related.map((p) => (
            <ProductCard key={p.id} product={p} />
          ))}
        </div>
      </section>

      <EnquiryModal
        open={quote}
        onClose={() => setQuote(false)}
        title={`Request a quote — ${product.title}`}
        target={`${product.seller} · ${product.city}`}
        cta="Request quote"
        quantityDefault={product.moq.replace("MOQ ", "")}
        onSubmit={({ quantity, message }) => {
          // Records the enquiry against the seller's business (it shows in their
          // workspace Enquiries page) and opens a chat thread with a product card.
          // Must use dbId — `product.id` is the slug and is not a valid row id.
          if (!product.dbId) {
            sendEnquiry(product.seller);
            return;
          }
          void createProductEnquiry({ productId: product.dbId, quantity, message }).then((res) => {
            if (res.error) {
              toast(res.error, "danger");
              return;
            }
            sendEnquiry(product.seller);
            toast("Enquiry sent — the seller will reply in Messages", "success");
          });
        }}
      />
      <ShareSheet open={share} onClose={() => setShare(false)} title={product.title} seed={product.id} />
    </div>
  );
}
