"use client";

import { useMemo, useState } from "react";
import type { LucideIcon } from "@/components/ui/icons";
import {
  ArrowLeft,
  Check,
  Link2,
  Linkedin,
  Mail,
  MessageCircle,
  QrCode,
  Share2,
} from "@/components/ui/icons";
import { Modal } from "@/components/ui/modal";
import { btn } from "@/components/ui/button";
import { absoluteUrl, copyTextToClipboard } from "@/lib/posts";
import { toast } from "@/lib/store";
import { cn } from "@/lib/utils";

type ChannelId = "whatsapp" | "email" | "linkedin" | "x" | "copy" | "native" | "qr";

const CHANNELS: { id: ChannelId; label: string; icon: LucideIcon; cls: string }[] = [
  { id: "whatsapp", label: "WhatsApp", icon: MessageCircle, cls: "bg-community/10 text-community" },
  { id: "linkedin", label: "LinkedIn", icon: Linkedin, cls: "bg-brand/10 text-brand" },
  { id: "x", label: "X / Twitter", icon: Share2, cls: "bg-ink/10 text-ink" },
  { id: "email", label: "Email", icon: Mail, cls: "bg-brand/10 text-brand" },
  { id: "copy", label: "Copy link", icon: Link2, cls: "bg-ink-2/10 text-ink-2" },
  { id: "native", label: "More", icon: Share2, cls: "bg-ai/10 text-ai" },
  { id: "qr", label: "QR code", icon: QrCode, cls: "bg-ai/10 text-ai" },
];

/**
 * Share sheet — real share URLs like LinkedIn / Facebook / X.
 * Pass `url` (absolute preferred). Falls back to current page or seed path.
 */
export function ShareSheet({
  open,
  onClose,
  title,
  seed,
  url,
  text,
  onShared,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  seed: string;
  /** Canonical share URL (e.g. https://app/post/uuid). */
  url?: string;
  /** Optional caption for WhatsApp / email / X. */
  text?: string;
  onShared?: () => void;
}) {
  const [qr, setQr] = useState(false);
  const [copied, setCopied] = useState(false);

  const shareUrl = useMemo(() => {
    if (url?.startsWith("http")) return url;
    if (url?.startsWith("/")) return absoluteUrl(url);
    if (typeof window !== "undefined" && window.location?.href?.includes(seed)) {
      return window.location.href.split("?")[0];
    }
    // Default: treat seed as post id when it looks like one, else path segment
    if (/^[0-9a-f-]{36}$/i.test(seed) || /^p\d+$/i.test(seed)) {
      return absoluteUrl(`/post/${seed}`);
    }
    return absoluteUrl(`/${seed}`);
  }, [url, seed]);

  const shareBody = text?.trim() || title;

  function close() {
    setQr(false);
    setCopied(false);
    onClose();
  }

  async function choose(id: ChannelId) {
    if (id === "qr") {
      setQr(true);
      return;
    }

    if (id === "copy") {
      const ok = await copyTextToClipboard(shareUrl);
      if (ok) {
        setCopied(true);
        toast("Link copied to clipboard", "success");
        onShared?.();
        window.setTimeout(() => close(), 600);
      } else {
        toast("Could not copy — select the link below", "danger");
      }
      return;
    }

    if (id === "native" && typeof navigator !== "undefined" && navigator.share) {
      try {
        await navigator.share({ title, text: shareBody, url: shareUrl });
        onShared?.();
        close();
        return;
      } catch {
        /* user cancelled or unsupported */
      }
    }

    if (id === "whatsapp") {
      const msg = `${shareBody}\n\n${shareUrl}`;
      window.open(`https://wa.me/?text=${encodeURIComponent(msg)}`, "_blank", "noopener,noreferrer");
      onShared?.();
      close();
      return;
    }

    if (id === "linkedin") {
      window.open(
        `https://www.linkedin.com/sharing/share-offsite/?url=${encodeURIComponent(shareUrl)}`,
        "_blank",
        "noopener,noreferrer",
      );
      onShared?.();
      close();
      return;
    }

    if (id === "x") {
      const tweet = `${shareBody}\n${shareUrl}`;
      window.open(
        `https://twitter.com/intent/tweet?text=${encodeURIComponent(tweet)}`,
        "_blank",
        "noopener,noreferrer",
      );
      onShared?.();
      close();
      return;
    }

    if (id === "email") {
      const subject = encodeURIComponent(title);
      const body = encodeURIComponent(`${shareBody}\n\n${shareUrl}`);
      window.location.href = `mailto:?subject=${subject}&body=${body}`;
      onShared?.();
      close();
      return;
    }

    // Fallback native or copy
    const ok = await copyTextToClipboard(shareUrl);
    toast(ok ? "Link copied" : "Share this link", ok ? "success" : "info");
    onShared?.();
    close();
  }

  return (
    <Modal open={open} onClose={close} title="Share" sub={title} size="md">
      {qr ? (
        <QrView url={shareUrl} onBack={() => setQr(false)} />
      ) : (
        <div className="space-y-4">
          <div className="rounded-2xl border border-line bg-card-2 px-3 py-2.5">
            <p className="text-[10px] font-bold tracking-wide text-ink-3 uppercase">Link</p>
            <p className="mt-1 break-all font-mono text-[12px] leading-snug text-ink-2">{shareUrl}</p>
          </div>

          <div className="grid grid-cols-3 gap-2.5 sm:grid-cols-4">
            {CHANNELS.map((c) => {
              const Icon = c.icon;
              const isCopy = c.id === "copy" && copied;
              return (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => void choose(c.id)}
                  className="flex flex-col items-center gap-2 rounded-2xl border border-line p-3.5 transition hover:bg-card-2"
                >
                  <span className={cn("flex size-11 items-center justify-center rounded-2xl", c.cls)}>
                    {isCopy ? <Check className="size-5 text-success" /> : <Icon className="size-5" />}
                  </span>
                  <span className="text-[11px] font-semibold">{isCopy ? "Copied" : c.label}</span>
                </button>
              );
            })}
          </div>

          <button
            type="button"
            onClick={() => void choose("copy")}
            className={btn("primary", "md", "w-full")}
          >
            {copied ? <Check className="size-4" /> : <Link2 className="size-4" />}
            {copied ? "Copied" : "Copy link"}
          </button>
        </div>
      )}
    </Modal>
  );
}

