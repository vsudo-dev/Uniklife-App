"use client";

/**
 * Edit a requirement you posted.
 *
 * The same fields the composer collects, and nothing more — the server's
 * whitelist (migration 0123) is the authority, and this form is deliberately
 * the same shape so there is no field here that would be silently discarded.
 *
 * Only reachable while the requirement is open. Once a supplier has won it the
 * specification is what they agreed to, and the server refuses the edit; the
 * studio hides the button rather than offering one that always fails.
 */

import { useEffect, useState } from "react";
import { Loader2 } from "lucide-react";
import { Modal } from "@/components/ui/modal";
import { btn } from "@/components/ui/button";
import { toast } from "@/lib/store";
import { updateMyRfq, type Rfq } from "@/lib/rfq";

export function RfqEditModal({
  rfq,
  onClose,
  onSaved,
}: {
  rfq: Rfq | null;
  onClose: () => void;
  onSaved: (patch: Partial<Rfq>) => void;
}) {
  const [title, setTitle] = useState("");
  const [category, setCategory] = useState("");
  const [city, setCity] = useState("");
  const [budget, setBudget] = useState("");
  const [quantity, setQuantity] = useState("");
  const [saving, setSaving] = useState(false);

  /* Re-seed whenever a different requirement is opened, so the form never
     shows the previous one's values for a frame. */
  useEffect(() => {
    if (!rfq) return;
    setTitle(rfq.title ?? "");
    setCategory(rfq.category ?? "");
    setCity(rfq.city ?? "");
    setBudget(rfq.budget ?? "");
    setQuantity(rfq.quantity ?? "");
  }, [rfq]);

  if (!rfq) return null;

  async function save() {
    if (!rfq) return;
    const clean = title.trim();
    if (!clean) {
      toast("Give the requirement a title", "danger");
      return;
    }
    setSaving(true);
    const res = await updateMyRfq(rfq.id, {
      title: clean,
      category: category.trim(),
      city: city.trim(),
      budget: budget.trim(),
      quantity: quantity.trim(),
    });
    setSaving(false);
    if (res.error) {
      toast(res.error, "danger");
      return;
    }
    onSaved({
      title: res.title || clean,
      category: category.trim() || rfq.category,
      city: city.trim() || rfq.city,
      budget: budget.trim() || rfq.budget,
      quantity: quantity.trim() || rfq.quantity,
    });
    toast("Requirement updated", "success");
    onClose();
  }

  return (
    <Modal open onClose={onClose} title="Edit requirement" size="md">
      <div className="space-y-3 p-4">
        <Field label="What you need">
          <input
            className="input"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="e.g. 500 galvanised mounting brackets"
            autoFocus
          />
        </Field>

        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Category">
            <input
              className="input"
              value={category}
              onChange={(e) => setCategory(e.target.value)}
              placeholder="Manufacturing"
            />
          </Field>
          <Field label="City">
            <input
              className="input"
              value={city}
              onChange={(e) => setCity(e.target.value)}
              placeholder="Hyderabad"
            />
          </Field>
          <Field label="Quantity">
            <input
              className="input"
              value={quantity}
              onChange={(e) => setQuantity(e.target.value)}
              placeholder="500 pcs"
            />
          </Field>
          <Field label="Budget">
            <input
              className="input"
              value={budget}
              onChange={(e) => setBudget(e.target.value)}
              placeholder="₹2,00,000"
            />
          </Field>
        </div>

        {/* Said once, plainly: the requirement is public and the edit is too. */}
        <p className="text-[11.5px] leading-relaxed text-ink-3">
          Suppliers see these changes straight away, and the post in the feed is
          updated to match.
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
          Save changes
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
