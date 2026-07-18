import Link from "next/link";
import { Logo } from "@/components/layout/logo";
import { cn } from "@/lib/utils";

/**
 * Shared auth card
 * · Phone / PWA: elevated “sheet” card (rounded-3xl, soft ring, denser type)
 * · Desktop: flat form column (no card chrome)
 */
export function AuthCard({
  title,
  sub,
  eyebrow,
  children,
  className,
  headerExtra,
  /** Rendered inside a Modal/sheet (e.g. in-app personalization) — drop the
      page chrome and the login Logo since the container supplies them. */
  embedded = false,
}: {
  title: string;
  sub?: string;
  eyebrow?: string;
  children: React.ReactNode;
  className?: string;
  headerExtra?: React.ReactNode;
  embedded?: boolean;
}) {
  return (
    <div
      className={cn(
        embedded
          ? "relative flex min-h-0 flex-1 flex-col"
          : cn(
              /* Mobile / tablet sheet */
              "ub-auth-card relative flex min-h-0 flex-1 flex-col",
              "rounded-[28px] border border-line/80 bg-card/95 p-5 shadow-lift backdrop-blur-xl",
              "ring-1 ring-black/[0.03] dark:ring-white/[0.06]",
              "sm:rounded-[32px] sm:p-7",
              /* Desktop: dissolve into column */
              "lg:flex-none lg:rounded-none lg:border-0 lg:bg-transparent lg:p-0 lg:shadow-none lg:ring-0 lg:backdrop-blur-none",
            ),
        className,
      )}
    >
      {!embedded && (
        <Link
          href="/login"
          className="mb-6 hidden rounded-xl transition hover:opacity-90 focus-visible:ring-2 focus-visible:ring-brand/40 focus-visible:outline-none lg:inline-flex"
          aria-label="Unikbiz"
        >
          <Logo size={36} />
        </Link>
      )}

      {/* Embedded sheet already has sticky hero chrome — compact step title only */}
      <header
        className={cn(
          "ub-auth-card-head shrink-0",
          embedded && "ub-auth-card-head--embedded",
        )}
      >
        {eyebrow && !embedded ? (
          <p className="mb-2 text-[11px] font-bold tracking-[0.06em] text-brand uppercase">
            {eyebrow}
          </p>
        ) : null}

        <h1
          className={cn(
            "font-extrabold leading-[1.15] tracking-[-0.035em] text-ink",
            embedded
              ? "text-[1.2rem] sm:text-[1.3rem]"
              : "text-[1.5rem] sm:text-[1.625rem] lg:text-[1.5rem] lg:font-bold",
          )}
        >
          {title}
        </h1>
        {sub ? (
          <p
            className={cn(
              "leading-relaxed text-ink-2",
              embedded
                ? "mt-1.5 max-w-[40ch] text-[13px]"
                : "mt-2 max-w-[36ch] text-[13.5px] sm:text-[14px]",
            )}
          >
            {sub}
          </p>
        ) : null}
      </header>

      {headerExtra ? (
        <div className={cn("shrink-0", embedded ? "mt-3.5" : "mt-5")}>{headerExtra}</div>
      ) : null}

      <div
        className={cn(
          "ub-auth-card-body min-h-0 flex-1",
          embedded ? (headerExtra ? "mt-3.5" : "mt-4") : headerExtra ? "mt-5" : "mt-6",
        )}
      >
        {children}
      </div>
    </div>
  );
}

export function AuthFooter() {
  return (
    <div className="ub-auth-footer mt-5 flex flex-wrap items-center justify-center gap-x-3 gap-y-1.5 px-1 text-[11px] text-ink-3 sm:mt-6 sm:text-[12px] lg:mt-8">
      <span className="font-medium">© 2026 Unikbiz</span>
      <span className="hidden text-line sm:inline" aria-hidden>
        ·
      </span>
      {["Terms", "Privacy", "Support"].map((l) => (
        <button
          key={l}
          type="button"
          className="cursor-pointer font-medium transition hover:text-ink focus-visible:text-ink focus-visible:outline-none"
        >
          {l}
        </button>
      ))}
    </div>
  );
}
