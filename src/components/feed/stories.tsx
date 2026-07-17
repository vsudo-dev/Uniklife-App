"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Plus, X } from "lucide-react";
import { Avatar } from "@/components/ui/avatar";
import { Verified } from "@/components/ui/badge";
import { lockBodyScroll, onKeyWhileOpen } from "@/lib/dom";
import { me, stories, type Person } from "@/lib/mock";
import { openComposer, useStore } from "@/lib/store";
import { cn } from "@/lib/utils";

/* Business Stories — factory tours, launches, wins (business-first). */
export function Stories() {
  const [active, setActive] = useState<number | null>(null);
  const demoData = useStore((s) => s.demoData);

  if (!demoData) return null;

  return (
    <>
      <div className="-mx-3 flex gap-3.5 overflow-x-auto px-3 pb-1 [scrollbar-width:none] sm:-mx-1 sm:px-1 [&::-webkit-scrollbar]:hidden">
        <button
          type="button"
          onClick={() => openComposer("update")}
          className="flex w-[4.25rem] shrink-0 flex-col items-center gap-1.5 rounded-xl focus-visible:ring-2 focus-visible:ring-brand/40 focus-visible:outline-none"
        >
          <span className="relative">
            <Avatar name={me.name} size={56} />
            <span className="absolute -right-0.5 -bottom-0.5 flex size-5 items-center justify-center rounded-full bg-brand text-white ring-2 ring-bg shadow-soft">
              <Plus className="size-3" strokeWidth={2.5} />
            </span>
          </span>
          <span className="w-full truncate text-center text-[11px] font-medium text-ink-2">
            Your story
          </span>
        </button>

        {stories.map((p, i) => (
          <button
            key={p.name}
            type="button"
            onClick={() => setActive(i)}
            className="flex w-[4.25rem] shrink-0 flex-col items-center gap-1.5 rounded-xl focus-visible:ring-2 focus-visible:ring-brand/40 focus-visible:outline-none"
          >
            <span className="rounded-full bg-gradient-to-tr from-market via-events to-ai p-[2.5px] shadow-soft">
              <span className="block rounded-full bg-bg p-[2px]">
                <Avatar name={p.name} size={50} />
              </span>
            </span>
            <span className="w-full truncate text-center text-[11px] font-medium text-ink-2">
              {p.name.split(" ")[0]}
            </span>
          </button>
        ))}
      </div>

      {active !== null && (
        <StoryViewer
          index={active}
          onClose={() => setActive(null)}
          onNext={() =>
            setActive((i) => (i !== null && i < stories.length - 1 ? i + 1 : null))
          }
          onPrev={() => setActive((i) => (i !== null && i > 0 ? i - 1 : i))}
        />
      )}
    </>
  );
}

const STORY_GRADS = [
  "from-sky-600 via-indigo-600 to-purple-700",
  "from-amber-600 via-orange-600 to-rose-700",
  "from-emerald-600 via-teal-600 to-cyan-700",
  "from-violet-600 via-fuchsia-600 to-pink-700",
  "from-blue-600 via-cyan-600 to-teal-700",
  "from-rose-600 via-red-600 to-orange-700",
];

const STORY_CAPTION = [
  "New collection just off the loom 🧵",
  "Live from the shop floor — 5-axis line running.",
  "Fresh harvest in — cold-pressing today.",
  "Packed and ready for the festive rush 📦",
  "Behind the scenes at the Jaipur studio.",
  "On the road — Pune to Delhi NCR overnight.",
];

function StoryViewer({
  index,
  onClose,
  onNext,
  onPrev,
}: {
  index: number;
  onClose: () => void;
  onNext: () => void;
  onPrev: () => void;
}) {
  const person: Person = stories[index];
  /* Stable refs so auto-advance timer isn't reset every parent render. */
  const onNextRef = useRef(onNext);
  const onPrevRef = useRef(onPrev);
  const onCloseRef = useRef(onClose);
  onNextRef.current = onNext;
  onPrevRef.current = onPrev;
  onCloseRef.current = onClose;

  const next = useCallback(() => onNextRef.current(), []);
  const prev = useCallback(() => onPrevRef.current(), []);
  const close = useCallback(() => onCloseRef.current(), []);

  useEffect(() => {
    const timer = window.setTimeout(next, 4000);
    const unlock = lockBodyScroll();
    const offKey = onKeyWhileOpen((e) => {
      if (e.key === "Escape") close();
      if (e.key === "ArrowRight") next();
      if (e.key === "ArrowLeft") prev();
    });
    return () => {
      window.clearTimeout(timer);
      unlock();
      offKey();
    };
  }, [index, next, prev, close]);

  return (
    <div className="animate-overlay fixed inset-0 z-[70] flex items-center justify-center bg-black/85 backdrop-blur-sm">
      <div className="animate-dialog relative aspect-[9/16] max-h-[92dvh] w-full max-w-sm overflow-hidden rounded-2xl shadow-lift">
        <div
          className={cn(
            "absolute inset-0 bg-gradient-to-br",
            STORY_GRADS[index % STORY_GRADS.length],
          )}
        />

        <div className="absolute inset-x-3 top-3 z-10 flex gap-1">
          {stories.map((_, i) => (
            <span key={i} className="h-0.5 flex-1 overflow-hidden rounded-full bg-white/30">
              <span
                className={cn(
                  "block h-full bg-white",
                  i < index && "w-full",
                  i === index && "w-full animate-[grow_4s_linear]",
                  i > index && "w-0",
                )}
              />
            </span>
          ))}
        </div>

        <div className="absolute inset-x-0 top-6 z-10 flex items-center gap-2.5 px-4">
          <Avatar name={person.name} size={34} />
          <div className="min-w-0 flex-1">
            <p className="flex items-center gap-1 text-sm font-bold text-white">
              <span className="truncate">{person.name}</span>
              {person.verified && <Verified className="text-white" />}
            </p>
            <p className="truncate text-[11px] text-white/70">{person.company}</p>
          </div>
          <button
            type="button"
            onClick={close}
            aria-label="Close"
            className="flex size-9 items-center justify-center rounded-full text-white/80 transition hover:bg-white/15 hover:text-white"
          >
            <X className="size-5" />
          </button>
        </div>

        <button type="button" aria-label="Previous" onClick={prev} className="absolute inset-y-0 left-0 z-10 w-1/3" />
        <button type="button" aria-label="Next" onClick={next} className="absolute inset-y-0 right-0 z-10 w-1/3" />

        <p className="absolute inset-x-5 bottom-8 z-10 text-lg leading-snug font-bold text-white drop-shadow-sm">
          {STORY_CAPTION[index % STORY_CAPTION.length]}
        </p>
      </div>
    </div>
  );
}
