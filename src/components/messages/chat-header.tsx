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
  Video,
} from "lucide-react";
import { Avatar } from "@/components/ui/avatar";
import { Verified } from "@/components/ui/badge";
import type { Person } from "@/lib/mock";
import { slugify } from "@/lib/entities";
import { openChatWindow, sendAiNote, toast } from "@/lib/store";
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
            <Link
              href={`/profile/${slugify(person.name)}`}
              className="min-w-0 truncate text-[13.5px] font-bold leading-tight tracking-tight hover:text-brand sm:text-sm"
              title={person.name}
            >
              {person.name}
            </Link>
            {person.verified && <Verified className="size-3.5 shrink-0" />}
          </div>
          <p className="truncate text-[11.5px] leading-tight text-ink-3">
            <span className={online ? "font-semibold text-success" : undefined}>
              {online ? "Online" : "Active recently"}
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
        </div>
      </div>

      <div className="flex shrink-0 items-center gap-0.5 sm:gap-1">
        <HeaderIcon label="Audio call" onClick={() => toast("Calling…", "info")}>
          <Phone className="size-4" strokeWidth={1.9} />
        </HeaderIcon>
        <HeaderIcon label="Video call" onClick={() => toast("Starting video…", "info")}>
          <Video className="size-4" strokeWidth={1.9} />
        </HeaderIcon>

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
              <MenuItem
                icon={profileOpen ? PanelRightClose : PanelRightOpen}
                label={profileOpen ? "Hide profile" : "Show profile"}
                className="xl:hidden"
                onClick={() => {
                  setMoreOpen(false);
                  onToggleProfile();
                }}
              />
            </div>
          )}
        </div>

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
      </div>
    </header>
  );
}

function HeaderIcon({
  label,
  children,
  onClick,
  active,
  className,
}: {
  label: string;
  children: React.ReactNode;
  onClick?: () => void;
  active?: boolean;
  className?: string;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={label}
      title={label}
      className={cn(
        "inline-flex size-9 shrink-0 items-center justify-center rounded-[12px] transition-all duration-150",
        "text-ink-2 hover:bg-card-2 hover:text-ink",
        "focus-visible:ring-2 focus-visible:ring-msg/30 focus-visible:outline-none",
        active && "bg-msg/12 text-msg shadow-soft",
        className,
      )}
    >
      {children}
    </button>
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
