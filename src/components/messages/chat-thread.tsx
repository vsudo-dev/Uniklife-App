"use client";

import { useEffect, useRef } from "react";
import { MessageBubble } from "@/components/messages/message-bubble";
import { ChatComposer } from "@/components/messages/chat-composer";
import type { ChatMessage } from "@/lib/mock";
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

  useEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    el.scrollTo({ top: el.scrollHeight, behavior: "auto" });
  }, [messages.length, convId, messages[messages.length - 1]?.id]);

  return (
    <div className={cn("flex min-h-0 flex-1 flex-col", className)}>
      <div
        ref={scrollRef}
        className={cn(
          "min-h-0 flex-1 space-y-3 overflow-y-auto scrollbar-thin",
          compact
            ? "bg-bg/30 px-3 py-3"
            : "bg-gradient-to-b from-bg/50 via-card to-card-2/20 px-3 py-4 sm:px-5",
        )}
      >
        {messages.length === 0 ? (
          <div className="flex h-full min-h-[140px] flex-col items-center justify-center px-4 text-center">
            <div className="rounded-[16px] border border-line bg-card/80 px-5 py-4 shadow-soft">
              <p className="text-sm font-semibold tracking-tight text-ink">Start the conversation</p>
              <p className="mt-1 max-w-[16rem] text-[12px] leading-relaxed text-ink-3">
                Send a message, share a product, quote or meeting invite.
              </p>
            </div>
          </div>
        ) : (
          <>
            <div className="flex items-center justify-center py-1">
              <span className="rounded-full border border-line bg-card/80 px-3 py-1 text-[10px] font-semibold tracking-wide text-ink-3 uppercase shadow-soft">
                Today
              </span>
            </div>
            {messages.map((m) => (
              <MessageBubble key={m.id} m={m} convId={convId} />
            ))}
          </>
        )}
      </div>
      <ChatComposer convId={convId} compact={compact} autoFocus={autoFocusComposer} />
    </div>
  );
}
