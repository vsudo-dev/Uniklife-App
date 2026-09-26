"use client";

import { useEffect, useState } from "react";

/* Animates a plain integer counting up; passes through values with suffixes
   (e.g. "3.9k") unchanged and respects the Reduce Motion system setting. */
function parseNumeric(v: string): number | null {
  return /^[0-9,]+$/.test(v) ? parseInt(v.replace(/,/g, ""), 10) : null;
}

export function CountUp({ value, duration = 750 }: { value: string; duration?: number }) {
  const target = parseNumeric(value);
  const [display, setDisplay] = useState(target ?? 0);

  useEffect(() => {
    if (target === null) return;
    const reduce = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    if (reduce) {
      setDisplay(target);
      return;
    }
    let raf = 0;
    let start = 0;
    setDisplay(0);
    const step = (ts: number) => {
      if (!start) start = ts;
      const p = Math.min(1, (ts - start) / duration);
      const eased = 1 - Math.pow(1 - p, 3); // ease-out cubic
      setDisplay(Math.round(target * eased));
      if (p < 1) raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [target, duration]);

  if (target === null) return <>{value}</>;
  return <>{display.toLocaleString("en-IN")}</>;
}
