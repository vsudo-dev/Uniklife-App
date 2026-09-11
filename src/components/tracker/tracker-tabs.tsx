"use client";

/* The tracker's own tab row: Today, Program, Board. Plain inline styles on
   the app theme so it works outside the tracker's CSS scope. */

import Link from "next/link";
import { usePathname } from "next/navigation";

const TABS = [
  { href: "/habits", label: "Today" },
  { href: "/progress", label: "Program" },
  { href: "/board", label: "Ranks" },
];

export function TrackerTabs() {
  const pathname = usePathname();
  return (
    <nav aria-label="Tracker sections" style={{ display: "flex", gap: 4, borderBottom: "1px solid var(--color-line)", marginBottom: 16 }}>
      {TABS.map((t) => {
        const on = pathname === t.href;
        return (
          <Link
            key={t.href}
            href={t.href}
            aria-current={on ? "page" : undefined}
            style={{
              padding: "8px 12px",
              fontSize: 14,
              fontWeight: 500,
              color: on ? "var(--color-brand)" : "var(--color-ink-3)",
              borderBottom: on ? "2px solid var(--color-brand)" : "2px solid transparent",
              marginBottom: -1,
              textDecoration: "none",
            }}
          >
            {t.label}
          </Link>
        );
      })}
    </nav>
  );
}
