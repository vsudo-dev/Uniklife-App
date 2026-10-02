"use client";

import { useEffect } from "react";
import { createPortal } from "react-dom";
import Link from "next/link";
import {
  ArrowLeft,
  ArrowRight,
  BadgeCheck,
  Building2,
  Copy,
  ExternalLink,
  Eye,
  Mail,
  MapPin,
  MessageSquare,
  Phone,
  X,
} from "@/components/ui/icons";
import { Avatar } from "@/components/ui/avatar";
import { btn } from "@/components/ui/button";
import { lockBodyScroll } from "@/lib/dom";
import { toast } from "@/lib/store";
import { cn } from "@/lib/utils";
import { Pill, type Tone } from "./widgets";
import { BUSINESS_STATUS_LABEL } from "./business-control";
import type { AdminBusiness } from "./businesses-admin";

const TONE: Record<string, Tone> = {
  draft: "warning",
  active: "success",
  suspended: "warning",
  deactivated: "muted",
  deleted: "muted",
};

function copy(val: string, label: string) {
  if (!val) return;
  void navigator.clipboard.writeText(val);
  toast(`Copied ${label}`, "info");
}

/* Side panel with the essentials of a business, so staff can check a listing
   without leaving the list. Rendered at the top of the document (like dialogs)
   so the admin's sticky bars cannot cover it; clicking outside, Escape, Back or
   the X all close it. */
