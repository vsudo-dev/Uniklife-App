/* Instant route shell — paints on click while the next page chunk loads.
   Keeps the chrome feeling "already there" like X / Instagram. */
export default function AppLoading() {
  return (
    <div className="mx-auto w-full max-w-2xl space-y-4" aria-busy="true" aria-label="Loading">
      <div className="flex gap-3 overflow-hidden">
        {Array.from({ length: 6 }).map((_, i) => (
          <div key={i} className="flex w-16 shrink-0 flex-col items-center gap-2">
            <div className="size-14 animate-pulse rounded-full bg-card-2" />
            <div className="h-2 w-12 animate-pulse rounded bg-card-2" />
          </div>
        ))}
      </div>
      <div className="card space-y-3 p-4">
        <div className="flex items-center gap-3">
          <div className="size-10 animate-pulse rounded-full bg-card-2" />
          <div className="h-10 flex-1 animate-pulse rounded-xl bg-card-2" />
        </div>
        <div className="flex gap-2">
          {Array.from({ length: 4 }).map((_, i) => (
            <div key={i} className="h-8 flex-1 animate-pulse rounded-lg bg-card-2" />
          ))}
        </div>
      </div>
      <div className="flex gap-2">
        {Array.from({ length: 5 }).map((_, i) => (
          <div key={i} className="h-8 w-20 animate-pulse rounded-full bg-card-2" />
        ))}
      </div>
      {Array.from({ length: 3 }).map((_, i) => (
        <div key={i} className="card space-y-3 p-4">
          <div className="flex items-center gap-3">
            <div className="size-11 animate-pulse rounded-full bg-card-2" />
            <div className="min-w-0 flex-1 space-y-2">
              <div className="h-3 w-1/3 animate-pulse rounded bg-card-2" />
              <div className="h-2.5 w-1/2 animate-pulse rounded bg-card-2" />
            </div>
          </div>
          <div className="space-y-2">
            <div className="h-3 w-full animate-pulse rounded bg-card-2" />
            <div className="h-3 w-5/6 animate-pulse rounded bg-card-2" />
            <div className="h-3 w-2/3 animate-pulse rounded bg-card-2" />
          </div>
          <div className="h-40 animate-pulse rounded-xl bg-card-2" />
        </div>
      ))}
    </div>
  );
}
