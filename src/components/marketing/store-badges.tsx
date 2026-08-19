/**
 * Play Store and App Store badges — "launching soon".
 *
 * Drawn as inline SVG rather than using Google's and Apple's official badge
 * artwork on purpose. Both companies restrict their badges to apps that are
 * actually live and listed, and this is a coming-soon state — using the real
 * assets to advertise a store listing that does not exist yet is both a
 * trademark problem and a promise the page cannot keep.
 *
 * So these are clearly our own marks: the platform is named, the state is
 * stated, and nothing pretends to be a link to a listing. They are `span`s and
 * not links for the same reason — a badge that looks tappable and goes nowhere
 * is worse than one that plainly says "soon".
 *
 * Android ships today, iOS does not, and the badges say exactly that rather
 * than blurring both into "coming soon".
 */

function AppleMark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="currentColor" className={className} aria-hidden>
      <path d="M16.36 12.78c.02-2.4 1.96-3.55 2.05-3.6-1.12-1.63-2.86-1.86-3.48-1.88-1.48-.15-2.89.87-3.64.87-.75 0-1.91-.85-3.14-.83-1.61.02-3.1.94-3.93 2.38-1.68 2.9-.43 7.2 1.2 9.55.8 1.15 1.75 2.44 3 2.4 1.21-.05 1.66-.78 3.12-.78 1.46 0 1.87.78 3.14.75 1.3-.02 2.12-1.17 2.91-2.33.92-1.33 1.3-2.62 1.32-2.69-.03-.01-2.53-.97-2.55-3.84zM14.2 5.6c.66-.8 1.11-1.92.99-3.03-.95.04-2.11.64-2.8 1.44-.61.7-1.15 1.84-1.01 2.92 1.07.08 2.16-.54 2.82-1.33z" />
    </svg>
  );
}

function PlayMark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={className} aria-hidden>
      <path d="M3.6 2.4c-.3.3-.5.8-.5 1.4v16.4c0 .6.2 1.1.5 1.4l.1.1 9.2-9.2v-.2L3.7 2.3l-.1.1z" fill="#34d399" />
      <path d="m16 15.3-3.1-3.1v-.2L16 8.9l.1.1 3.6 2.1c1 .6 1 1.6 0 2.2L16.1 15.2l-.1.1z" fill="#fbbf24" />
      <path d="M16.1 15.2 12.9 12l-9.3 9.3c.3.4.9.4 1.5.1l11-6.2z" fill="#f87171" />
      <path d="M16.1 8.8 5.1 2.6C4.5 2.3 3.9 2.3 3.6 2.7L12.9 12l3.2-3.2z" fill="#60a5fa" />
    </svg>
  );
}

function Badge({
  mark,
  line1,
  line2,
  live,
}: {
  mark: React.ReactNode;
  line1: string;
  line2: string;
  live?: boolean;
}) {
  return (
    /* Ink on white, not white on glass: these badges were built for the dark
       showcase panel and turned invisible when it went light — the platform
       names were literally unreadable in the screenshot that reported this. */
    <span className="inline-flex items-center gap-2.5 rounded-[13px] border border-slate-200 bg-white px-3.5 py-2.5 shadow-[0_4px_14px_-8px_rgba(15,23,42,.25)]">
      <span className="shrink-0 text-slate-900">{mark}</span>
      <span className="min-w-0 leading-tight">
        <span className="block text-[9.5px] font-semibold tracking-[0.08em] text-slate-500 uppercase">
          {line1}
        </span>
        <span className="block text-[13.5px] font-bold text-slate-900">{line2}</span>
      </span>
      <span
        className={
          live
            ? "ml-1 shrink-0 rounded-full bg-emerald-600/10 px-2 py-0.5 text-[9.5px] font-bold text-emerald-700"
            : "ml-1 shrink-0 rounded-full bg-amber-500/10 px-2 py-0.5 text-[9.5px] font-bold text-amber-700"
        }
      >
        {live ? "Live" : "Soon"}
      </span>
    </span>
  );
}

export function StoreBadges() {
  return (
    <div className="flex flex-wrap items-center gap-2.5">
      <Badge
        mark={<PlayMark className="size-6" />}
        line1="Android"
        line2="Google Play"
        live
      />
      <Badge
        mark={<AppleMark className="size-6" />}
        line1="iPhone & iPad"
        line2="App Store"
      />
    </div>
  );
}
