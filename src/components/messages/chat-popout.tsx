"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  Loader2,
  Maximize2,
  Minus,
  MoreHorizontal,
  Phone,
  Search,
  Sparkles,
  UserRound,
  Video,
  X,
} from "lucide-react";
import { Avatar } from "@/components/ui/avatar";
import { Verified } from "@/components/ui/badge";
import { ChatThread } from "@/components/messages/chat-thread";
import { ChatProfilePanel } from "@/components/messages/chat-profile-panel";
import { slugify } from "@/lib/entities";
import {
  closeChatWindow,
  convPerson,
  expandChatWindow,
  minimizeChatWindow,
  selectConversation,
  sendAiNote,
  toast,
  useStore,
} from "@/lib/store";
import { cn } from "@/lib/utils";

type Props = {
  convId: string;
  minimized: boolean;
};

/**
 * Floating chat window — same thread, composer, AI tools and profile as /messages.
 * Anchored in FloatingDock so it stays in-viewport.
 */
export function ChatPopout({ convId, minimized }: Props) {
  const router = useRouter();
  const conv = useStore((s) => s.conv[convId]);
  const messages = useStore((s) => s.threads[convId] ?? []);
  const authId = useStore((s) => s.authUser?.id);
  // Re-read person when threads/conv change (convPerson is a side map, not in store)
  const person = convPerson[convId];
  const [moreOpen, setMoreOpen] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const moreRef = useRef<HTMLDivElement>(null);

  // Ensure history is loaded when this window mounts / expands
  useEffect(() => {
    if (minimized || !convId) return;
    let cancelled = false;
    setLoading(messages.length === 0);
    selectConversation(convId);
    // Brief loading affordance if thread is empty while fetch runs
    const t = window.setTimeout(() => {
      if (!cancelled) setLoading(false);
    }, 900);
    return () => {
      cancelled = true;
      window.clearTimeout(t);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- only re-bind on window identity
  }, [convId, minimized]);

  useEffect(() => {
    if (messages.length > 0) setLoading(false);
  }, [messages.length]);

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

  if (!conv) return null;

  const displayName = person?.name || "Conversation";
  const avatarUrl = person?.avatarUrl;
  const verified = !!person?.verified;
  const company = person?.company || "";
  const online = !!conv.online;

  if (minimized) {
    return (
      <button
        type="button"
        onClick={() => expandChatWindow(convId)}
        className={cn(
          "pointer-events-auto relative flex size-12 shrink-0 items-center justify-center",
          "rounded-2xl border border-line bg-card shadow-lift",
          "ring-1 ring-black/[0.04] transition hover:scale-105",
          "focus-visible:ring-2 focus-visible:ring-msg/40 focus-visible:outline-none",
        )}
        title={displayName}
        aria-label={`Open chat with ${displayName}`}
      >
        <Avatar name={displayName} src={avatarUrl} size={40} />
        {online && (
          <span className="absolute right-0.5 bottom-0.5 size-2.5 rounded-full bg-success ring-2 ring-card" />
        )}
        {conv.unread > 0 && (
          <span className="absolute -top-1 -right-1 flex min-w-[1.05rem] items-center justify-center rounded-full bg-danger px-1 text-[9px] font-bold text-white ring-2 ring-card">
            {conv.unread}
          </span>
        )}
      </button>
    );
  }

  function runAi(kind: "summary" | "draft" | "actions") {
    setMoreOpen(false);
    if (kind === "draft") {
      toast("Draft ready — edit before sending", "ai");
      return;
    }
    if (kind === "summary") {
      sendAiNote(
        "Summary — discussed next steps on pricing and delivery. Supplier is revising the quote; follow up with a proforma invoice.",
        convId,
      );
      return;
    }
    sendAiNote(
      "Action items:\n• Supplier to send revised quote\n• Confirm volume and payment terms\n• Schedule a follow-up call",
      convId,
    );
  }

  const profilePerson = person ?? {
    name: displayName,
    role: "",
    company,
    city: "",
    verified: false,
  };

  return (
    <div
      className={cn(
        "pointer-events-auto relative flex w-[min(calc(100vw-1.5rem),380px)] shrink-0 flex-col overflow-hidden",
        "h-[min(72dvh,540px)] rounded-2xl border border-line bg-card shadow-lift",
        "ring-1 ring-black/[0.04] dark:ring-white/[0.05]",
        "max-sm:w-[min(calc(100vw-1.25rem),100%)] max-sm:h-[min(80dvh,620px)]",
      )}
      role="dialog"
      aria-label={`Chat with ${displayName}`}
    >
      {/* Header — mirrors Messages chrome */}
      <header
        className={cn(
          "relative z-20 flex h-14 shrink-0 items-center gap-1 border-b border-line/80 bg-card/95 px-1.5 backdrop-blur-xl sm:px-2",
        )}
        onDoubleClick={() => minimizeChatWindow(convId)}
      >
        <Link
          href={person ? `/profile/${slugify(person.name)}` : "#"}
          className="flex min-w-0 flex-1 items-center gap-2 rounded-xl px-1.5 py-1 transition hover:bg-card-2/70"
          onClick={(e) => {
            if (!person) e.preventDefault();
          }}
        >
          <span className="relative shrink-0">
            <Avatar name={displayName} src={avatarUrl} size={36} />
            {online && (
              <span className="absolute right-0 bottom-0 size-2 rounded-full bg-success ring-2 ring-card" />
            )}
          </span>
          <span className="min-w-0">
            <span className="flex min-w-0 items-center gap-1 text-[13px] font-bold leading-tight">
              <span className="truncate">{displayName}</span>
              {verified && <Verified className="size-3 shrink-0" />}
            </span>
            <span className="block truncate text-[10.5px] text-ink-3">
              <span className={online ? "font-semibold text-success" : undefined}>
                {online ? "Online" : "Active recently"}
              </span>
              {company ? (
                <>
                  <span className="mx-1 text-ink-3/50">·</span>
                  {company}
                </>
              ) : null}
            </span>
          </span>
        </Link>

        <HeaderBtn label="Audio call" onClick={() => toast("Calling…", "info")}>
          <Phone className="size-3.5" strokeWidth={1.9} />
        </HeaderBtn>
        <HeaderBtn label="Video call" onClick={() => toast("Starting video…", "info")}>
          <Video className="size-3.5" strokeWidth={1.9} />
        </HeaderBtn>

        <div ref={moreRef} className="relative">
          <HeaderBtn
            label="More options"
            active={moreOpen}
            onClick={() => setMoreOpen((v) => !v)}
          >
            <MoreHorizontal className="size-3.5" strokeWidth={1.9} />
          </HeaderBtn>
          {moreOpen && (
            <div
              role="menu"
              className={cn(
                "absolute top-full right-0 z-30 mt-1.5 w-56 overflow-hidden",
                "rounded-[14px] border border-line bg-card/95 py-1.5 shadow-lift backdrop-blur-xl",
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
              <div className="my-1 border-t border-line" />
              <MenuItem
                icon={Search}
                label="Search in chat"
                onClick={() => {
                  setMoreOpen(false);
                  toast("Search in chat — coming soon", "info");
                }}
              />
              <MenuItem
                icon={UserRound}
                label={profileOpen ? "Hide profile" : "View profile"}
                onClick={() => {
                  setMoreOpen(false);
                  setProfileOpen((v) => !v);
                }}
              />
            </div>
          )}
        </div>

        <HeaderBtn
          label="Open in Messages"
          onClick={() => {
            selectConversation(convId);
            closeChatWindow(convId);
            router.push("/messages");
          }}
        >
          <Maximize2 className="size-3.5" />
        </HeaderBtn>
        <HeaderBtn label="Minimize" onClick={() => minimizeChatWindow(convId)}>
          <Minus className="size-3.5" />
        </HeaderBtn>
        <HeaderBtn label="Close chat" onClick={() => closeChatWindow(convId)}>
          <X className="size-3.5" />
        </HeaderBtn>
      </header>

      {/* Thread + composer — full feature set (not compact) */}
      <div className="relative flex min-h-0 min-w-0 flex-1 flex-col">
        {loading && messages.length === 0 ? (
          <div className="flex flex-1 flex-col items-center justify-center gap-2 text-ink-3">
            <Loader2 className="size-6 animate-spin text-msg" />
            <p className="text-[12px] font-medium">Loading messages…</p>
          </div>
        ) : (
          <ChatThread
            convId={convId}
            messages={messages}
            className="min-h-0 min-w-0 flex-1"
            autoFocusComposer={!!authId}
          />
        )}

        {/* Inline profile sheet (same content as Messages panel) */}
        {profileOpen && (
          <div className="absolute inset-0 z-20 flex flex-col bg-card">
            <ChatProfilePanel
              person={profilePerson}
              online={online}
              conversationId={convId}
              mode="inline"
              onClose={() => setProfileOpen(false)}
            />
          </div>
        )}
      </div>
    </div>
  );
}

function HeaderBtn({
  label,
  children,
  onClick,
  active,
}: {
  label: string;
  children: React.ReactNode;
  onClick?: () => void;
  active?: boolean;
}) {
  return (
    <button
      type="button"
      className={cn(
        "inline-flex size-8 shrink-0 items-center justify-center rounded-[10px] text-ink-2 transition",
        "hover:bg-card-2 hover:text-ink",
        "focus-visible:ring-2 focus-visible:ring-msg/40 focus-visible:outline-none",
        active && "bg-msg/12 text-msg",
      )}
      aria-label={label}
      title={label}
      onClick={onClick}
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
}: {
  icon: typeof Sparkles;
  label: string;
  onClick: () => void;
  tone?: "ai";
}) {
  return (
    <button
      type="button"
      role="menuitem"
      onClick={onClick}
      className="flex w-full items-center gap-2.5 px-3 py-2 text-left text-[12.5px] font-medium transition hover:bg-card-2"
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
