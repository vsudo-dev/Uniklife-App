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
/**
 * Solid fills, each carrying its own tint for the glow.
 *
 * `--btn-tint` is what lets one CSS rule (`.ub-solid`) give every accent the
 * same depth — a market button glows amber and an AI button violet without a
 * gradient defined per colour. See the note on `.ub-solid` in globals.css for
 * why these stopped being flat.
 *
 * The old per-variant hover, which darkened the fill to 92% opacity, came off
 * with it: dimming on hover is what made these feel like they were receding,
 * where every premium control in this product brightens instead.
 */
/**
 * ── ONE ACTION COLOUR ─────────────────────────────────────────────────────
 * `market`, `events`, `learn`, `ai` and `community` all used to fill with
 * their section's accent, which meant the button colour told you which part of
 * the product you were in rather than what the button was. A review found the
 * result on one screen: Create in indigo, List a product in amber, Call and
 * Connect in blue, Grow my business in purple — four primary buttons in four
 * colours, so nothing read as THE thing to press.
 *
 * Section accents still exist and still mean something; they mark the section
 * (its icon, its active tab, its status rails). They are no longer button
 * fills. Every solid button is `--brand`, and the variant name now says which
 * surface it is on rather than what colour it comes out.
 *
 * `danger` keeps its own fill — destructive is not the same action as
 * primary, and that is a distinction worth a colour.
 */
const ACTION = "bg-[var(--action-brand)] [--btn-tint:var(--action-brand)]";

const SOLID: Partial<Record<Variant, string>> = {
  primary: ACTION,
  market: ACTION,
  events: ACTION,
  learn: ACTION,
  ai: ACTION,
  community: ACTION,
  danger: "bg-danger [--btn-tint:var(--color-danger)]",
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
    SOLID[variant] && cn(SOLID[variant], "ub-solid text-white"),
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
