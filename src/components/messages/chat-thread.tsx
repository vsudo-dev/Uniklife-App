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
        <div className="mx-auto min-h-full w-full max-w-3xl">
        {messages.length === 0 && !typing ? (
          <div className="flex h-full min-h-[140px] flex-col items-center justify-center px-4 text-center">
            <div className="rounded-2xl border border-line bg-card px-5 py-4">
              <p className="text-sm font-semibold tracking-tight text-ink">
                Send the first message
              </p>
              <p className="mt-1 max-w-[16rem] text-[12px] leading-relaxed text-ink-3">
                Introduce yourself, ask a question, or share something useful.
              </p>
            </div>
          </div>
        ) : (
          <>
            {messages.map((m, i) => {
              /* Consecutive messages from one sender are drawn as a run: tight
                 gap, shared corners. Five replies then read as one turn in the
                 conversation instead of five identical lozenges. */
              const currentDay = messageDayKey(m.createdAt);
              const previousDay = i > 0 ? messageDayKey(messages[i - 1]?.createdAt) : null;
              const nextDay = messageDayKey(messages[i + 1]?.createdAt);
              const prevSame = messages[i - 1]?.from === m.from && previousDay === currentDay;
              const nextSame = messages[i + 1]?.from === m.from && nextDay === currentDay;
              const group = prevSame
                ? nextSame
                  ? "mid"
                  : "last"
                : nextSame
                  ? "first"
                  : "single";
              return (
                <div key={m.id}>
                  {currentDay && currentDay !== previousDay ? (
                    <div className="flex items-center justify-center py-2">
                      <span className="rounded-lg border border-line bg-card px-2.5 py-1 text-[10px] font-semibold text-ink-3">
                        {messageDayLabel(m.createdAt)}
                      </span>
                    </div>
                  ) : null}
                  <div className={cn(prevSame ? "mt-0.5" : "mt-2")}>
                    <MessageBubble m={m} convId={convId} group={group} />
                  </div>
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
      </div>
      <ChatComposer convId={convId} compact={compact} autoFocus={autoFocusComposer} />
    </div>
  );
}

function messageDayKey(value?: string): string | null {
  if (!value) return null;
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return null;
  return `${date.getFullYear()}-${date.getMonth()}-${date.getDate()}`;
}

function messageDayLabel(value?: string): string {
  if (!value) return "";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  const today = new Date();
  const day = new Date(date.getFullYear(), date.getMonth(), date.getDate());
  const nowDay = new Date(today.getFullYear(), today.getMonth(), today.getDate());
  const delta = Math.round((nowDay.getTime() - day.getTime()) / 86_400_000);
  if (delta === 0) return "Today";
  if (delta === 1) return "Yesterday";
  return new Intl.DateTimeFormat(undefined, {
    day: "numeric",
    month: "short",
    year: date.getFullYear() === today.getFullYear() ? undefined : "numeric",
  }).format(date);
}
