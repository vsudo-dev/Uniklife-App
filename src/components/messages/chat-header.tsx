"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import {
  ArrowLeft,
  MoreHorizontal,
  PanelRightClose,
  PanelRightOpen,
  Phone,
  PictureInPicture2,
  Search,
  Sparkles,
} from "lucide-react";
import { Avatar } from "@/components/ui/avatar";
import { Verified } from "@/components/ui/badge";
import type { Person } from "@/lib/mock";
import { slugify } from "@/lib/entities";
import { openChatWindow, sendAiNote, toast, useStore } from "@/lib/store";
import { TypingDots } from "@/components/messages/typing-dots";
import { isAgentConv } from "@/lib/agent-chat";
import { dialDigits, loadPeerPhone } from "@/lib/chat";
import { cn } from "@/lib/utils";

type Props = {
  person: Person;
  convId: string;
  online?: boolean;
  profileOpen: boolean;
  onToggleProfile: () => void;
  onBack: () => void;
};

/**
 * Chat chrome — three hard zones that never collide:
 *   [nav/back]  [identity · min-w-0 · truncates]  [actions · shrink-0]
 */
export function ChatHeader({
  person,
  convId,
  online,
  profileOpen,
  onToggleProfile,
  onBack,
}: Props) {
  const [moreOpen, setMoreOpen] = useState(false);
  const moreRef = useRef<HTMLDivElement>(null);
  const typing = useStore((s) => !!s.conv[convId]?.typing);
  /* An agent has no member profile, no phone and no WhatsApp. Those controls
     are hidden rather than disabled: "has not shared a phone number" is a
     statement about a person, and saying it about Venu is simply false. */
  const isAgent = isAgentConv(convId);

  /**
   * The peer's number, if they publish one.
   *
   * Null while unknown, "" once we know there is nothing to dial — kept apart
   * so the buttons sit in a neutral "checking" state instead of briefly
   * claiming the member shared nothing. Same rule as the profile rail, which
   * reads the same source.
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

  const digits = phone ? dialDigits(phone) : "";
  const canDial = !!digits;

  useEffect(() => {
    if (!moreOpen) return;
    function onDoc(e: MouseEvent) {
      if (moreRef.current && !moreRef.current.contains(e.target as Node)) {
        setMoreOpen(false);
      }
    }
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") setMoreOpen(false);
    }
    document.addEventListener("mousedown", onDoc);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDoc);
      document.removeEventListener("keydown", onKey);
    };
  }, [moreOpen]);

  function runAi(kind: "summary" | "draft" | "actions") {
    setMoreOpen(false);
    if (kind === "draft") {
      toast("Draft ready — edit before sending", "ai");
      return;
    }
    if (kind === "summary") {
      sendAiNote(
        "Summary — discussed 25,000 brass inserts (M6) at ₹15.80 with a quarterly commitment. Supplier is revising the quote; next step is a proforma invoice.",
        convId,
      );
      return;
    }
    sendAiNote(
      "Action items:\n• Supplier to send revised quote\n• Confirm quarterly volume (25k pcs)\n• Align payment terms & schedule a call",
      convId,
    );
  }

  return (
    <header
      className={cn(
        "relative z-20 flex h-14 shrink-0 items-center gap-2 px-2 sm:h-[3.75rem] sm:gap-3 sm:px-3.5",
        "border-b border-line/40 bg-card/90 backdrop-blur-xl",
      )}
    >
      <button
        type="button"
        onClick={onBack}
        className="flex size-9 shrink-0 items-center justify-center rounded-[12px] text-ink-2 transition hover:bg-card-2 hover:text-ink lg:hidden"
        aria-label="Back to conversations"
      >
        <ArrowLeft className="size-[18px]" strokeWidth={2} />
      </button>

      <div className="flex min-w-0 flex-1 items-center gap-2.5 overflow-hidden">
        <span className="relative shrink-0">
          <Avatar name={person.name} src={person.avatarUrl} size={40} />
          {online && (
            <span
              className="absolute right-0 bottom-0 size-2.5 rounded-full bg-success ring-2 ring-card"
              aria-hidden
            />
          )}
        </span>

        <div className="min-w-0 flex-1 overflow-hidden">
          <div className="flex min-w-0 items-center gap-1">
            {isAgent ? (
              <span
                className="min-w-0 truncate text-[13.5px] leading-tight font-bold tracking-tight sm:text-sm"
                title={person.name}
              >
                {person.name}
              </span>
            ) : (
              <Link
                href={`/profile/${slugify(person.name)}`}
                className="min-w-0 truncate text-[13.5px] font-bold leading-tight tracking-tight hover:text-brand sm:text-sm"
                title={person.name}
              >
                {person.name}
              </Link>
            )}
            {person.verified && <Verified className="size-3.5 shrink-0" />}
          </div>
          {/* While the other side is composing, the status line says so and
              nothing else — the same swap every messenger makes. Presence and
              company are still true, but they are not what you are waiting to
              hear at that moment. */}
          {typing ? (
            <p className="flex items-center gap-1.5 truncate text-[11.5px] leading-tight font-semibold text-msg">
              <TypingDots />
              typing…
            </p>
          ) : (
            <p className="truncate text-[11.5px] leading-tight text-ink-3">
              <span className={online ? "font-semibold text-success" : undefined}>
                {isAgent ? "Always available" : online ? "Online" : "Active recently"}
              </span>
              {person.company ? (
                <>
                  <span className="mx-1 text-ink-3/50" aria-hidden>
                    ·
                  </span>
                  <span>{person.company}</span>
                </>
              ) : null}
            </p>
          )}
        </div>
      </div>

      <div className="flex shrink-0 items-center gap-0.5 sm:gap-1">
        {/*
          The same two actions the profile rail offers, one click closer.

          They replace a phone button that fired a "Calling…" toast and a video
          button that fired "Starting video…" — neither placed a call, and the
          platform has no calling to place. A control that pretends is worse
          than no control: the first time somebody needs to reach a supplier
          urgently, it costs them the call. These open the real dialler and the
          real WhatsApp thread, and go quiet when there is no number to use.
        */}
        {isAgent ? null : canDial ? (
          <HeaderIcon label={`Call ${person.name}`} href={`tel:${digits}`}>
            <Phone className="size-4" strokeWidth={1.9} />
          </HeaderIcon>
        ) : (
          <HeaderIcon
            label="Call"
            disabled
            title={
              phoneChecked
                ? "This member has not shared a phone number"
                : "Checking for a number…"
            }
          >
            <Phone className="size-4" strokeWidth={1.9} />
          </HeaderIcon>
        )}
        {isAgent ? null : canDial ? (
          <HeaderIcon
            label={`WhatsApp ${person.name}`}
            href={`https://wa.me/${digits}`}
            external
          >
            <WhatsAppMark className="size-4" />
          </HeaderIcon>
        ) : (
          <HeaderIcon
            label="WhatsApp"
            disabled
            title={
              phoneChecked
                ? "This member has not shared a phone number"
                : "Checking for a number…"
            }
          >
            <WhatsAppMark className="size-4" />
          </HeaderIcon>
        )}

        <div ref={moreRef} className="relative">
          <HeaderIcon
            label="More options"
            active={moreOpen}
            onClick={() => setMoreOpen((v) => !v)}
          >
            <MoreHorizontal className="size-4" strokeWidth={1.9} />
          </HeaderIcon>

          {moreOpen && (
            <div
              role="menu"
              className={cn(
                "absolute top-full right-0 z-30 mt-1.5 w-60 overflow-hidden",
                "rounded-[16px] border border-line bg-card/95 py-1.5 shadow-lift backdrop-blur-xl",
              )}
            >
              <MenuItem
                icon={Sparkles}
                label="Summarize conversation"
                tone="ai"
                onClick={() => runAi("summary")}
              />
              <MenuItem
                icon={Sparkles}
                label="Draft a reply"
                tone="ai"
                onClick={() => runAi("draft")}
              />
              <MenuItem
                icon={Sparkles}
                label="Extract action items"
                tone="ai"
                onClick={() => runAi("actions")}
              />
              <div className="my-1.5 border-t border-line" />
              <MenuItem
                icon={Search}
                label="Search in conversation"
                onClick={() => {
                  setMoreOpen(false);
                  toast("Search in chat — coming soon", "info");
                }}
              />
              <MenuItem
                icon={PictureInPicture2}
                label="Pop out chat"
                onClick={() => {
                  setMoreOpen(false);
                  openChatWindow(convId);
                  toast("Chat popped out — keep browsing", "info");
                }}
              />
              {isAgent ? null : (
              <MenuItem
                icon={profileOpen ? PanelRightClose : PanelRightOpen}
                label={profileOpen ? "Hide profile" : "Show profile"}
                className="xl:hidden"
                onClick={() => {
                  setMoreOpen(false);
                  onToggleProfile();
                }}
              />
              )}
            </div>
          )}
        </div>

        {isAgent ? null : (
          <HeaderIcon
            label={profileOpen ? "Hide profile panel" : "Show profile panel"}
            active={profileOpen}
            className="hidden xl:inline-flex"
            onClick={onToggleProfile}
          >
            {profileOpen ? (
              <PanelRightClose className="size-4" strokeWidth={1.9} />
            ) : (
              <PanelRightOpen className="size-4" strokeWidth={1.9} />
            )}
          </HeaderIcon>
        )}
      </div>
    </header>
  );
}