function bit(seed: string, i: number): boolean {
  let h = 2166136261;
  const s = `${seed}:${i}`;
  for (let k = 0; k < s.length; k++) {
    h ^= s.charCodeAt(k);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0) % 2 === 0;
}

/** Decorative QR-style preview + openable link (real QR libs optional later). */
function QrView({ url, onBack }: { url: string; onBack: () => void }) {
  const N = 15;
  const cells = Array.from({ length: N * N }, (_, i) => {
    const r = Math.floor(i / N);
    const c = i % N;
    const inFinder = (r < 4 && c < 4) || (r < 4 && c >= N - 4) || (r >= N - 4 && c < 4);
    if (inFinder) {
      const lr = r >= N - 4 ? r - (N - 4) : r;
      const lc = c >= N - 4 ? c - (N - 4) : c;
      return lr === 0 || lr === 3 || lc === 0 || lc === 3;
    }
    return bit(url, i);
  });

  return (
    <div className="flex flex-col items-center">
      <div className="rounded-2xl bg-white p-4 shadow-soft">
        <div className="grid gap-[2px]" style={{ gridTemplateColumns: `repeat(${N}, 1fr)` }}>
          {cells.map((on, i) => (
            <span key={i} className={cn("size-2.5 rounded-[1px]", on ? "bg-slate-900" : "bg-transparent")} />
          ))}
        </div>
      </div>
      <p className="mt-3 max-w-xs break-all text-center text-[11px] text-ink-3">{url}</p>
      <p className="mt-1 text-xs text-ink-3">Open this link on any device</p>
      <div className="mt-3 flex gap-2">
        <button type="button" onClick={onBack} className={btn("outline", "sm")}>
          <ArrowLeft className="size-3.5" /> Back
        </button>
        <a href={url} target="_blank" rel="noreferrer" className={btn("primary", "sm")}>
          Open link
        </a>
      </div>
    </div>
  );
}
