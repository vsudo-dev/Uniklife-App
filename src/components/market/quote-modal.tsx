"use client";

/**
 * Send a quotation against a requirement (RFQ).
 *
 * Submitting calls the server `send_quote` RPC, which records the quote AND
 * posts it into the buyer's Messages as a quote card — so the buyer can accept
 * it right from the chat. Ownership/state rules (can't quote your own or a
 * closed requirement) are enforced server-side.
 */

import { useState } from "react";
import { FileText, Loader2 } from "lucide-react";
import { Modal } from "@/components/ui/modal";
import { btn } from "@/components/ui/button";
import { sendQuote } from "@/lib/rfq";
import { toast, useStore } from "@/lib/store";

export function QuoteModal({
  open,
  onClose,
  rfqId,
  rfqTitle,
  buyerName,
  defaultItem = "",
  onSent,
}: {
  open: boolean;
  onClose: () => void;
  rfqId: string;
  rfqTitle?: string;
  buyerName?: string;
  defaultItem?: string;
  onSent?: (ref?: string) => void;
}) {
  const myBusiness = useStore((s) => s.userBusiness);
  const [item, setItem] = useState(defaultItem);
  const [total, setTotal] = useState("");
  const [leadTime, setLeadTime] = useState("");
  const [terms, setTerms] = useState("");
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);

  function reset() {
    setTotal("");
    setLeadTime("");
    setTerms("");
    setMessage("");
    setBusy(false);
  }

  async function submit() {
    const amount = Number(total.replace(/[^0-9.]/g, ""));
    if (!item.trim()) {
      toast("Describe what you're quoting for", "danger");
      return;
    }
    if (!amount || amount <= 0) {
      toast("Enter your quoted amount", "danger");
      return;
    }
    setBusy(true);
    const res = await sendQuote({
      rfqId,
      item: item.trim(),
      total: amount,
      leadTime: leadTime.trim(),
      terms: terms.trim(),
      message: message.trim(),
      businessId: myBusiness?.id || null,
    });
    setBusy(false);
    if (res.error) {
      toast(res.error, "danger");
      return;
    }
    toast(`Quotation ${res.ref} sent — it's in your Messages`, "success");
    onSent?.(res.ref);
    reset();
    onClose();
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Send a quotation"
      sub={rfqTitle ? `For “${rfqTitle}”${buyerName ? ` · ${buyerName}` : ""}` : buyerName}
    >
      <div className="space-y-3">
        <label className="block">
          <span className="text-[12px] font-semibold text-ink-2">What are you quoting? *</span>
          <input
            className="input mt-1"
            value={item}
            onChange={(e) => setItem(e.target.value)}
            placeholder="e.g. 5,000 cotton tote bags, 12oz, custom print"
          />
        </label>

        <div className="grid grid-cols-2 gap-2">
          <label className="block">
            <span className="text-[12px] font-semibold text-ink-2">Your price (₹) *</span>
            <input
              className="input mt-1"
              inputMode="numeric"
              value={total}
              onChange={(e) => setTotal(e.target.value)}
              placeholder="185000"
            />
          </label>
          <label className="block">
            <span className="text-[12px] font-semibold text-ink-2">Lead time</span>
            <input
              className="input mt-1"
              value={leadTime}
              onChange={(e) => setLeadTime(e.target.value)}
              placeholder="12 days"
            />
          </label>
        </div>

        <label className="block">
          <span className="text-[12px] font-semibold text-ink-2">Payment / terms</span>
          <input
            className="input mt-1"
            value={terms}
            onChange={(e) => setTerms(e.target.value)}
            placeholder="50% advance, balance on delivery"
          />
        </label>

        <label className="block">
          <span className="text-[12px] font-semibold text-ink-2">Note to buyer</span>
          <textarea
            className="input mt-1 min-h-[72px]"
            value={message}
            onChange={(e) => setMessage(e.target.value)}
            placeholder="Anything the buyer should know — samples, capacity, certifications…"
          />
        </label>

        <p className="flex items-start gap-2 rounded-lg bg-card-2 px-3 py-2 text-[11px] text-ink-3">
          <FileText className="mt-0.5 size-3.5 shrink-0 text-market" />
          Your quotation goes straight to the buyer&apos;s Messages. If they accept it, the
          requirement is awarded to you and other quotes are declined.
        </p>

        <button
          type="button"
          disabled={busy}
          onClick={() => void submit()}
          className={btn("market", "md", "w-full")}
        >
          {busy ? <Loader2 className="size-4 animate-spin" /> : <FileText className="size-4" />}
          {busy ? "Sending…" : "Send quotation"}
        </button>
      </div>
    </Modal>
  );
}
