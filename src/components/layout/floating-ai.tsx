"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { UnikAiMark } from "@/components/ai/unik-ai-mark";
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
      aria-label="Open Unik AI"
      className={cn(
        /* Sit left of the Messenger dock launcher (right-4 / size-14 + gap). */
        "fixed right-[4.75rem] bottom-24 z-40 flex items-center gap-2",
        "ub-action-grad rounded-xl px-3 py-2.5 text-white shadow-soft",
        "transition-colors duration-150",
        "focus-visible:ring-2 focus-visible:ring-brand/50 focus-visible:ring-offset-2 focus-visible:ring-offset-bg focus-visible:outline-none",
        "lg:right-[5.25rem] lg:bottom-6",
      )}
    >
      <UnikAiMark className="size-5" />
      <span className="hidden text-sm font-bold sm:inline">{t("Unik AI")}</span>
    </Link>
  );
}
