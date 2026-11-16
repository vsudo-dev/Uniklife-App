"use client";

import { useRef, useState } from "react";
import { cn } from "@/lib/utils";

/* 6-digit OTP row — auto-focus advance, backspace retreat, full paste support. */
export function OtpRow({ onComplete, invalid }: { onComplete: (code: string) => void; invalid?: boolean }) {
  const [vals, setVals] = useState<string[]>(Array(6).fill(""));
  const refs = useRef<(HTMLInputElement | null)[]>([]);

  function commit(next: string[]) {
    setVals(next);
    if (next.every((v) => v !== "")) onComplete(next.join(""));
  }

  function change(i: number, raw: string) {
    const d = raw.replace(/\D/g, "").slice(-1);
    const next = [...vals];
    next[i] = d;
    commit(next);
    if (d && i < 5) refs.current[i + 1]?.focus();
  }

  function key(i: number, e: React.KeyboardEvent<HTMLInputElement>) {
    if (e.key === "Backspace" && !vals[i] && i > 0) refs.current[i - 1]?.focus();
  }

  function paste(e: React.ClipboardEvent) {
    const digits = e.clipboardData.getData("text").replace(/\D/g, "").slice(0, 6).split("");
    if (!digits.length) return;
    e.preventDefault();
    const next = Array(6).fill("").map((_, i) => digits[i] ?? "");
    commit(next);
    refs.current[Math.min(digits.length, 5)]?.focus();
  }

  return (
    <div
      className="ub-otp-row flex w-full justify-between gap-1.5 sm:gap-2"
      onPaste={paste}
      role="group"
      aria-label="One-time code"
    >
      {vals.map((v, i) => (
        <input
          key={i}
          ref={(el) => {
            refs.current[i] = el;
          }}
          value={v}
          onChange={(e) => change(i, e.target.value)}
          onKeyDown={(e) => key(i, e)}
          inputMode="numeric"
          autoComplete={i === 0 ? "one-time-code" : "off"}
          aria-label={`Digit ${i + 1}`}
          aria-invalid={invalid || undefined}
          className={cn(
            "ub-otp-cell size-11 min-w-0 flex-1 rounded-xl border bg-card text-center text-base font-extrabold outline-none transition sm:size-12 sm:flex-none sm:text-lg",
            "focus-visible:outline-none focus:border-brand/60 focus:shadow-[0_0_0_3px_color-mix(in_srgb,var(--brand)_16%,transparent)]",
            invalid ? "border-danger" : v ? "border-brand bg-brand/5" : "border-line",
          )}
        />
      ))}
    </div>
  );
}
