"use client";

import { useEffect } from "react";
import { openComposer, openPalette } from "@/lib/store";
import { flipTheme } from "@/lib/theme";
import { useNav } from "./nav-progress";

/* Global keyboard shortcuts (App Shell doc). Single-letter keys are ignored
   while typing in a field so they never hijack input. */
export function KeyboardShortcuts() {
  const { go } = useNav();

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const k = e.key.toLowerCase();

      // ⌘K / Ctrl+K opens the command palette (works even inside fields).
      if (e.ctrlKey || e.metaKey) {
        if (k === "k") {
          e.preventDefault();
          openPalette();
        }
        return;
      }
      if (e.altKey) return;

      const el = e.target as HTMLElement | null;
      const tag = el?.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT" || el?.isContentEditable) {
        return;
      }

      switch (k) {
        case "n":
          e.preventDefault();
          if (e.shiftKey) go("/notifications");
          else openComposer("update");
          break;
        case "m":
          e.preventDefault();
          go("/messages");
          break;
        case "h":
          e.preventDefault();
          go("/home");
          break;
        case "p":
          e.preventDefault();
          go("/profile");
          break;
        case "a":
          e.preventDefault();
          go("/ai");
          break;
        case "t":
          if (e.shiftKey) {
            e.preventDefault();
            flipTheme();
          }
          break;
      }
    };

    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [go]);

  return null;
}