export function BusinessQuickView({
  business,
  onClose,
  onOpenFull,
}: {
  business: AdminBusiness;
  onClose: () => void;
  onOpenFull: () => void;
}) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    document.addEventListener("keydown", onKey);
    const unlock = lockBodyScroll();
    return () => {
      document.removeEventListener("keydown", onKey);
      unlock();
    };
  }, [onClose]);

  if (typeof document === "undefined") return null;

  const digits = (business.phone || "").replace(/[^\d+]/g, "");
  const wa = digits.replace(/^\+/, "");
  const waNumber = wa.length === 10 ? `91${wa}` : wa;
  const shortcuts = [
    { label: "Email", icon: Mail, href: business.email ? `mailto:${business.email}` : undefined },
    { label: "Call", icon: Phone, href: digits ? `tel:${digits}` : undefined },
    { label: "WhatsApp", icon: MessageSquare, href: waNumber ? `https://wa.me/${waNumber}` : undefined },
  ];

  return createPortal(
    <>
      <button
        type="button"
        aria-label="Close quick view"
        onClick={onClose}
        className="fixed inset-0 z-[90] cursor-default bg-overlay/60 backdrop-blur-[2px]"
      />
      <div
        role="dialog"
        aria-label="Business quick view"
        className="fixed inset-y-0 right-0 z-[91] flex w-full max-w-md flex-col border-l border-line bg-card shadow-2xl"
      >
        <div className="flex items-center justify-between gap-2 border-b border-line px-4 py-3.5">
          <div className="flex min-w-0 items-center gap-2">
            <button type="button" onClick={onClose} className={cn(btn("soft", "sm"), "h-8 shrink-0 px-2.5")}>
              <ArrowLeft className="size-3.5" /> Back
            </button>
            <h3 className="flex items-center gap-1.5 truncate text-sm font-extrabold text-ink">
              <Eye className="size-4 shrink-0 text-brand" /> Quick view
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="flex size-7 shrink-0 items-center justify-center rounded-lg text-ink-3 hover:bg-card-2 hover:text-ink"
          >
            <X className="size-4" />
          </button>
        </div>

        <div className="flex-1 space-y-5 overflow-y-auto p-5">
          <div className="flex items-start gap-3.5 rounded-2xl border border-line bg-card-2/40 p-4">
            <Avatar name={business.name} src={business.logoUrl} size={48} shape="squircle" />
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-2">
                <h4 className="flex items-center gap-1 truncate text-base font-extrabold text-ink">
                  {business.name}
                  {business.verified && <BadgeCheck className="size-4 shrink-0 text-success" />}
                </h4>
                <Pill tone={TONE[business.status] ?? "muted"}>{BUSINESS_STATUS_LABEL[business.status]}</Pill>
                {!business.published && business.status === "active" && <Pill tone="warning">unpublished</Pill>}
              </div>
              <p className="font-mono text-xs text-ink-3">/{business.slug}</p>
            </div>
          </div>

          <div className="grid grid-cols-4 gap-2">
            {shortcuts.map((a) => {
              const Icon = a.icon;
              return a.href ? (
                <a
                  key={a.label}
                  href={a.href}
                  target={a.href.startsWith("http") ? "_blank" : undefined}
                  rel="noreferrer"
                  className="flex flex-col items-center gap-1 rounded-xl border border-line bg-card py-2.5 text-[11px] font-semibold text-ink-2 transition hover:border-brand/40 hover:text-brand"
                >
                  <Icon className="size-4" />
                  {a.label}
                </a>
              ) : (
                <span
                  key={a.label}
                  className="flex flex-col items-center gap-1 rounded-xl border border-line bg-card-2/40 py-2.5 text-[11px] font-semibold text-ink-3 opacity-50"
                >
                  <Icon className="size-4" />
                  {a.label}
                </span>
              );
            })}
            <button
              type="button"
              onClick={() => copy(business.id, "business ID")}
              className="flex flex-col items-center gap-1 rounded-xl border border-line bg-card py-2.5 text-[11px] font-semibold text-ink-2 transition hover:border-brand/40 hover:text-brand"
            >
              <Copy className="size-4" />
              Copy ID
            </button>
          </div>

          <div className="space-y-2">
            <span className="text-xs font-bold text-ink">Details</span>
            <div className="space-y-2 rounded-xl border border-line bg-card-2/30 p-3 text-xs">
              {[
                { icon: Mail, k: "Email", v: business.email },
                { icon: Phone, k: "Phone", v: business.phone },
                { icon: MapPin, k: "Location", v: [business.city, business.district].filter(Boolean).join(", ") },
                { icon: Building2, k: "Category", v: [business.category, business.businessType].filter(Boolean).join(" · ") },
              ].map((r) => {
                const Icon = r.icon;
                return (
                  <div key={r.k} className="flex items-center justify-between gap-2">
                    <span className="flex items-center gap-1.5 text-ink-3">
                      <Icon className="size-3.5" /> {r.k}
                    </span>
                    <span className="max-w-[220px] truncate text-right font-semibold text-ink">{r.v || "—"}</span>
                  </div>
                );
              })}
              <div className="flex items-center justify-between gap-2">
                <span className="text-ink-3">GSTIN</span>
                <span className="font-mono font-semibold text-ink">{business.gstin || "—"}</span>
              </div>
              <div className="flex items-center justify-between gap-2">
                <span className="text-ink-3">Owner</span>
                <span className="max-w-[220px] truncate text-right font-semibold text-ink">
                  {business.ownerName || "—"}
                  {business.ownerEmail ? ` · ${business.ownerEmail}` : ""}
                </span>
              </div>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2.5">
            {[
              { k: "Trust score", v: `${business.trustScore}/100` },
              { k: "Catalogue items", v: String(business.catalogueCount ?? 0) },
              { k: "Team", v: String(business.memberCount ?? 0) },
              { k: "Followers", v: String(business.followerCount) },
            ].map((s) => (
              <div key={s.k} className="rounded-xl border border-line bg-card p-3">
                <span className="text-[11px] font-semibold text-ink-3">{s.k}</span>
                <p className="mt-1 font-mono text-xl font-extrabold text-ink">{s.v}</p>
              </div>
            ))}
          </div>

          <div className="space-y-2 border-t border-line pt-4">
            <button
              type="button"
              onClick={onOpenFull}
              className={cn(btn("primary", "md"), "w-full justify-center font-bold")}
            >
              <span>Open full details</span>
              <ArrowRight className="size-4" />
            </button>
            <Link
              href={`/business/${encodeURIComponent(business.slug)}`}
              target="_blank"
              className={cn(btn("soft", "md"), "w-full justify-center")}
            >
              <ExternalLink className="size-4" /> View public page
            </Link>
            <p className="text-center text-[11px] text-ink-3">
              Edit, hold, deactivate or delete from <b className="text-ink-2">Business control</b> in the full details.
            </p>
          </div>
        </div>
      </div>
    </>,
    document.body,
  );
}
