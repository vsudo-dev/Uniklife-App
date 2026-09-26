/**
 * Loading placeholders.
 *
 * WHY THIS EXISTS. Before the session and the first data payload resolve, the
 * marketplace and directory rendered a fully-formed page saying "0 products"
 * and "No businesses found", beside whatever identity the chrome defaults to.
 * For a second or two, a business owner on a slow connection is looking at a
 * confident, complete-looking screen telling them their listings are gone and
 * they may be signed in as somebody else.
 *
 * That is not a cosmetic problem. "My listings disappeared" and "I am in the
 * wrong account" are the two most alarming things this product can say to an
 * MSME owner, and it was saying both, incorrectly, on every cold load.
 *
 * A skeleton makes the honest claim instead: something is coming, we do not
 * know what yet. It asserts nothing about how many, or whose.
 *
 * Deliberately not a spinner. A spinner says "wait" and nothing else; a
 * skeleton also says what shape is arriving, so the layout does not jump when
 * it lands.
 */

import { cn } from "@/lib/utils";

export function Skeleton({ className }: { className?: string }) {
  return (
    <div
      aria-hidden
      className={cn("animate-pulse rounded-md bg-card-2", className)}
    />
  );
}

/**
 * A card-shaped placeholder, matching the real cards closely enough that
 * nothing shifts when data replaces it.
 */
export function SkeletonCard() {
  return (
    <div className="card flex h-full flex-col p-4">
      <div className="flex items-start gap-3">
        <Skeleton className="size-12 shrink-0 rounded-xl" />
        <div className="min-w-0 flex-1 space-y-2">
          <Skeleton className="h-3.5 w-2/3" />
          <Skeleton className="h-3 w-1/2" />
        </div>
      </div>
      <div className="mt-3 flex gap-1.5">
        <Skeleton className="h-6 w-24 rounded-lg" />
        <Skeleton className="h-6 w-20 rounded-lg" />
      </div>
      <div className="mt-3 space-y-1.5">
        <Skeleton className="h-3 w-full" />
        <Skeleton className="h-3 w-4/5" />
      </div>
      <div className="mt-auto flex gap-2 pt-3.5">
        <Skeleton className="h-9 flex-1 rounded-xl" />
        <Skeleton className="h-9 flex-1 rounded-xl" />
      </div>
    </div>
  );
}

/**
 * A grid of them.
 *
 * `count` defaults to 4 rather than filling the viewport: enough to read as
 * "a list is coming", few enough that a fast connection does not flash a wall
 * of grey on its way to two real results.
 */
export function SkeletonGrid({
  count = 4,
  className,
}: {
  count?: number;
  className?: string;
}) {
  return (
    <div
      className={cn("grid auto-rows-fr gap-3.5 sm:grid-cols-2", className)}
      aria-busy="true"
      aria-label="Loading"
    >
      {Array.from({ length: count }, (_, i) => (
        <SkeletonCard key={i} />
      ))}
    </div>
  );
}
