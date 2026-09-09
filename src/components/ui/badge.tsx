import { BadgeCheck } from "@/components/ui/icons";
import { cn } from "@/lib/utils";
import { TRUST_LEVELS, trustBand, type TrustLevel } from "@/lib/trust";

/* Trust Before Reach — verification is a first-class visual signal. */

export function Verified({ className }: { className?: string }) {
  return (
    <BadgeCheck
      className={cn("size-4 shrink-0 text-brand", className)}
      aria-label="Verified"
      strokeWidth={2.25}
    />
  );
}

/* Trust score is shown as a band (Excellent / Very Good / …), never a raw number. */
export function TrustScore({
  score,
  className,
}: {
  score: number;
  className?: string;
}) {
  const band = trustBand(score);
  return (
    <span
      className={cn("pill font-semibold", band.cls, className)}
      title={`Trust: ${band.label} (${score}/100)`}
    >
      <BadgeCheck className="size-3.5" />
      {band.label}
    </span>
  );
}

/* Verification level badge — Unverified → Enterprise Verified. */
export function TrustBadge({
  level,
  showLabel = true,
  className,
}: {
  level: TrustLevel;
  showLabel?: boolean;
  className?: string;
}) {
  const meta = TRUST_LEVELS[level];
  const Icon = meta.icon;
  if (!showLabel) {
    return <Icon className={cn("size-4 shrink-0", meta.cls, className)} aria-label={meta.label} />;
  }
  return (
    <span className={cn("pill bg-card-2 font-semibold", meta.cls, className)}>
      <Icon className="size-3.5" />
      {meta.label}
    </span>
  );
}

export function Chip({
  children,
  className,
}: {
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <span
      className={cn(
        "pill border border-line/70 bg-card-2/80 text-[11px] font-semibold tracking-[-0.01em] text-ink-2",
        className,
      )}
    >
      {children}
    </span>
  );
}

/** Count badge for nav / notifications (caps at 99+). */
export function CountBadge({
  count,
  className,
  tone = "brand",
}: {
  count: number;
  className?: string;
  tone?: "brand" | "events" | "msg" | "danger";
}) {
  if (count <= 0) return null;
  const toneCls =
    tone === "events"
      ? "bg-events"
      : tone === "msg"
        ? "bg-msg"
        : tone === "danger"
          ? "bg-danger"
          : "bg-brand";
  return (
    <span
      className={cn(
        "inline-flex min-w-[1.125rem] items-center justify-center rounded-full px-1 py-0.5",
        "text-[10px] font-bold tabular-nums text-white",
        toneCls,
        className,
      )}
    >
      {count > 99 ? "99+" : count}
    </span>
  );
}
