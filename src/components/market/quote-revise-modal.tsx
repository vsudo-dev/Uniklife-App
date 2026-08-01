"use client";

/**
 * Revise a quotation you sent.
 *
 * Only reachable while the buyer has not decided. Once accepted, the quotation
 * is not an offer any more — it is what both sides agreed to — and the server
 * refuses the change (migration 0125), so the studio hides the button rather
 * than offering one that always fails.
 *
 * The fields are exactly the ones `revise_my_quote` whitelists. Anything else
 * on the row — who it is from, which requirement it answers, its status — is
 * not the supplier's to move.
 */

import { useEffect, useState } from "react";
import { Loader2 } from "lucide-react";
import { Modal } from "@/components/ui/modal";
import { btn } from "@/components/ui/button";
import { toast } from "@/lib/store";
import { reviseMyQuote, type QuoteWithRfq } from "@/lib/rfq";

export function QuoteReviseModal({
  quote,
  onClose,
  onSaved,
}: {
  quote: QuoteWithRfq | null;
  onClose: () => void;
  onSaved: (patch: { item: string; total: number; leadTime: string; terms: string }) => void;
}) {
  const [item, setItem] = useState("");
  const [total, setTotal] = useState("");
  const [leadTime, setLeadTime] = useState("");
  const [terms, setTerms] = useState("");
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!quote) return;
    setItem(quote.item ?? "");
    setTotal(quote.total ? String(quote.total) : "");
    setLeadTime(quote.leadTime ?? "");
    setTerms(quote.terms ?? "");
  }, [quote]);

  if (!quote) return null;

  async function save() {
    if (!quote) return;
    const cleanItem = item.trim();
    if (!cleanItem) {
      toast("Say what you are quoting for", "danger");
      return;
    }
    /* Parsed here so a typo becomes a message rather than a silent zero —
       "12,000" and "₹12000" are both things people type into a price box. */
    const parsed = Number(total.replace(/[^0-9.]/g, ""));
    if (!Number.isFinite(parsed) || parsed <= 0) {
      toast("Enter the quoted amount", "danger");
      return;
    }

    setSaving(true);
    const { error } = await reviseMyQuote(quote.id, {
      item: cleanItem,
      total: parsed,
      leadTime: leadTime.trim(),
      terms: terms.trim(),
    });
    setSaving(false);
    if (error) {
      toast(error, "danger");
      return;
    }
    onSaved({
      item: cleanItem,
      total: parsed,
      leadTime: leadTime.trim() || quote.leadTime,
      terms: terms.trim() || quote.terms,
    });
    toast("Quotation revised — the buyer sees the new terms", "success");
    onClose();
  }

  return (
    <Modal open onClose={onClose} title="Revise quotation" sub={quote.ref} size="md">
      <div className="space-y-3 p-4">
        {quote.rfq?.title ? (
          <p className="rounded-lg bg-card-2 px-3 py-2 text-[12px] text-ink-2">
            For: <span className="font-semibold text-ink">{quote.rfq.title}</span>
          </p>
        ) : null}

        <Field label="What you are quoting for">
          <input
            className="input"
            value={item}
            onChange={(e) => setItem(e.target.value)}
            placeholder="e.g. 500 galvanised brackets, delivered"
            autoFocus
          />
        </Field>

        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Total (₹)">
            <input
              className="input"
              value={total}
              onChange={(e) => setTotal(e.target.value)}
              inputMode="decimal"
              placeholder="120000"
            />
          </Field>
          <Field label="Lead time">
            <input
              className="input"
              value={leadTime}
              onChange={(e) => setLeadTime(e.target.value)}
              placeholder="10-14 days"
            />
          </Field>
        </div>

        <Field label="Terms">
          <textarea
            className="input min-h-20 resize-y"
            value={terms}
            onChange={(e) => setTerms(e.target.value)}
            placeholder="50% advance, balance on delivery"
          />
        </Field>

        <p className="text-[11.5px] leading-relaxed text-ink-3">
          The buyer sees the revised quotation straight away, in the same place
          the original one landed.
        </p>
      </div>

      <div className="flex justify-end gap-2 border-t border-line p-3">
        <button type="button" onClick={onClose} className={btn("ghost", "sm")}>
          Cancel
        </button>
        <button
          type="button"
          onClick={() => void save()}
          disabled={saving}
          className={btn("market", "sm")}
        >
          {saving ? <Loader2 className="size-3.5 animate-spin" /> : null}
          Save revision
        </button>
      </div>
    </Modal>
  );
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <label className="block">
      <span className="mb-1 block text-[11.5px] font-semibold text-ink-2">{label}</span>
      {children}
    </label>
  );
}
