import { cn } from "@/lib/utils";

type Variant =
  | "primary"
  | "market"
  | "events"
  | "learn"
  | "ai"
  | "community"
  | "soft"
  | "outline"
  | "ghost"
  | "danger";

type Size = "sm" | "md" | "lg" | "icon";

/**
 * Product buttons — geometric, dense, high-contrast.
 * Squircle radii (not old full-pill SaaS). Instant press feedback.
 */
const SOLID: Partial<Record<Variant, string>> = {
  primary: "bg-brand hover:bg-brand/92",
  market: "bg-market hover:bg-market/92",
  events: "bg-events hover:bg-events/92",
  learn: "bg-learn hover:bg-learn/92",
  ai: "bg-ai hover:bg-ai/92",
  community: "bg-community hover:bg-community/92",
  danger: "bg-danger hover:bg-danger/92",
};

export function btn(
  variant: Variant = "primary",
  size: Size = "md",
  className?: string,
): string {
  return cn(
    "inline-flex items-center justify-center gap-1.5 select-none",
    "rounded-[12px] font-semibold tracking-[-0.015em]",
    "transition-[transform,background-color,box-shadow,border-color,color,opacity] duration-100 ease-out",
    "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/35 focus-visible:ring-offset-2 focus-visible:ring-offset-bg",
    "active:scale-[0.97] disabled:pointer-events-none disabled:opacity-45",
    /* Sizes — compact product density */
    size === "sm" && "min-h-8 gap-1 px-3 py-1.5 text-[12px] leading-none rounded-[10px]",
    size === "md" && "min-h-9 gap-1.5 px-3.5 py-2 text-[13px] leading-none",
    size === "lg" && "min-h-11 gap-2 px-5 py-2.5 text-[14px] leading-none rounded-[14px]",
    size === "icon" && "size-9 !gap-0 !p-0 rounded-[12px]",
    /* Variants */
    SOLID[variant] &&
      cn(
        SOLID[variant],
        "text-white shadow-[0_1px_0_rgb(255_255_255/0.12)_inset,0_1px_2px_rgb(0_0_0/0.12)]",
      ),
    variant === "soft" &&
      "bg-card-2 text-ink hover:bg-line/80 active:bg-line",
    variant === "outline" &&
      "border border-line bg-transparent text-ink hover:bg-card-2 hover:border-line-strong",
    variant === "ghost" && "text-ink-2 hover:bg-card-2 hover:text-ink",
    className,
  );
}

export function Button({
  variant = "primary",
  size = "md",
  className,
  ...props
}: React.ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: Variant;
  size?: Size;
}) {
  return <button className={btn(variant, size, className)} {...props} />;
}
