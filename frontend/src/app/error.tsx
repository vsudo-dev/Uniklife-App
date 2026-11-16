"use client";

import Link from "next/link";
import { useEffect } from "react";

/**
 * The route-level error boundary.
 *
 * There was none anywhere in the tree until the 2026-09-22 production-readiness
 * pass, so any exception thrown while rendering a page took out the whole
 * route with Next's default screen — which in a production build says
 * "Application error: a client-side exception has occurred" and nothing else.
 *
 * WHAT THIS DELIBERATELY DOES NOT SHOW. `error.message` is not rendered. A
 * thrown Postgres or Supabase error carries table names, column names and
 * sometimes the offending value, and this boundary catches those as readily as
 * it catches a null dereference. The digest is shown instead: it is the one
 * thing support can use to find the matching server log, and it reveals
 * nothing on its own.
 */
export default function RouteError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    // The browser console is the only sink wired up today; Cloudflare
    // observability already captures the server side. If an error reporter is
    // ever added, this is the call site.
    console.error("[uniklife] route error", error);
  }, [error]);

  return (
    <main className="flex min-h-[70dvh] items-center justify-center px-5 py-16">
      <div className="w-full max-w-md text-center">
        <p className="text-[13px] font-semibold uppercase tracking-[0.14em] text-ink-3">
          Something went wrong
        </p>
        <h1 className="mt-3 text-[26px] font-extrabold tracking-tight text-ink">
          This page didn&rsquo;t load
        </h1>
        <p className="mt-3 text-[15px] leading-relaxed text-ink-2">
          The problem is on our side, not yours. Trying again usually works — if
          it doesn&rsquo;t, the rest of Uniklife is still fine.
        </p>

        <div className="mt-7 flex flex-wrap justify-center gap-2.5">
          <button
            type="button"
            onClick={reset}
            className="inline-flex min-h-11 items-center rounded-[14px] bg-brand px-5 text-[14px] font-semibold text-white transition hover:brightness-110"
          >
            Try again
          </button>
          <Link
            href="/home"
            className="inline-flex min-h-11 items-center rounded-[14px] border border-line px-5 text-[14px] font-semibold text-ink transition hover:bg-card-2"
          >
            Back to home
          </Link>
        </div>

        {error.digest ? (
          <p className="mt-7 text-[12px] text-ink-3">
            Reference for support:{" "}
            <span className="font-mono text-ink-2">{error.digest}</span>
          </p>
        ) : null}
      </div>
    </main>
  );
}
