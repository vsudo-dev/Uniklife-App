"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  BadgeCheck,
  Bookmark,
  CalendarDays,
  ClipboardList,
  FileText,
  IndianRupee,
  MapPin,
  MessageCircle,
  Package,
  Pencil,
  Send,
  Trash2,
} from "lucide-react";
import { QuoteModal } from "@/components/market/quote-modal";
import { RfqEditModal } from "@/components/market/rfq-edit-modal";
import { Avatar } from "@/components/ui/avatar";
import { Verified } from "@/components/ui/badge";
import { btn } from "@/components/ui/button";
import { confirmDialog } from "@/lib/confirm";
import {
  canQuoteRfq,
  daysUntilClose,
  formatIndianBudget,
  isRfqExpired,
  postedLabel,
} from "@/lib/marketplace-rfq";
import { profilePath } from "@/lib/profiles";
import { deleteMyRfq, type Rfq as DbRfq } from "@/lib/rfq";
import { startChatWith, toast, toggleEntityBookmark, useStore } from "@/lib/store";
import type { Rfq } from "@/lib/mock";
import { cn } from "@/lib/utils";

function absoluteDate(iso?: string | null, withTime = false): string {
  if (!iso) return "Not specified";
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "Not specified";
  return new Intl.DateTimeFormat("en-IN", {
    day: "numeric",
    month: "long",
    year: "numeric",
    ...(withTime ? { hour: "numeric", minute: "2-digit" } : null),
  }).format(date);
}

function closingDetail(closesAt?: string | null): string {
  const days = daysUntilClose(closesAt);
  if (days === null) return "No closing date";
  if (days < 0) return "Closed";
  if (days === 0) return "Closes today";
  if (days === 1) return "1 day left";
  return `${days} days left`;
}

function statusTone(status: Rfq["status"]): string {
  if (status === "open") return "bg-success/10 text-success";
  if (status === "cancelled") return "bg-danger/10 text-danger";
  if (status === "awarded" || status === "in_progress") {
    return "bg-market/10 text-market";
  }
  return "bg-card-2 text-ink-3";
}

function editableRfq(rfq: Rfq): DbRfq {
  return {
    id: rfq.id,
    buyerId: rfq.buyer?.id || "",
    title: rfq.title,
    description: rfq.description,
    category: rfq.category,
    city: rfq.city,
    budget: rfq.budget,
    quantity: rfq.quantity || "",
    status: rfq.status,
    quoteCount: rfq.quotes,
    closesAt: rfq.closesAt || null,
    awardedQuoteId: null,
    awardedAt: null,
    completedAt: null,
    createdAt: rfq.postedAt || "",
  };
}

