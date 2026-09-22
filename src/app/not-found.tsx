import type { Metadata } from "next";
import Link from "next/link";

/**
 * The 404.
 *
 * There was no `not-found.tsx` anywhere in the tree until the 2026-09-22
 * production-readiness pass, so every mistyped URL, every expired share link
 * and every deleted post fell through to Next's built-in page — unstyled,
 * unbranded, and with no way back into the app. On a platform whose links get
 * forwarded around WhatsApp that is the page a fair number of first-time
 * visitors see first.
 *
 * Deliberately server-rendered with no data fetching: a not-found page that
 * needs the database is a not-found page that can also 500.
 */
export const metadata: Metadata = {
  title: "Page not found",
  description: "This page does not exist or has been moved.",
  robots: { index: false, follow: false },
};

/** Where a lost visitor can plausibly want to go, signed in or not. */
const EXITS: { href: string; label: string }[] = [
  { href: "/home", label: "Home feed" },
  { href: "/explore", label: "Explore" },
  { href: "/directory", label: "Business directory" },
  { href: "/events", label: "Events" },
  { href: "/learning", label: "Learning" },
];

export default function NotFound() {
  return (
    <main className="flex min-h-[100dvh] items-center justify-center px-5 py-16">
      <div className="w-full max-w-md text-center">
        <p className="text-[13px] font-semibold uppercase tracking-[0.14em] text-ink-3">
          Error 404
        </p>
        <h1 className="mt-3 text-[28px] font-extrabold tracking-tight text-ink">
          We can&rsquo;t find that page
        </h1>
        <p className="mt-3 text-[15px] leading-relaxed text-ink-2">
          The link may be mistyped, or the post, business or event it pointed at
          may have been removed by its owner.
        </p>

        <div className="mt-7 flex flex-wrap justify-center gap-2.5">
          <Link
            href="/home"
            className="inline-flex min-h-11 items-center rounded-[14px] bg-brand px-5 text-[14px] font-semibold text-white transition hover:brightness-110"
          >
            Go to Uniklife
          </Link>
          <Link
            href="/content/help/getting-started"
            className="inline-flex min-h-11 items-center rounded-[14px] border border-line px-5 text-[14px] font-semibold text-ink transition hover:bg-card-2"
          >
            Help Center
          </Link>
        </div>

        <nav aria-label="Other places to go" className="mt-8 border-t border-line pt-6">
          <ul className="flex flex-wrap justify-center gap-x-5 gap-y-2">
            {EXITS.map((e) => (
              <li key={e.href}>
                <Link
                  href={e.href}
                  className="text-[13.5px] font-medium text-ink-2 underline-offset-4 transition hover:text-brand hover:underline"
                >
                  {e.label}
                </Link>
              </li>
            ))}
          </ul>
        </nav>
      </div>
    </main>
  );
}
