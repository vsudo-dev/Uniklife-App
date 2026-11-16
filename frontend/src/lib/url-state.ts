"use client";

/* ---------------------------------------------------------------------------
   View state that survives a refresh.

   The rule this file exists to enforce: if a control changes WHAT YOU ARE
   LOOKING AT, the address bar has to say so. Anything else breaks the two
   things people actually do with a screen — reload it, and send it to someone.

   The bug that prompted it: a lesson page opened on Listen, at lesson 5,
   showed `?watch=1` and nothing else. Reload, and you were back on lesson 1
   watching video. The state was real, visible and completely invisible to the
   URL.

   WHAT BELONGS HERE and what does not is the harder half:

     yes — which lesson, which tab, which mode, which filter, which sort, list
           vs map. Reloading should land you back where you were, and the link
           should carry it.

     no  — form fields, OTP channel, wizard direction, modal open/closed,
           loading/ready/denied status, theme. Putting a half-typed form or a
           status machine in the URL does not help anyone share anything, and
           for the auth screens it would publish how someone signs in.

   Everything writes with replaceState, not pushState: switching a tab should
   not fill the back button with history the user did not ask for. Back still
   moves between states that were LINKED to, because each hook listens for
   popstate.
--------------------------------------------------------------------------- */

import { useCallback, useEffect } from "react";

/** Read one query parameter. Null on the server and when absent. */
export function readUrlParam(key: string): string | null {
  if (typeof window === "undefined") return null;
  return new URLSearchParams(window.location.search).get(key);
}

/**
 * Write one query parameter, leaving every other one alone.
 *
 * That last part is the point. The hand-rolled version of this in the business
 * directory rebuilt the whole URL as `/directory?view=map`, so switching to the
 * map silently dropped the category and search the visitor had already chosen.
 *
 * Passing `value === defaultValue` (or null) removes the parameter, so merely
 * opening a screen never rewrites its address.
 */
export function writeUrlParam(key: string, value: string | null, defaultValue?: string): void {
  if (typeof window === "undefined") return;
  const url = new URL(window.location.href);
  if (value == null || value === "" || value === defaultValue) url.searchParams.delete(key);
  else url.searchParams.set(key, value);
  window.history.replaceState(null, "", url.toString());
}

/**
 * One of a known set of values, in the URL.
 *
 * Used for tabs, modes, filters and sorts — anything whose options are fixed
 * and known when the screen mounts.
 *
 * Reads on mount rather than in a `useState` initialiser: these screens are
 * server-rendered, and seeding state from `window` during render is the classic
 * hydration mismatch. Unknown values are ignored rather than applied, so an
 * edited or stale URL cannot select a view that does not exist.
 */
export function useUrlChoice(
  key: string | undefined,
  ids: readonly string[],
  defaultId: string | undefined,
  apply: (id: string) => void,
) {
  const idsKey = ids.join(",");

  useEffect(() => {
    if (!key) return;
    const fromUrl = readUrlParam(key);
    if (fromUrl && ids.includes(fromUrl)) apply(fromUrl);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, idsKey]);

  /* Back/forward should move between views that were linked to. */
  useEffect(() => {
    if (!key || typeof window === "undefined") return;
    const onPop = () => {
      const fromUrl = readUrlParam(key);
      if (fromUrl && ids.includes(fromUrl)) apply(fromUrl);
      else if (!fromUrl && defaultId) apply(defaultId);
    };
    window.addEventListener("popstate", onPop);
    return () => window.removeEventListener("popstate", onPop);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, idsKey, defaultId]);

  return useCallback(
    (id: string) => writeUrlParam(key ?? "", id, defaultId),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [key, defaultId],
  );
}

/**
 * A value whose valid set is NOT known at mount — a lesson id, a record id.
 *
 * `useUrlChoice` cannot serve this: on a course page the lesson ids arrive with
 * the curriculum, several hundred milliseconds after the component mounts, so
 * there is nothing to validate against when the URL is first read. This hook
 * hands the caller the raw value instead and lets it decide, once the data is
 * there, whether the value still names something real.
 *
 * `apply` is called on mount and on popstate, with null when the parameter is
 * absent — so back out of a deep link returns to the default view rather than
 * leaving the last one on screen.
 */
export function useUrlParam(key: string, apply: (value: string | null) => void) {
  useEffect(() => {
    apply(readUrlParam(key));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);

  useEffect(() => {
    if (typeof window === "undefined") return;
    const onPop = () => apply(readUrlParam(key));
    window.addEventListener("popstate", onPop);
    return () => window.removeEventListener("popstate", onPop);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);

  return useCallback((value: string | null) => writeUrlParam(key, value), [key]);
}
