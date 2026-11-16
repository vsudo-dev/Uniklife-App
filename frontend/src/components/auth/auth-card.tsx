import Link from "next/link";
import { Logo } from "@/components/layout/logo";
import { cn } from "@/lib/utils";

/**
 * Shared auth card
 * · Phone / PWA: elevated “sheet” card (rounded-3xl, soft ring, denser type)
 * · Desktop: flat form column (no card chrome) with product-density rhythm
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
  title: React.ReactNode;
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
              /* Mobile sheet */
              "ub-auth-card relative flex w-full flex-col",
              "rounded-[26px] border border-white/60 bg-white/80 p-[1.15rem] shadow-soft backdrop-blur-[18px]",
              "ring-1 ring-black/[0.04] dark:border-white/[0.08] dark:bg-card/80 dark:ring-white/[0.06]",
              "sm:rounded-[28px] sm:p-6",
              /* Desktop: sits on frosted panel wash — no separate card chrome */
              "lg:flex-none lg:rounded-none lg:border-0 lg:bg-transparent lg:p-0 lg:shadow-none lg:ring-0 lg:backdrop-blur-none",
            ),
        className,
      )}
    >
      {!embedded && (
        <Link
          href="/login"
          className="ub-auth-logo mb-7 hidden rounded-xl transition hover:opacity-90 focus-visible:ring-2 focus-visible:ring-brand/40 focus-visible:outline-none lg:inline-flex"
          aria-label="Uniklife"
        >
          <Logo size={38} />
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
          <p className="ub-auth-eyebrow mb-2 text-[11px] font-bold tracking-[0.08em] text-brand uppercase">
            {eyebrow}
          </p>
        ) : null}

        <h1
          className={cn(
            "ub-auth-title font-extrabold leading-[1.12] tracking-[-0.038em] text-ink",
            embedded
              ? "text-[1.2rem] sm:text-[1.3rem]"
              : "text-[1.35rem] sm:text-[1.5rem] lg:text-[1.65rem] lg:tracking-[-0.04em]",
          )}
        >
          {title}
        </h1>
        {sub ? (
          <p
            className={cn(
              "ub-auth-sub leading-relaxed text-ink-2",
              embedded
                ? "mt-1.5 max-w-[40ch] text-[13px]"
                : "mt-1.5 max-w-[38ch] text-[13px] sm:text-[13.5px] lg:mt-2 lg:text-[14px] lg:leading-[1.55]",
            )}
          >
            {sub}
          </p>
        ) : null}
      </header>

      {headerExtra ? (
        <div className={cn("shrink-0", embedded ? "mt-3.5" : "mt-5 lg:mt-6")}>{headerExtra}</div>
      ) : null}

      <div
        className={cn(
          "ub-auth-card-body",
          embedded
            ? cn("min-h-0 flex-1", headerExtra ? "mt-3.5" : "mt-4")
            : headerExtra
              ? "mt-4 sm:mt-5"
              : "mt-4 sm:mt-5 lg:mt-6",
        )}
      >
        {children}
      </div>
    </div>
  );
}

export function AuthFooter() {
  const links = [
    { label: "Terms", href: "/terms" },
    { label: "Privacy", href: "/privacy" },
    { label: "Refunds", href: "/refund" },
    { label: "Support", href: "/content/help/getting-started" },
  ] as const;

  return (
    /* Quieter than it was: 11px throughout instead of growing to 12px on
       desktop, ink-4 instead of ink-3, normal weight instead of medium, and
       the copyright reduced to the year and name without the separator dot.
       It is the least important row on the page and used to read like the
       most crowded one. */
    <div className="ub-auth-footer mt-4 flex flex-wrap items-center justify-center gap-x-3.5 gap-y-1 px-1 text-[11px] text-ink-4 sm:mt-5 lg:mt-8">
      <span>© 2026 Uniklife</span>
      {links.map((l) => (
        <Link
          key={l.label}
          href={l.href}
          className="cursor-pointer transition hover:text-ink-2 focus-visible:text-ink-2 focus-visible:underline focus-visible:outline-none"
        >
          {l.label}
        </Link>
      ))}
    </div>
  );
}
