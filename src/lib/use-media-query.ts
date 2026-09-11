"use client";

import { useEffect, useState } from "react";

/**
 * A CSS breakpoint, readable from React.
 *
 * Written for one job: the community page has to know whether the right rail is
 * on screen, because when it is, the rail carries the chat and a Chat TAB would
 * be the same conversation twice. CSS alone cannot answer that — the tab is an
 * ITEM IN AN ARRAY, not an element to hide, and rendering it hidden would still
 * let a `?tab=chat` URL select a panel nobody can see.
 *
 * STARTS false, ALWAYS. The server has no viewport, so any other default would
 * render one tree on the server and a different one on the client — the classic
 * hydration mismatch. The first effect after mount corrects it, which is one
 * frame later and invisible.
 */
export function useMediaQuery(query: string): boolean {
  const [matches, setMatches] = useState(false);

  useEffect(() => {
    if (typeof window === "undefined" || !window.matchMedia) return;
    const mq = window.matchMedia(query);
    setMatches(mq.matches);
    const onChange = (e: MediaQueryListEvent) => setMatches(e.matches);
    mq.addEventListener("change", onChange);
    return () => mq.removeEventListener("change", onChange);
  }, [query]);

  return matches;
}

/**
 * The width at which the right rail appears.
 *
 * The same 1120 as `right-rail.tsx`'s `min-[1120px]:block`. Named here so the
 * two cannot drift: if the rail's breakpoint moves and this does not, a
 * community page gets either two chats or none.
 */
export const RAIL_VISIBLE_QUERY = "(min-width: 1120px)";
