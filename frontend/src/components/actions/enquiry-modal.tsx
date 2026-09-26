"use client";

import { useState } from "react";
import { Modal, Field } from "@/components/ui/modal";
import { btn } from "@/components/ui/button";

/* Shared enquiry / quote form used by product cards, business cards and RFQs. */
export function EnquiryModal({
  open,
  onClose,
  title,
  target,
  cta = "Send enquiry",
  quantityDefault = "",
  onSubmit,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  target: string;
  cta?: string;
  quantityDefault?: string;
  onSubmit: (data: { quantity: string; message: string }) => void;
}) {
  const [quantity, setQuantity] = useState(quantityDefault);
  const [message, setMessage] = useState("");
  /* An enquiry with nothing in it is not an enquiry — the seller receives a
     blank card with a name on it and nothing to answer. One filled field is
     the floor. */
  const canSend = quantity.trim().length > 0 || message.trim().length > 0;

  function submit() {
    if (!canSend) return;
    onSubmit({ quantity, message });
    setQuantity(quantityDefault);
    setMessage("");
    onClose();
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={title}
      sub={target}
      footer={
        <div className="flex gap-2">
          <button type="button" onClick={onClose} className={btn("outline", "md", "flex-1")}>
            Cancel
          </button>
          <button
            type="button"
            onClick={submit}
            disabled={!canSend}
            className={btn("primary", "md", "flex-1 disabled:cursor-not-allowed disabled:opacity-50")}
          >
            {cta}
          </button>
        </div>
      }
    >
      <div className="space-y-3.5">
        <Field label="Quantity / requirement">
          <input
            className="input"
            value={quantity}
            onChange={(e) => setQuantity(e.target.value)}
            placeholder="e.g. 5,000 pcs / month"
          />
        </Field>
        <Field label="Message">
          <textarea
            className="input min-h-24 resize-none"
            value={message}
            onChange={(e) => setMessage(e.target.value)}
            placeholder="Share specs, timelines and delivery location…"
          />
        </Field>
        <p className="text-[11px] text-ink-3">
          Your GST-verified profile and trust score are shared automatically.
        </p>
      </div>
    </Modal>
  );
}
