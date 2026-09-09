"use client";

import { useEffect, useRef, useState } from "react";
import { Car, Check, Compass, Copy, Map, Navigation } from "@/components/ui/icons";
import { btn } from "@/components/ui/button";
import {
  appleMapsUrl,
  googleMapsUrl,
  mapsDisplayAddress,
  wazeUrl,
  type MapsDestination,
} from "@/lib/maps";
import { copyTextToClipboard } from "@/lib/posts";
import { toast } from "@/lib/store";
import { cn } from "@/lib/utils";

/**
 * Directions trigger + themed "open in…" picker. There's no native app-picker
 * on the web, so this replaces a bare (often dead) Maps link with an explicit
 * choice — Google Maps, Apple Maps, Waze, or copy the address.
 */
export function OpenInMapsMenu({
  destination,
  label = "Directions",
  triggerClassName,
}: {
  destination: MapsDestination;
  label?: string;
  triggerClassName?: string;
}) {
  const [open, setOpen] = useState(false);
  const [copied, setCopied] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    function onOutside(e: MouseEvent | TouchEvent) {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) setOpen(false);
    }
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") setOpen(false);
    }
    document.addEventListener("mousedown", onOutside);
    document.addEventListener("touchstart", onOutside);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onOutside);
      document.removeEventListener("touchstart", onOutside);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  async function onCopyAddress() {
    const ok = await copyTextToClipboard(mapsDisplayAddress(destination));
    toast(ok ? "Address copied" : "Could not copy address", ok ? "success" : "danger");
    setOpen(false);
    if (ok) {
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1600);
    }
  }

  const apps = [
    { label: "Google Maps", href: googleMapsUrl(destination), icon: Map },
    { label: "Apple Maps", href: appleMapsUrl(destination), icon: Compass },
    { label: "Waze", href: wazeUrl(destination), icon: Car },
  ];

  return (
    <div ref={rootRef} className="relative">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-haspopup="menu"
        aria-expanded={open}
        className={cn(btn("soft", "sm"), triggerClassName)}
      >
        <Navigation className="size-3.5" /> {label}
      </button>
      {open && (
        <div
          role="menu"
          aria-label="Open directions in"
          className="absolute top-full left-0 z-30 mt-1.5 w-56 overflow-hidden rounded-2xl border border-line bg-card py-1 shadow-lift"
        >
          <p className="truncate px-3 pt-1.5 pb-1 text-[11px] font-bold tracking-wide text-ink-3 uppercase">
            Open in
          </p>
          {apps.map((a) => (
            <a
              key={a.label}
              role="menuitem"
              href={a.href}
              target="_blank"
              rel="noreferrer"
              onClick={() => setOpen(false)}
              className="flex w-full items-center gap-2.5 px-3 py-2.5 text-left text-[13px] font-semibold text-ink-2 transition hover:bg-card-2 hover:text-ink"
            >
              <a.icon className="size-4 text-ink-3" /> {a.label}
            </a>
          ))}
          <div className="my-1 border-t border-line/70" />
          <button
            type="button"
            role="menuitem"
            onClick={() => void onCopyAddress()}
            className="flex w-full items-center gap-2.5 px-3 py-2.5 text-left text-[13px] font-semibold text-ink-2 transition hover:bg-card-2 hover:text-ink"
          >
            {copied ? (
              <Check className="size-4 text-community" />
            ) : (
              <Copy className="size-4 text-ink-3" />
            )}
            {copied ? "Copied" : "Copy address"}
          </button>
        </div>
      )}
    </div>
  );
}
