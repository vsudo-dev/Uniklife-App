"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Sparkles } from "lucide-react";
import { useT } from "@/components/i18n/use-t";
import { cn } from "@/lib/utils";

/* Persistent, always-available AI — integrated, not a separate "Ask AI".
   Sits above the bottom nav on mobile; hidden on the AI page itself. */
export function FloatingAI() {
  const pathname = usePathname();
  const t = useT();
  if (pathname === "/ai" || pathname.startsWith("/messages")) return null;

  return (
    <Link
      href="/ai"
      aria-label="Grow my business with Unik AI"
      className={cn(
        /* Sit left of the Messenger dock launcher (right-4 / size-14 + gap). */
        "fixed right-[4.75rem] bottom-24 z-40 flex items-center gap-2",
        /**
         * The action colour, like every other primary action, and the plain
         * floating shadow.
         *
         * This ran the Create gradient backwards — `from-ai to-brand` against
         * Create's `from-brand … to-ai` — so the same two colours came out
         * purple here and blue there, and a review counted them as two
         * different primary actions. Both point at `.ub-action-grad` now.
         *
         * The brand-tinted hover glow went with it: a coloured shadow on a
         * floating element is a second elevation system, which is the other
         * thing that review flagged.
         */
        "ub-action-grad rounded-full px-4 py-3 text-white shadow-lift",
        "transition-all duration-150 hover:brightness-110 active:scale-95",
        "focus-visible:ring-2 focus-visible:ring-brand/50 focus-visible:ring-offset-2 focus-visible:ring-offset-bg focus-visible:outline-none",
        "lg:right-[5.25rem] lg:bottom-6",
      )}
    >
      <Sparkles className="size-5" strokeWidth={2} />
      <span className="hidden text-sm font-bold sm:inline">{t("Grow my business")}</span>
    </Link>
  );
}