/**
 * One header control. Renders as a link when it goes somewhere real (`tel:`,
 * WhatsApp) and as a button otherwise — a dialler is navigation, and wrapping
 * it in a button would mean intercepting a job the browser already does well.
 */
function HeaderIcon({
  label,
  children,
  onClick,
  active,
  className,
  href,
  external,
  disabled,
  title,
}: {
  label: string;
  children: React.ReactNode;
  onClick?: () => void;
  active?: boolean;
  className?: string;
  href?: string;
  external?: boolean;
  disabled?: boolean;
  title?: string;
}) {
  const shell = cn(
    "inline-flex size-9 shrink-0 items-center justify-center rounded-[12px] transition-all duration-150",
    "text-ink-2 hover:bg-card-2 hover:text-ink",
    "focus-visible:ring-2 focus-visible:ring-msg/30 focus-visible:outline-none",
    active && "bg-msg/12 text-msg shadow-soft",
    disabled && "cursor-not-allowed opacity-40 hover:bg-transparent hover:text-ink-2",
    className,
  );

  if (href && !disabled) {
    return (
      <a
        href={href}
        aria-label={label}
        title={title ?? label}
        {...(external ? { target: "_blank", rel: "noopener noreferrer" } : {})}
        className={shell}
      >
        {children}
      </a>
    );
  }

  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      aria-label={label}
      title={title ?? label}
      className={shell}
    >
      {children}
    </button>
  );
}