export function RfqDetail({ initialRfq }: { initialRfq: Rfq }) {
  const router = useRouter();
  const authUser = useStore((state) => state.authUser);
  const [rfq, setRfq] = useState(initialRfq);
  const [quoteOpen, setQuoteOpen] = useState(false);
  const [editOpen, setEditOpen] = useState(false);
  const [withdrawing, setWithdrawing] = useState(false);

  const isOwner = !!authUser?.id && authUser.id === rfq.buyer?.id;
  /* Expiry is derived, never stored: nothing sweeps a requirement out of
     'open' when its closing date passes, so status alone would show a green
     "Open" badge and a live quote button on something that shut months ago —
     and the RPC would then refuse the quote after the supplier wrote it. */
  const expired = isRfqExpired(rfq.closesAt);
  const saved = useStore((s) => !!s.bookmarks[`rfq:${rfq.id}`]);
  const quotable = canQuoteRfq(rfq);
  const buyerHref = rfq.buyer
    ? profilePath({
        id: rfq.buyer.id,
        handle: rfq.buyer.handle,
        name: rfq.buyer.name,
        selfId: authUser?.id,
      })
    : "/explore";
  const dbRfq = useMemo(() => editableRfq(rfq), [rfq]);
  const loginHref = `/login?next=${encodeURIComponent(`/rfq/${rfq.id}`)}`;

  async function withdraw() {
    const ok = await confirmDialog({
      title: "Withdraw this requirement?",
      detail: rfq.title,
      description: rfq.quotes
        ? `It comes off the marketplace and out of the feed. ${rfq.quotes} supplier${
            rfq.quotes === 1 ? " has" : "s have"
          } already quoted; their quotation records remain.`
        : "It comes off the marketplace and out of the feed, and suppliers can no longer quote on it.",
      confirmLabel: "Withdraw requirement",
      tone: "danger",
      icon: "trash",
    });
    if (!ok) return;
    setWithdrawing(true);
    const result = await deleteMyRfq(rfq.id);
    setWithdrawing(false);
    if (result.error) {
      toast(result.error, "danger");
      return;
    }
    toast("Requirement withdrawn", "success");
    router.replace("/marketplace");
    router.refresh();
  }

  const facts = [
    { label: "Quantity", value: rfq.quantity || "Not specified", icon: Package },
    { label: "Budget", value: formatIndianBudget(rfq.budget), icon: IndianRupee },
    { label: "Delivery city", value: rfq.city || "Not specified", icon: MapPin },
    { label: "Category", value: rfq.category || "General", icon: ClipboardList },
    {
      label: "Closing date",
      value: `${absoluteDate(rfq.closesAt)} · ${closingDetail(rfq.closesAt)}`,
      icon: CalendarDays,
    },
    {
      label: "Quotes received",
      value: `${rfq.quotes} quote${rfq.quotes === 1 ? "" : "s"}`,
      icon: FileText,
    },
  ];

  return (
    <div className="ub-rfq-detail mx-auto w-full min-w-0 max-w-5xl space-y-4 sm:space-y-5">
      <nav className="flex min-w-0 items-center gap-2 text-[12px] font-semibold text-ink-3">
        <Link href="/marketplace" className="shrink-0 hover:text-market hover:underline">
          Marketplace
        </Link>
        <span aria-hidden>›</span>
        <span className="truncate text-ink-2">RFQ</span>
      </nav>

      <div className="grid min-w-0 gap-4 lg:grid-cols-[minmax(0,1fr)_19rem] lg:items-start">
        <main className="min-w-0 space-y-4">
          <section className="ub-rfq-hero card min-w-0 p-5 sm:p-7">
            <div className="flex flex-wrap items-center gap-2">
              <span
                className={cn(
                  "inline-flex rounded-full px-2.5 py-1 text-[11px] font-extrabold capitalize",
                  quotable ? statusTone(rfq.status) : statusTone("closed"),
                )}
              >
                {expired && rfq.status === "open" ? "closed" : rfq.status.replace(/_/g, " ")}
              </span>
              <span className="text-[12px] font-semibold text-ink-3">
                {rfq.category || "General"}
                {rfq.city ? ` · ${rfq.city}` : ""}
              </span>
            </div>

            <h1 className="mt-3 break-words text-[1.6rem] leading-[1.12] font-bold tracking-tight text-ink sm:text-[2rem]">
              {rfq.title}
            </h1>
            <p className="mt-4 whitespace-pre-wrap break-words text-[14px] leading-7 text-ink-2 sm:text-[15px]">
              {rfq.description.trim() || "No additional description was provided."}
            </p>
          </section>

          <section className="ub-rfq-facts card min-w-0 p-4 sm:p-5" aria-labelledby="rfq-details-heading">
            <h2 id="rfq-details-heading" className="text-[15px] font-bold text-ink">
              Requirement details
            </h2>
            <dl className="mt-3 grid min-w-0 grid-cols-1 gap-2 sm:grid-cols-2">
              {facts.map(({ label, value, icon: Icon }) => (
                <div key={label} className="ub-rfq-fact flex min-w-0 items-start gap-3 p-3">
                  <span className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-market/10 text-market">
                    <Icon className="size-4" />
                  </span>
                  <div className="min-w-0">
                    <dt className="text-[10px] font-extrabold tracking-wide text-ink-3 uppercase">
                      {label}
                    </dt>
                    <dd className="mt-1 break-words text-[13px] font-bold text-ink">{value}</dd>
                  </div>
                </div>
              ))}
            </dl>
          </section>
        </main>

        <aside className="ub-rfq-sidebar min-w-0 space-y-3 lg:sticky lg:top-20">
          <section className="card min-w-0 p-4">
            <p className="text-[10px] font-extrabold tracking-wide text-ink-3 uppercase">Posted by</p>
            {rfq.buyer ? (
              <Link href={buyerHref} className="mt-3 flex min-w-0 items-center gap-3 rounded-xl transition hover:bg-card-2">
                <Avatar name={rfq.buyer.name} src={rfq.buyer.avatarUrl} size={46} />
                <span className="min-w-0 flex-1">
                  <span className="flex min-w-0 items-center gap-1">
                    <span className="truncate text-[14px] font-extrabold text-ink">{rfq.buyer.name}</span>
                    {rfq.buyer.verified ? <Verified className="size-4" /> : null}
                  </span>
                  <span className="mt-0.5 block truncate text-[12px] font-medium text-ink-3">
                    {rfq.buyer.company || (rfq.buyer.handle ? `@${rfq.buyer.handle}` : "Unikbiz member")}
                  </span>
                  {/* The same badge the supplier and directory cards carry.
                      A supplier deciding whether to spend an afternoon pricing
                      this needs the same signal about the buyer that a buyer
                      gets about them — trust is not a one-way requirement, and
                      a small tick beside a name is not the same claim as this. */}
                  <span className="mt-1.5 flex flex-wrap items-center gap-1.5">
                    {rfq.buyer.verified ? (
                      <span className="inline-flex items-center gap-1 rounded-lg bg-success/12 px-2 py-0.5 text-[11px] font-extrabold text-success">
                        <BadgeCheck className="size-3.5" strokeWidth={2.4} /> GST verified
                      </span>
                    ) : (
                      <span className="inline-flex items-center rounded-lg bg-card-2 px-2 py-0.5 text-[11px] font-bold text-ink-3">
                        Not yet verified
                      </span>
                    )}
                  </span>
                </span>
              </Link>
            ) : (
              <p className="mt-2 text-[13px] text-ink-3">Buyer profile unavailable</p>
            )}
            <div className="mt-3 border-t border-line pt-3 text-[12px] leading-relaxed text-ink-3">
              <p className="font-bold text-ink-2">
                {rfq.postedAt ? `Posted ${postedLabel(rfq.postedAt)}` : "Post time unavailable"}
              </p>
              {rfq.postedAt ? <p>{absoluteDate(rfq.postedAt, true)}</p> : null}
            </div>
          </section>

          <section className="card min-w-0 p-4">
            {isOwner ? (
              <div className="space-y-2">
                <p className="text-[13px] font-extrabold text-ink">Manage your requirement</p>
                {rfq.status === "open" ? (
                  <button
                    type="button"
                    onClick={() => setEditOpen(true)}
                    className={btn("outline", "md", "w-full")}
                  >
                    <Pencil className="size-4" /> Edit requirement
                  </button>
                ) : null}
                <button
                  type="button"
                  onClick={() => void withdraw()}
                  disabled={withdrawing}
                  className={btn("ghost", "md", "w-full text-danger hover:text-danger")}
                >
                  <Trash2 className="size-4" />
                  {withdrawing ? "Withdrawing…" : "Withdraw requirement"}
                </button>
              </div>
            ) : !quotable ? (
              /* Expiry is checked separately from status: nothing moves a row
                 out of 'open' when its closing date passes, so status alone
                 would keep offering a quote button the RPC will reject. */
              <div className="rounded-xl bg-card-2 p-3 text-[13px] leading-relaxed text-ink-2">
                {rfq.status === "open"
                  ? `This requirement closed on ${absoluteDate(rfq.closesAt)} and is no longer accepting quotes.`
                  : `This requirement is ${rfq.status.replace(/_/g, " ")} and is no longer accepting quotes.`}
              </div>
            ) : authUser ? (
              <div className="space-y-2">
                <button
                  type="button"
                  onClick={() => setQuoteOpen(true)}
                  className={btn("market", "md", "w-full")}
                >
                  <Send className="size-4" /> Send quote
                </button>
                {/* A quotation is a commitment — price, lead time, terms — and
                    a supplier who is one question away from being able to give
                    one had no way to ask it without abandoning the page. And
                    buyers here compare a few opportunities before answering
                    any, so shortlisting is a real step in the work rather than
                    a convenience. */}
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      startChatWith(rfq.buyer?.name || "Buyer", {
                        userId: rfq.buyer?.id,
                        company: rfq.buyer?.company,
                      });
                      router.push("/messages");
                    }}
                    className={btn("outline", "md", "flex-1")}
                  >
                    <MessageCircle className="size-4" /> Message
                  </button>
                  <button
                    type="button"
                    onClick={() => toggleEntityBookmark(`rfq:${rfq.id}`)}
                    aria-pressed={saved}
                    aria-label={saved ? "Remove from saved" : "Save this requirement"}
                    className={btn("outline", "md", "shrink-0 px-3")}
                  >
                    <Bookmark
                      className={cn("size-4", saved && "fill-current text-market")}
                    />
                  </button>
                </div>
              </div>
            ) : (
              <div className="space-y-2">
                <Link href={loginHref} className={btn("market", "md", "w-full")}>
                  <Send className="size-4" /> Sign in to send quote
                </Link>
                <p className="text-center text-[11px] leading-relaxed text-ink-3">
                  Requirement details are public. Sign in is only needed to contact the buyer and submit a quotation.
                </p>
              </div>
            )}
          </section>
        </aside>
      </div>

      <QuoteModal
        open={quoteOpen}
        onClose={() => setQuoteOpen(false)}
        rfqId={rfq.id}
        rfqTitle={rfq.title}
        buyerName={rfq.buyer?.name}
        defaultItem={rfq.quantity}
        onSent={() => setRfq((current) => ({ ...current, quotes: current.quotes + 1 }))}
      />

      <RfqEditModal
        rfq={editOpen ? dbRfq : null}
        onClose={() => setEditOpen(false)}
        onSaved={(patch) =>
          setRfq((current) => ({
            ...current,
            title: patch.title ?? current.title,
            description: patch.description ?? current.description,
            category: patch.category ?? current.category,
            city: patch.city ?? current.city,
            budget: patch.budget ?? current.budget,
            quantity: patch.quantity ?? current.quantity,
          }))
        }
      />
    </div>
  );
}
