import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

/**
 * One group on the single Settings page. The id is the scroll anchor that old
 * tab URLs (/settings/notifications, ?tab=devices …) land on; scroll-margin
 * keeps the heading clear of the sticky top bar.
 */
export function SettingsSection({
  id,
  title,
  children,
  className,
}: {
  id: string;
  title: string;
  children: ReactNode;
  className?: string;
}) {
  return (
    <section id={id} className={cn("scroll-mt-[calc(var(--topbar-h,3.5rem)+1rem)] space-y-2.5", className)}>
      <p className="section-label">{title}</p>
      {children}
    </section>
  );
}
