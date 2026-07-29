"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  Building2,
  Clock3,
  ExternalLink,
  FileText,
  MapPin,
  MessageSquare,
  Phone,
  ShieldCheck,
  X,
} from "lucide-react";
import { Avatar } from "@/components/ui/avatar";
import { TrustScore, Verified } from "@/components/ui/badge";
import { btn } from "@/components/ui/button";
import { dialDigits, loadPeerPhone } from "@/lib/chat";
import type { ChatMessage, Person } from "@/lib/mock";
import { profilePath } from "@/lib/profiles";
import { useStore } from "@/lib/store";
import { cn } from "@/lib/utils";

type Props = {
  person: Person;
  online?: boolean;
  onClose?: () => void;
  /** Thread this panel belongs to — drives the timeline and shared files. */
  conversationId?: string;
  /**
   * Layout mode:
   * - "rail"     → permanent column inside the messages grid (xl+)
   * - "drawer"   → overlay sheet on < xl when user opens profile
   * - "inline"   → fill parent (floating chat popout)
   */
  mode?: "rail" | "drawer" | "inline";
};

/**
 * Contact context panel — glass rail matching the modern messages shell.
 */
export function ChatProfilePanel({
  person,
  online,
  onClose,
  conversationId,
  mode = "rail",
}: Props) {
  /**
   * Null while unknown, "" once we know there is nothing to dial. The two are
   * kept apart so the buttons show a neutral loading state rather than briefly
   * claiming the number is unavailable.
   */
  const [phone, setPhone] = useState<string | null>(null);
  const [phoneChecked, setPhoneChecked] = useState(false);

  useEffect(() => {
    let active = true;
    setPhone(null);
    setPhoneChecked(false);
    if (!person.id) {
      setPhoneChecked(true);
      return;
    }
    void loadPeerPhone(person.id).then((p) => {
      if (!active) return;
      setPhone(p);
      setPhoneChecked(true);
    });
    return () => {
      active = false;
    };
  }, [person.id]);

  const thread = useStore((s) => (conversationId ? s.threads[conversationId] : undefined));
  const { media, files, timeline } = useMemo(() => summarise(thread ?? []), [thread]);

  const digits = phone ? dialDigits(phone) : "";
  const canDial = !!digits;

  const body = (
    <>
      <div className="flex shrink-0 items-center justify-between border-b border-line/80 px-4 py-3">
        <p className="text-[10.5px] font-semibold tracking-[0.08em] text-ink-3 uppercase">
          Profile
        </p>
        {onClose && (
          <button
            type="button"
            onClick={onClose}
            aria-label="Close profile"
            className="inline-flex size-8 items-center justify-center rounded-[10px] text-ink-2 transition hover:bg-card-2 hover:text-ink"
          >
            <X className="size-4" strokeWidth={2} />
          </button>
        )}
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto scrollbar-thin">
        <div className="flex flex-col items-center px-5 pt-6 pb-4 text-center">
          <span className="relative">
            <span className="absolute -inset-1 rounded-full bg-gradient-to-br from-msg/20 to-brand/15 blur-sm" aria-hidden />
            <Avatar name={person.name} src={person.avatarUrl} size={76} />
            {online && (
              <span className="absolute right-1 bottom-1 size-3.5 rounded-full bg-success ring-[3px] ring-[var(--msg-rail-bg,var(--card))]" />
            )}
          </span>
          <div className="mt-3.5 flex max-w-full items-center justify-center gap-1.5 px-2">
            <h2 className="truncate text-[15px] font-bold tracking-tight">{person.name}</h2>
            {person.verified && <Verified className="size-4 shrink-0" />}
          </div>
          <p className="mt-1 line-clamp-2 px-2 text-[12px] text-ink-3">
            {person.role}
            {person.company ? ` · ${person.company}` : ""}
          </p>
          {person.trust != null && (
            <div className="mt-2.5">
              <TrustScore score={person.trust} />
            </div>
          )}
          <p
            className={cn(
              "mt-2 rounded-full px-2.5 py-0.5 text-[11px] font-semibold",
              online ? "bg-success/10 text-success" : "bg-card-2 text-ink-3",
            )}
          >
            {online ? "Online now" : "Active recently"}
          </p>
        </div>

        {/* Real actions: the phone dialler and WhatsApp, not simulated calls. */}
        <div className="flex gap-2 px-4">
          {canDial ? (
            <a href={`tel:${digits}`} className={btn("outline", "sm", "flex-1")}>
              <Phone className="size-3.5" /> Call
            </a>
          ) : (
            <button
              type="button"
              disabled
              title={phoneChecked ? "This member has not shared a phone number" : "Checking…"}
              className={cn(btn("outline", "sm", "flex-1"), "cursor-not-allowed opacity-50")}
            >
              <Phone className="size-3.5" /> Call
            </button>
          )}
          {canDial ? (
            <a
              href={`https://wa.me/${digits}`}
              target="_blank"
              rel="noopener noreferrer"
              className={btn("outline", "sm", "flex-1")}
            >
              <WhatsAppMark className="size-3.5" /> WhatsApp
            </a>
          ) : (
            <button
              type="button"
              disabled
              title={phoneChecked ? "This member has not shared a phone number" : "Checking…"}
              className={cn(btn("outline", "sm", "flex-1"), "cursor-not-allowed opacity-50")}
            >
              <WhatsAppMark className="size-3.5" /> WhatsApp
            </button>
          )}
        </div>
        {phoneChecked && !canDial && (
          <p className="mt-1.5 px-4 text-[11px] leading-snug text-ink-3">
            Calling opens when this member shares their number in privacy settings.
          </p>
        )}

        <div className="mt-4 space-y-0.5 border-t border-line/80 px-3 py-3">
          <Row icon={Building2} label="Company" value={person.company || "—"} />
          <Row icon={MapPin} label="Location" value={person.city || "—"} />
          <Row
            icon={ShieldCheck}
            label="Trust"
            value={person.trust != null ? `${person.trust}/100` : "—"}
          />
        </div>

        {media.length > 0 && (
          <Block title={`Shared photos · ${media.length}`}>
            <div className="grid grid-cols-3 gap-1.5">
              {media.slice(0, 9).map((m) => (
                <a
                  key={m.id}
                  href={m.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="group relative aspect-square overflow-hidden rounded-[10px] bg-card-2"
                  title={m.name || "Photo"}
                >
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={m.url}
                    alt={m.name || "Shared photo"}
                    loading="lazy"
                    className="size-full object-cover transition duration-200 group-hover:scale-[1.04]"
                  />
                </a>
              ))}
            </div>
          </Block>
        )}

        {files.length > 0 && (
          <Block title={`Shared files · ${files.length}`}>
            <div className="space-y-1">
              {files.slice(0, 6).map((f) => (
                <a
                  key={f.id}
                  href={f.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="flex items-center gap-2.5 rounded-[10px] px-2 py-1.5 transition hover:bg-card-2/70"
                >
                  <span className="flex size-7 shrink-0 items-center justify-center rounded-[9px] bg-card-2 text-ink-3">
                    <FileText className="size-3.5" strokeWidth={1.9} />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-[12.5px] font-medium text-ink">
                      {f.name || "File"}
                    </span>
                    <span className="block text-[10.5px] text-ink-3">{f.time}</span>
                  </span>
                </a>
              ))}
            </div>
          </Block>
        )}

        {timeline.length > 0 && (
          <Block title="Timeline">
            <ol className="relative space-y-3 pl-4">
              <span
                aria-hidden
                className="absolute top-1 bottom-1 left-[5px] w-px bg-line"
              />
              {timeline.map((e) => (
                <li key={e.id} className="relative">
                  <span
                    aria-hidden
                    className="absolute top-[5px] -left-4 size-[9px] rounded-full border-2 border-[var(--msg-rail-bg,var(--card))] bg-brand"
                  />
                  <p className="text-[12px] leading-snug font-medium text-ink">{e.label}</p>
                  <p className="mt-0.5 text-[10.5px] text-ink-3">{e.time}</p>
                </li>
              ))}
            </ol>
          </Block>
        )}
      </div>

      <div className="shrink-0 border-t border-line/80 p-4">
        <Link
          href={profilePath({
            id: person.id,
            handle: person.handle,
            name: person.name,
          })}
          className={btn("soft", "sm", "w-full")}
        >
          View full profile <ExternalLink className="size-3.5" />
        </Link>
      </div>
    </>
  );

  if (mode === "drawer") {
    return (
      <div className="fixed inset-0 z-40 flex justify-end xl:hidden" role="dialog" aria-modal="true" aria-label="Contact profile">
        <button
          type="button"
          aria-label="Close profile"
          className="absolute inset-0 bg-overlay/60 backdrop-blur-[2px]"
          onClick={onClose}
        />
        <aside
          className={cn(
            "ub-msg-rail relative flex h-full w-full max-w-[320px] flex-col border-l border-line shadow-lift",
            "animate-[rise_0.16s_var(--ease-emphasized)_both]",
          )}
        >
          {body}
        </aside>
      </div>
    );
  }

  if (mode === "inline") {
    return (
      <aside
        className="ub-msg-rail flex h-full min-h-0 w-full flex-col bg-card"
        role="dialog"
        aria-label="Contact profile"
      >
        {body}
      </aside>
    );
  }

  return (
    <aside className="ub-msg-rail flex h-full min-h-0 w-[280px] shrink-0 flex-col border-l border-line/80">
      {body}
    </aside>
  );
}

type Attachment = { id: string; url: string; name: string; time: string };
type TimelineEvent = { id: string; label: string; time: string };

/**
 * Pull the panel's three lists out of the thread already in the store, so none
 * of this costs an extra round trip.
 *
 * The timeline is deliberately not "every message" — that is the thread itself,
 * sitting right next to it. It carries the things worth finding again later:
 * quotes, invoices, meetings, shared products and attachments, newest first.
 */
function summarise(thread: ChatMessage[]): {
  media: Attachment[];
  files: Attachment[];
  timeline: TimelineEvent[];
} {
  const media: Attachment[] = [];
  const files: Attachment[] = [];
  const timeline: TimelineEvent[] = [];

  for (const m of thread) {
    if (m.kind === "image" && m.mediaUrl) {
      media.push({ id: m.id, url: m.mediaUrl, name: m.fileName ?? "", time: m.time });
    } else if (m.kind === "file" && m.mediaUrl) {
      files.push({ id: m.id, url: m.mediaUrl, name: m.fileName ?? "File", time: m.time });
    }

    const label =
      m.kind === "quote"
        ? `Quote ${m.ref} · ${m.total}`
        : m.kind === "invoice"
          ? `Invoice ${m.ref} · ${m.total}`
          : m.kind === "meeting"
            ? `Meeting · ${m.title}`
            : m.kind === "product"
              ? `Product shared · ${m.title}`
              : m.kind === "file"
                ? `File · ${m.fileName || "Attachment"}`
                : m.kind === "location"
                  ? `Location · ${m.place}`
                  : null;
    if (label) timeline.push({ id: m.id, label, time: m.time });
  }

  return {
    media: media.reverse(),
    files: files.reverse(),
    timeline: timeline.reverse().slice(0, 8),
  };
}

function Block({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="border-t border-line/80 px-4 py-3.5">
      <h3 className="mb-2 flex items-center gap-1.5 text-[10px] font-semibold tracking-[0.08em] text-ink-3 uppercase">
        {title.startsWith("Timeline") ? (
          <Clock3 className="size-3" strokeWidth={2.2} aria-hidden />
        ) : (
          <MessageSquare className="size-3" strokeWidth={2.2} aria-hidden />
        )}
        {title}
      </h3>
      {children}
    </section>
  );
}

/** WhatsApp glyph — lucide has no brand marks. */
function WhatsAppMark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="currentColor" className={className} aria-hidden focusable="false">
      <path d="M12.04 2c-5.46 0-9.91 4.45-9.91 9.91 0 1.75.46 3.45 1.32 4.95L2 22l5.25-1.38a9.87 9.87 0 0 0 4.79 1.22h.01c5.46 0 9.91-4.45 9.91-9.91 0-2.65-1.03-5.14-2.9-7.01A9.82 9.82 0 0 0 12.04 2Zm0 18.15h-.01a8.2 8.2 0 0 1-4.19-1.15l-.3-.18-3.12.82.83-3.04-.2-.31a8.19 8.19 0 0 1-1.26-4.38c0-4.54 3.7-8.23 8.25-8.23 2.2 0 4.27.86 5.83 2.42a8.18 8.18 0 0 1 2.41 5.82c0 4.54-3.7 8.23-8.24 8.23Zm4.52-6.16c-.25-.12-1.47-.72-1.69-.81-.23-.08-.39-.12-.56.13-.16.24-.64.8-.79.97-.14.16-.29.18-.54.06-.25-.12-1.05-.39-1.99-1.23-.74-.66-1.23-1.47-1.38-1.72-.14-.25-.01-.38.11-.5.11-.11.25-.29.37-.43.13-.15.17-.25.25-.41.08-.17.04-.31-.02-.43-.06-.12-.56-1.34-.76-1.84-.2-.48-.4-.42-.56-.43h-.48c-.16 0-.43.06-.65.31-.22.25-.85.83-.85 2.03s.87 2.35.99 2.51c.12.16 1.71 2.61 4.15 3.66.58.25 1.03.4 1.39.51.58.19 1.11.16 1.53.1.47-.07 1.47-.6 1.67-1.18.21-.58.21-1.07.15-1.18-.06-.11-.22-.17-.47-.29Z" />
    </svg>
  );
}

function Row({
  icon: Icon,
  label,
  value,
}: {
  icon: typeof Building2;
  label: string;
  value: string;
}) {
  return (
    <div className="flex items-start gap-2.5 rounded-[12px] px-2 py-2 transition hover:bg-card-2/60">
      <span className="mt-0.5 flex size-7 shrink-0 items-center justify-center rounded-[9px] bg-card-2 text-ink-3">
        <Icon className="size-3.5" strokeWidth={1.9} />
      </span>
      <div className="min-w-0 flex-1">
        <p className="text-[10px] font-semibold tracking-[0.06em] text-ink-3 uppercase">{label}</p>
        <p className="truncate text-[13px] font-medium text-ink" title={value}>
          {value}
        </p>
      </div>
    </div>
  );
}
