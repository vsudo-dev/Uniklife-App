import type { LucideIcon } from "@/components/ui/icons";
import { cn } from "@/lib/utils";

/* Empty states teach — illustration, title, description, optional CTA.
   Never a bare "No data" (UX Principles / Component Library). */
export function EmptyState({
  icon: Icon,
  title,
  description,
  action,
  className,
  compact,
}: {
  icon?: LucideIcon;
  title: string;
  description?: string;
  action?: React.ReactNode;
  className?: string;
  compact?: boolean;
}) {
  return (
    <div
      className={cn(
        "card flex flex-col items-center text-center",
        compact ? "px-5 py-8" : "px-6 py-12",
        className,
      )}
    >
      {Icon && (
        <span
          className={cn(
            "mb-3 flex items-center justify-center rounded-2xl bg-gradient-to-br from-card-2 to-line/40 text-ink-3",
            compact ? "size-11" : "size-14",
          )}
        >
          <Icon className={compact ? "size-5" : "size-6"} strokeWidth={1.75} />
        </span>
      )}
      <p className={cn("font-semibold tracking-tight", compact ? "text-sm" : "text-[15px]")}>
        {title}
      </p>
      {description && (
        <p className="mt-1.5 max-w-sm text-xs leading-relaxed text-ink-3">{description}</p>
      )}
      {action && <div className="mt-5 flex flex-wrap items-center justify-center gap-2">{action}</div>}
    </div>
  );
}