/** WhatsApp glyph — lucide has no brand marks. Mirrors the profile rail's. */
function WhatsAppMark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden className={className}>
      <path d="M12.04 2c-5.46 0-9.91 4.45-9.91 9.91 0 1.75.46 3.45 1.32 4.95L2 22l5.25-1.38a9.9 9.9 0 0 0 4.79 1.22h.01c5.46 0 9.91-4.45 9.91-9.91 0-2.65-1.03-5.14-2.9-7.01A9.82 9.82 0 0 0 12.04 2Zm0 18.15h-.01a8.23 8.23 0 0 1-4.19-1.15l-.3-.18-3.12.82.83-3.04-.2-.31a8.19 8.19 0 0 1-1.26-4.38c0-4.54 3.7-8.24 8.25-8.24 2.2 0 4.27.86 5.83 2.42a8.19 8.19 0 0 1 2.41 5.83c0 4.54-3.7 8.23-8.24 8.23Zm4.52-6.17c-.25-.12-1.47-.72-1.69-.81-.23-.08-.39-.12-.56.13-.16.24-.64.8-.78.97-.15.16-.29.18-.54.06-.25-.13-1.05-.39-1.99-1.23-.74-.66-1.23-1.47-1.38-1.72-.14-.25-.01-.38.11-.5.11-.11.25-.29.37-.44.13-.15.17-.25.25-.42.09-.16.04-.31-.02-.43-.06-.12-.56-1.34-.76-1.84-.2-.48-.4-.42-.56-.43h-.47c-.16 0-.43.06-.65.31-.22.25-.85.83-.85 2.03s.87 2.35.99 2.51c.12.16 1.71 2.61 4.15 3.66.58.25 1.03.4 1.39.51.58.19 1.11.16 1.53.1.47-.07 1.47-.6 1.67-1.18.21-.58.21-1.07.15-1.18-.06-.11-.22-.17-.47-.29Z" />
    </svg>
  );
}

function MenuItem({
  icon: Icon,
  label,
  onClick,
  tone,
  className,
}: {
  icon: typeof Sparkles;
  label: string;
  onClick: () => void;
  tone?: "ai";
  className?: string;
}) {
  return (
    <button
      type="button"
      role="menuitem"
      onClick={onClick}
      className={cn(
        "flex w-full items-center gap-2.5 px-3 py-2.5 text-left text-[13px] font-medium transition hover:bg-card-2",
        className,
      )}
    >
      <span
        className={cn(
          "flex size-7 shrink-0 items-center justify-center rounded-[9px]",
          tone === "ai" ? "bg-ai/10 text-ai" : "bg-card-2 text-ink-3",
        )}
      >
        <Icon className="size-3.5" strokeWidth={2} />
      </span>
      <span className="min-w-0 flex-1 truncate">{label}</span>
    </button>
  );
}
