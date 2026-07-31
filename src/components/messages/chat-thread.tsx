"use client";

import { useEffect, useRef } from "react";
import { MessageBubble } from "@/components/messages/message-bubble";
import { ChatComposer } from "@/components/messages/chat-composer";
import { TypingBubble } from "@/components/messages/typing-dots";
import type { ChatMessage } from "@/lib/mock";
import { useStore } from "@/lib/store";
import { cn } from "@/lib/utils";

type Props = {
  convId: string;
  messages: ChatMessage[];
  compact?: boolean;
  className?: string;
  autoFocusComposer?: boolean;
};

export function ChatThread({ convId, messages, compact, className, autoFocusComposer }: Props) {
  const scrollRef = useRef<HTMLDivElement>(null);
  const typing = useStore((s) => !!s.conv[convId]?.typing);

  useEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    el.scrollTo({ top: el.scrollHeight, behavior: "auto" });
    /* `typing` is in here so the indicator scrolls itself into view — it is
       the newest thing in the thread while it runs. */
  }, [messages.length, convId, messages[messages.length - 1]?.id, typing]);

  return (
    <div className={cn("flex min-h-0 flex-1 flex-col", className)}>
      <div
        ref={scrollRef}
        className={cn(
          /* No space-y here — runs set their own gap so a cluster can close up. */
          "min-h-0 flex-1 overflow-y-auto scrollbar-thin",
          /* Soft wash — no busy multi-stop gradient chrome */
          compact
            ? "bg-bg/25 px-3 py-3"
            : "bg-bg/40 px-3 py-4 sm:px-5 dark:bg-bg/60",
        )}
      >
        {messages.length === 0 && !typing ? (
          <div className="flex h-full min-h-[140px] flex-col items-center justify-center px-4 text-center">
            <div className="rounded-2xl bg-card-2/80 px-5 py-4">
              <p className="text-sm font-semibold tracking-tight text-ink">
                Start the conversation
              </p>
              <p className="mt-1 max-w-[16rem] text-[12px] leading-relaxed text-ink-3">
                Send a message, share a product, quote or meeting invite.
              </p>
            </div>
          </div>
        ) : (
          <>
            <div className="flex items-center justify-center py-1">
              <span className="rounded-full bg-card-2/90 px-3 py-1 text-[10px] font-semibold tracking-wide text-ink-3 uppercase">
                Today
              </span>
            </div>
            {messages.map((m, i) => {
              /* Consecutive messages from one sender are drawn as a run: tight
                 gap, shared corners. Five replies then read as one turn in the
                 conversation instead of five identical lozenges. */
              const prevSame = messages[i - 1]?.from === m.from;
              const nextSame = messages[i + 1]?.from === m.from;
              const group = prevSame
                ? nextSame
                  ? "mid"
                  : "last"
                : nextSame
                  ? "first"
                  : "single";
              return (
                <div key={m.id} className={cn(prevSame ? "mt-0.5" : "mt-2")}>
                  <MessageBubble m={m} convId={convId} group={group} />
                </div>
              );
            })}
            {typing ? (
              <div className="mt-2">
                <TypingBubble />
              </div>
            ) : null}
          </>
        )}
      </div>
      <ChatComposer convId={convId} compact={compact} autoFocus={autoFocusComposer} />
    </div>
  );
}
