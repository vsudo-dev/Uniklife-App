"use client";

import { useState } from "react";
import type { LucideIcon } from "lucide-react";
import {
  CalendarClock,
  Contact,
  FileText,
  MapPin,
  Mic,
  Package,
  Paperclip,
  Receipt,
  Send,
  Smile,
} from "lucide-react";
import { Modal } from "@/components/ui/modal";
import {
  selectConversation,
  sendBusinessCard,
  sendInvoice,
  sendLocation,
  sendMeeting,
  sendMessage,
  sendProductCard,
  sendQuotation,
  useStore,
} from "@/lib/store";
import { cn } from "@/lib/utils";

type Props = {
  convId: string;
  compact?: boolean;
  className?: string;
  autoFocus?: boolean;
};

export function ChatComposer({ convId, compact, className, autoFocus }: Props) {
  const [draft, setDraft] = useState("");
  const [attach, setAttach] = useState(false);

  function send() {
    if (!draft.trim() || !convId) return;
    const text = draft;
    setDraft("");
    sendMessage(text, convId);
  }

  const canSend = !!draft.trim();

  return (
    <>
      <div
        className={cn(
          "flex shrink-0 items-end gap-1.5 border-t border-line/80 bg-card/90 p-2.5 backdrop-blur-xl sm:gap-2 sm:p-3",
          className,
        )}
      >
        <button
          type="button"
          onClick={() => setAttach(true)}
          className={cn(
            "flex size-10 shrink-0 items-center justify-center rounded-[12px]",
            "text-ink-2 transition hover:bg-card-2 hover:text-ink",
          )}
          aria-label="Attach business content"
        >
          <Paperclip className="size-[18px]" strokeWidth={1.9} />
        </button>

        <div className="relative min-w-0 flex-1">
          <textarea
            rows={1}
            className={cn(
              "input max-h-28 min-h-10 w-full resize-none rounded-[14px] border-line bg-card-2/50 py-2.5 pr-10 text-[14px] leading-snug shadow-soft",
              "placeholder:text-ink-3 focus:bg-card",
              compact && "min-h-9 rounded-[12px] py-2 text-[13px]",
            )}
            placeholder="Write a message…"
            value={draft}
            autoFocus={autoFocus}
            onChange={(e) => setDraft(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.shiftKey) {
                e.preventDefault();
                send();
              }
            }}
          />
          <button
            type="button"
            className="absolute top-1/2 right-2.5 -translate-y-1/2 rounded-lg p-1 text-ink-3 transition hover:bg-card-2 hover:text-ink"
            aria-label="Emoji"
          >
            <Smile className="size-4" strokeWidth={1.9} />
          </button>
        </div>

        {!compact && (
          <button
            type="button"
            className="hidden size-10 shrink-0 items-center justify-center rounded-[12px] text-ink-2 transition hover:bg-card-2 hover:text-ink sm:flex"
            aria-label="Voice note"
          >
            <Mic className="size-[18px]" strokeWidth={1.9} />
          </button>
        )}

        <button
          type="button"
          onClick={send}
          disabled={!canSend}
          className={cn(
            "flex size-10 shrink-0 items-center justify-center rounded-[12px] text-white transition-all duration-150",
            "disabled:opacity-40",
            canSend
              ? "bg-gradient-to-br from-msg to-brand shadow-glow hover:brightness-110 active:scale-[0.96]"
              : "bg-msg/70",
          )}
          aria-label="Send"
        >
          <Send className="size-4" strokeWidth={2.2} />
        </button>
      </div>

      <AttachMenu
        open={attach}
        convId={convId}
        onClose={() => setAttach(false)}
      />
    </>
  );
}

function AttachMenu({
  open,
  convId,
  onClose,
}: {
  open: boolean;
  convId: string;
  onClose: () => void;
}) {
  const profile = useStore((s) => s.userProfile);
  const business = useStore((s) => s.userBusiness);
  const products = useStore((s) => s.products);

  const company = business.name?.trim() || profile.company?.trim() || "My business";
  const city = business.city?.trim() || profile.city?.trim() || "";
  const firstProduct = products.find(
    (p) => p.seller === business.name || p.seller === profile.company,
  );

  const items: { label: string; hint: string; icon: LucideIcon; cls: string; run: () => void }[] = [
    {
      label: "Product",
      hint: firstProduct ? "Share from your catalogue" : "Add products in marketplace first",
      icon: Package,
      cls: "bg-market/10 text-market",
      run: () => {
        if (!firstProduct) {
          return;
        }
        sendProductCard(
          {
            title: firstProduct.title,
            price: firstProduct.price,
            seller: firstProduct.seller,
          },
          convId,
        );
      },
    },
    {
      label: "Quotation",
      hint: "Attach a formal quote",
      icon: FileText,
      cls: "bg-market/10 text-market",
      run: () =>
        sendQuotation(
          {
            ref: `QT-${Date.now().toString().slice(-4)}`,
            item: firstProduct?.title || "Catalogue item",
            terms: "As discussed",
            total: firstProduct?.price || "TBD",
            lead: "—",
          },
          convId,
        ),
    },
    {
      label: "Invoice",
      hint: "Request payment",
      icon: Receipt,
      cls: "bg-analytics/10 text-analytics",
      run: () =>
        sendInvoice(
          {
            ref: `INV-${Date.now().toString().slice(-4)}`,
            item: firstProduct?.title || "Services",
            total: firstProduct?.price || "TBD",
            due: "Net 15 days",
          },
          convId,
        ),
    },
    {
      label: "Meeting",
      hint: "Propose a call",
      icon: CalendarClock,
      cls: "bg-events/10 text-events",
      run: () =>
        sendMeeting(
          {
            title: "Intro & pricing call",
            when: "Tomorrow · 4:00 PM",
            mode: "Video call",
          },
          convId,
        ),
    },
    {
      label: "Business card",
      hint: "Share your details",
      icon: Contact,
      cls: "bg-brand/10 text-brand",
      run: () => sendBusinessCard(convId),
    },
    {
      label: "Location",
      hint: city ? `${company} · ${city}` : "Share your business location",
      icon: MapPin,
      cls: "bg-community/10 text-community",
      run: () =>
        sendLocation(
          {
            place: business.address?.trim() || company,
            city: city || "India",
          },
          convId,
        ),
    },
  ];

  return (
    <Modal open={open} onClose={onClose} title="Share into this chat" sub="Turn the conversation into business">
      <div className="grid grid-cols-2 gap-2">
        {items.map((a) => {
          const Icon = a.icon;
          return (
            <button
              key={a.label}
              type="button"
              onClick={() => {
                selectConversation(convId);
                a.run();
                onClose();
              }}
              className={cn(
                "flex items-center gap-3 rounded-[14px] border border-line bg-card p-3 text-left",
                "shadow-soft transition hover:border-line-strong hover:bg-card-2/60",
              )}
            >
              <span className={cn("flex size-10 shrink-0 items-center justify-center rounded-[12px]", a.cls)}>
                <Icon className="size-[18px]" strokeWidth={1.9} />
              </span>
              <span className="min-w-0">
                <span className="block text-[13px] leading-tight font-semibold tracking-tight">{a.label}</span>
                <span className="mt-0.5 block truncate text-[11px] text-ink-3">{a.hint}</span>
              </span>
            </button>
          );
        })}
      </div>
    </Modal>
  );
}
