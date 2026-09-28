/* Light, server-rendered placeholders for the top-nav destinations' loading.tsx.
   Deliberately few nodes: they exist to swap in the instant a tab is clicked so
   the old page never sits on screen looking frozen, not to mimic each layout. */

const bar = "animate-pulse rounded bg-card-2";

/** Header strip + chip row + card grid — Learning, Events, Directory. */
export function GridRouteSkeleton({ label }: { label: string }) {
  return (
    <div className="w-full space-y-4" aria-busy="true" aria-label={`Loading ${label}`}>
      <div className="card flex items-center gap-3 p-3">
        <div className="size-9 animate-pulse rounded-xl bg-card-2" />
        <div className={`h-3.5 w-40 ${bar}`} />
      </div>
      <div className="flex gap-2 overflow-hidden">
        {Array.from({ length: 5 }).map((_, i) => (
          <div key={i} className="h-8 w-24 shrink-0 animate-pulse rounded-full bg-card-2" />
        ))}
      </div>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {Array.from({ length: 6 }).map((_, i) => (
          <div key={i} className="card space-y-3 p-3">
            <div className="aspect-[16/9] animate-pulse rounded-xl bg-card-2" />
            <div className={`h-3 w-3/4 ${bar}`} />
            <div className={`h-2.5 w-1/2 ${bar}`} />
          </div>
        ))}
      </div>
    </div>
  );
}

/** List rail + message pane — Channels, Unik AI (full-bleed chat surfaces). */
export function ChatRouteSkeleton({ label, rail = true }: { label: string; rail?: boolean }) {
  return (
    <div className="flex h-[calc(100dvh-5rem)] w-full" aria-busy="true" aria-label={`Loading ${label}`}>
      {rail ? (
        <div className="hidden w-80 shrink-0 space-y-3 border-r border-line p-3 md:block">
          <div className="h-9 animate-pulse rounded-xl bg-card-2" />
          {Array.from({ length: 7 }).map((_, i) => (
            <div key={i} className="flex items-center gap-3">
              <div className="size-10 shrink-0 animate-pulse rounded-full bg-card-2" />
              <div className="min-w-0 flex-1 space-y-2">
                <div className={`h-3 w-2/3 ${bar}`} />
                <div className={`h-2.5 w-1/2 ${bar}`} />
              </div>
            </div>
          ))}
        </div>
      ) : null}
      <div className="flex min-w-0 flex-1 flex-col gap-4 p-4">
        <div className={`h-4 w-48 ${bar}`} />
        <div className="flex-1 space-y-3">
          <div className="h-12 w-2/3 animate-pulse rounded-2xl bg-card-2" />
          <div className="ml-auto h-10 w-1/2 animate-pulse rounded-2xl bg-card-2" />
          <div className="h-16 w-3/5 animate-pulse rounded-2xl bg-card-2" />
        </div>
        <div className="h-12 animate-pulse rounded-2xl bg-card-2" />
      </div>
    </div>
  );
}
