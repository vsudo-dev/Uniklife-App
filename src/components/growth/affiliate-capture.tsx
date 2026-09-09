"use client";

/**
 * Catch `?ref=` wherever it lands.
 *
 * WHY THIS EXISTS AT ALL
 *
 * Affiliate links point at real pages — a plan on `/pricing`, a course, an
 * event — and until now only `/signup` read the code out of the URL. Every
 * other landing silently dropped it, which meant a partner could send someone
 * to the exact page they were selling and earn nothing when that person bought.
 * The link worked; the attribution did not, and nothing said so.
 *
 * Mounted once in the root layout so it covers every route, including the
 * public marketing pages a shared link is most likely to hit first.
 *
 * WHAT IT DOES NOT DO
 *
 * It records a click and remembers the code. It cannot credit anything: the
 * function it calls is allowed to write one thin click row and nothing else,
 * and the actual attribution is re-checked server-side at checkout against a
 * live partner and an approved enrolment. So a forged or stale `?ref=` in a URL
 * costs nothing and grants nothing.
 *
 * Suspense-wrapped because `useSearchParams` opts a route into client-side
 * rendering otherwise, and this is mounted above every page in the app.
 */

import { Suspense, useEffect } from "react";
import { usePathname, useSearchParams } from "next/navigation";

import { captureAffiliateFromUrl } from "@/lib/affiliates";

function Capture() {
  const search = useSearchParams();
  const pathname = usePathname();

  useEffect(() => {
    if (!search) return;
    /* Fire and forget. A referral that fails to record must never be visible
       to the reader, who came here for the page. */
    captureAffiliateFromUrl(new URLSearchParams(search.toString()), pathname ?? undefined);
  }, [search, pathname]);

  return null;
}

export function AffiliateCapture() {
  return (
    <Suspense fallback={null}>
      <Capture />
    </Suspense>
  );
}
