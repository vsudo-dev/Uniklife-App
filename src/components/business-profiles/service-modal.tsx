"use client";

/**
 * Create / edit a SERVICE.
 *
 * Deliberately not the product form: a service is priced by engagement model
 * (fixed, hourly, daily, retainer, or custom quote), has a turnaround rather
 * than an MOQ, a delivery mode and service area rather than shipping, and lists
 * what the buyer actually receives.
 */

import { useEffect, useState } from "react";
import { Briefcase, Loader2, Plus, X } from "lucide-react";
import { Modal } from "@/components/ui/modal";
import { btn } from "@/components/ui/button";
import {
  DELIVERY_LABEL,
  PRICING_LABEL,
  saveService,
  type DeliveryMode,
  type Listing,
  type PricingModel,
} from "@/lib/catalogue";
import { toast } from "@/lib/store";
import { cn } from "@/lib/utils";

const PRICING: PricingModel[] = ["fixed", "hourly", "daily", "monthly", "custom"];
const MODES: DeliveryMode[] = ["onsite", "remote", "hybrid"];

export function ServiceModal({
  open,
  onClose,
  businessId,
  service,
  onSaved,
}: {
  open: boolean;
  onClose: () => void;
  businessId: string;
  /** Existing service to edit; omit to create. */
  service?: Listing | null;
  onSaved?: () => void;
}) {
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [pricingModel, setPricingModel] = useState<PricingModel>("fixed");
  const [price, setPrice] = useState("");
  const [duration, setDuration] = useState("");
  const [deliveryMode, setDeliveryMode] = useState<DeliveryMode>("onsite");
  const [serviceArea, setServiceArea] = useState("");
  const [deliverables, setDeliverables] = useState<string[]>([]);
  const [draft, setDraft] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!open) return;
    setTitle(service?.title ?? "");
    setDescription(service?.description ?? "");
    setPricingModel(service?.pricingModel ?? "fixed");
    setPrice(service?.price != null ? String(service.price) : "");
    setDuration(service?.duration ?? "");
    setDeliveryMode(service?.deliveryMode ?? "onsite");
    setServiceArea(service?.serviceArea ?? "");
    setDeliverables(service?.deliverables ?? []);
    setDraft("");
  }, [open, service]);

  function addDeliverable() {
    const v = draft.trim();
    if (!v) return;
    setDeliverables((d) => [...d, v]);
    setDraft("");
  }

  async function submit() {
    if (!title.trim()) {
      toast("Give the service a name", "danger");
      return;
    }
    const amount = pricingModel === "custom" ? null : Number(price.replace(/[^0-9.]/g, ""));
    if (pricingModel !== "custom" && (!amount || amount <= 0)) {
      toast("Enter a price, or choose Custom quote", "danger");
      return;
    }
    setBusy(true);
    const { error } = await saveService({
      id: service?.id,
      businessId,
      title,
      description,
      price: amount,
      pricingModel,
      duration,
      deliveryMode,
      serviceArea,
      deliverables,
    });
    setBusy(false);
    if (error) {
      toast(error, "danger");
      return;
    }
    toast(service ? "Service updated" : "Service published", "success");
    onSaved?.();
    onClose();
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={service ? "Edit service" : "Add a service"}
      sub="Buyers can enquire and request a quote for this service"
      size="lg"
    >
      <div className="space-y-3">
        <label className="block">
          <span className="text-[12px] font-semibold text-ink-2">Service name *</span>
          <input
            className="input mt-1"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="e.g. Custom packaging design"
          />
        </label>

        <label className="block">
          <span className="text-[12px] font-semibold text-ink-2">What&apos;s included</span>
          <textarea
            className="input mt-1 min-h-[72px]"
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="Scope, process, what the buyer gets…"
          />
        </label>

        {/* Pricing model — the core difference from a product */}
        <div>
          <span className="text-[12px] font-semibold text-ink-2">How do you price it?</span>
          <div className="mt-1.5 flex flex-wrap gap-1.5">
            {PRICING.map((m) => (
              <button
                key={m}
                type="button"
                onClick={() => setPricingModel(m)}
                className={cn(
                  "rounded-full border px-3 py-1.5 text-[12px] font-semibold transition",
                  pricingModel === m
                    ? "border-market bg-market/10 text-market"
                    : "border-line hover:bg-card-2",
                )}
              >
                {PRICING_LABEL[m]}
              </button>
            ))}
          </div>
        </div>

        {pricingModel !== "custom" && (
          <div className="grid grid-cols-2 gap-2">
            <label className="block">
              <span className="text-[12px] font-semibold text-ink-2">
                Price (₹) {pricingModel !== "fixed" ? PRICING_LABEL[pricingModel].toLowerCase() : ""}
              </span>
              <input
                className="input mt-1"
                inputMode="numeric"
                value={price}
                onChange={(e) => setPrice(e.target.value)}
                placeholder="25000"
              />
            </label>
            <label className="block">
              <span className="text-[12px] font-semibold text-ink-2">Turnaround</span>
              <input
                className="input mt-1"
                value={duration}
                onChange={(e) => setDuration(e.target.value)}
                placeholder="2–3 weeks"
              />
            </label>
          </div>
        )}

        <div className="grid grid-cols-2 gap-2">
          <div>
            <span className="text-[12px] font-semibold text-ink-2">Delivered</span>
            <div className="mt-1.5 flex gap-1.5">
              {MODES.map((m) => (
                <button
                  key={m}
                  type="button"
                  onClick={() => setDeliveryMode(m)}
                  className={cn(
                    "flex-1 rounded-lg border px-2 py-1.5 text-[12px] font-semibold transition",
                    deliveryMode === m
                      ? "border-market bg-market/10 text-market"
                      : "border-line hover:bg-card-2",
                  )}
                >
                  {DELIVERY_LABEL[m]}
                </button>
              ))}
            </div>
          </div>
          <label className="block">
            <span className="text-[12px] font-semibold text-ink-2">Service area</span>
            <input
              className="input mt-1"
              value={serviceArea}
              onChange={(e) => setServiceArea(e.target.value)}
              placeholder="Hyderabad · Pan-India"
            />
          </label>
        </div>

        {/* Deliverables */}
        <div>
          <span className="text-[12px] font-semibold text-ink-2">Deliverables</span>
          <div className="mt-1.5 flex gap-2">
            <input
              className="input flex-1"
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  e.preventDefault();
                  addDeliverable();
                }
              }}
              placeholder="e.g. 3 design concepts"
            />
            <button type="button" onClick={addDeliverable} className={btn("soft", "md")}>
              <Plus className="size-3.5" /> Add
            </button>
          </div>
          {deliverables.length > 0 && (
            <div className="mt-2 flex flex-wrap gap-1.5">
              {deliverables.map((d, i) => (
                <span
                  key={`${d}-${i}`}
                  className="inline-flex items-center gap-1 rounded-full bg-card-2 px-2.5 py-1 text-[12px] font-medium"
                >
                  {d}
                  <button
                    type="button"
                    aria-label={`Remove ${d}`}
                    onClick={() => setDeliverables((list) => list.filter((_, x) => x !== i))}
                    className="text-ink-3 hover:text-danger"
                  >
                    <X className="size-3" />
                  </button>
                </span>
              ))}
            </div>
          )}
        </div>

        <button
          type="button"
          disabled={busy}
          onClick={() => void submit()}
          className={btn("market", "md", "w-full")}
        >
          {busy ? <Loader2 className="size-4 animate-spin" /> : <Briefcase className="size-4" />}
          {service ? "Save changes" : "Publish service"}
        </button>
      </div>
    </Modal>
  );
}
