import { ChevronRight } from "@/components/ui/icons";
import { cn } from "@/lib/utils";
import { FastLink } from "@/components/layout/nav-progress";

export function Card({
  className,
  children,
  hover,
  as: Tag = "div",
}: {
  className?: string;
  children: React.ReactNode;
  hover?: boolean;
  as?: "div" | "section" | "article";
}) {
  return (
    <Tag className={cn("card", hover && "card-hover", className)}>
      {children}
    </Tag>
  );
}

export function SectionHeader({
  title,
  sub,
  href,
  action = "See all",
  className,
}: {
  title: string;
  sub?: string;
  href?: string;
  action?: string;
  className?: string;
}) {
  return (
    <div className={cn("mb-3 flex items-end justify-between gap-4", className)}>
      <div className="min-w-0">
        <h2 className="text-[15px] font-bold tracking-tight">{title}</h2>
        {sub && <p className="mt-0.5 text-xs text-ink-3">{sub}</p>}
      </div>
      {href && (
        <FastLink
          href={href}
          className="inline-flex shrink-0 items-center gap-0.5 rounded-lg px-1.5 py-0.5 text-xs font-semibold text-brand transition hover:bg-brand/10"
        >
          {action} <ChevronRight className="size-3.5" />
        </FastLink>
      )}
    </div>
  );
}
