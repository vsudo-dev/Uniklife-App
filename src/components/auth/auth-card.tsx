import Link from "next/link";
import { Logo } from "@/components/layout/logo";
import { cn } from "@/lib/utils";

/* Shared auth card — glass on mobile, clean form column on desktop. */
export function AuthCard({
  title,
  sub,
  eyebrow,
  children,
  className,
  headerExtra,
}: {
  title: string;
  sub?: string;
  eyebrow?: string;
  children: React.ReactNode;
  className?: string;
  headerExtra?: React.ReactNode;
}) {
  return (
    <div
      className={cn(
        "rounded-[20px] border border-line bg-card p-5 shadow-soft sm:rounded-[24px] sm:p-7",
        "lg:rounded-none lg:border-0 lg:bg-transparent lg:p-0 lg:shadow-none",
        className,
      )}
    >
      <Link
        href="/login"
        className="mb-6 hidden rounded-xl transition hover:opacity-90 focus-visible:ring-2 focus-visible:ring-brand/40 focus-visible:outline-none lg:inline-flex"
        aria-label="Unikbiz"
      >
        <Logo size={36} />
      </Link>

      {eyebrow ? (
        <p className="mb-1.5 text-[12px] font-semibold tracking-wide text-brand">{eyebrow}</p>
      ) : null}

      <h1 className="text-[1.375rem] font-bold leading-[1.2] tracking-[-0.03em] text-ink sm:text-[1.5rem]">
        {title}
      </h1>
      {sub ? (
        <p className="mt-1.5 max-w-[40ch] text-[14px] leading-relaxed text-ink-2">{sub}</p>
      ) : null}

      {headerExtra ? <div className="mt-5">{headerExtra}</div> : null}

      <div className={cn(headerExtra ? "mt-5" : "mt-6")}>{children}</div>
    </div>
  );
}

export function AuthFooter() {
  return (
    <div className="mt-6 flex flex-wrap items-center justify-center gap-x-3 gap-y-1 text-[12px] text-ink-3">
      <span>© 2026 Unikbiz</span>
      {["Terms", "Privacy", "Support"].map((l) => (
        <button
          key={l}
          type="button"
          className="cursor-pointer transition hover:text-ink focus-visible:text-ink focus-visible:outline-none"
        >
          {l}
        </button>
      ))}
    </div>
  );
}
