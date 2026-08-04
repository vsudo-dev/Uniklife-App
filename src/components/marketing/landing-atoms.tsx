/**
 * The bridge between stored landing content and the design system.
 *
 * Blocks saved by an editor name an icon, an accent or a product preset as a
 * plain string. Those strings are resolved HERE and nowhere else, against closed
 * maps, so an unknown value can only ever fall back to something that renders —
 * never reach a component as `undefined` and crash the homepage.
 *
 * The other job of this file is `<Emphasis>`: editors write `*like this*` to set
 * the display italic, and this turns that into real `<em>` elements without ever
 * interpolating markup. Nothing on the landing page renders stored HTML.
 */

import type { LucideIcon } from "lucide-react";
import {
  BadgeCheck,
  Building2,
  CalendarDays,
  GraduationCap,
  Handshake,
  LayoutGrid,
  MapPinned,
  MessagesSquare,
  ShieldCheck,
  Smartphone,
  Sparkles,
  Store,
  TrendingUp,
  Users,
} from "lucide-react";
import { emphasisParts, textLines, type Accent, type IconName } from "@/lib/landing";
import {
  AiFrame,
  CommunitiesFrame,
  DirectoryFrame,
  GrowthFrame,
  LearningFrame,
  RfqFrame,
  WorkspaceFrame,
} from "@/components/marketing/product-frames";
import type { FeaturePreset } from "@/lib/landing";

/* --------------------------------- icons ---------------------------------- */

const ICON_MAP: Record<IconName, LucideIcon> = {
  handshake: Handshake,
  users: Users,
  graduation: GraduationCap,
  shield: ShieldCheck,
  store: Store,
  smartphone: Smartphone,
  building: Building2,
  message: MessagesSquare,
  badge: BadgeCheck,
  calendar: CalendarDays,
  sparkles: Sparkles,
  trending: TrendingUp,
  grid: LayoutGrid,
  pin: MapPinned,
};

export function iconFor(name: IconName): LucideIcon {
  return ICON_MAP[name] ?? Sparkles;
}

/** Human labels for the icon picker in the admin builder. */
export const ICON_LABEL: Record<IconName, string> = {
  handshake: "Handshake",
  users: "People",
  graduation: "Learning",
  shield: "Shield",
  store: "Store",
  smartphone: "Phone",
  building: "Building",
  message: "Message",
  badge: "Verified badge",
  calendar: "Calendar",
  sparkles: "Sparkles",
  trending: "Growth",
  grid: "Grid",
  pin: "Location",
};

/* -------------------------------- accents --------------------------------- */

/**
 * Accent → the tint utilities the landing CSS already defines.
 *
 * These are the same six semantic colours the rest of the app uses (brand,
 * market, community, events, learn, msg), reached by a stable name so a saved
 * layout never hard-codes a hex value. That matters: the "give every colour one
 * job" pass can retune what `bg-market/10` means without every stored block
 * having to be rewritten.
 */
const TINT_MAP: Record<Accent, string> = {
  blue: "bg-brand/10 text-brand",
  green: "bg-community/10 text-community",
  violet: "bg-ai/10 text-ai",
  amber: "bg-events/10 text-events",
  cyan: "bg-msg/10 text-msg",
  rose: "bg-market/10 text-market",
};

export function tintFor(accent: Accent): string {
  return TINT_MAP[accent] ?? TINT_MAP.blue;
}

export const ACCENT_LABEL: Record<Accent, string> = {
  blue: "Brand blue",
  green: "Community green",
  violet: "AI violet",
  amber: "Events amber",
  cyan: "Message cyan",
  rose: "Market rose",
};

/* ---------------------------- feature presets ----------------------------- */

/**
 * A preset binds an icon, a tint and a product frame together.
 *
 * They travel as one because they are one decision — the marketplace section is
 * the RFQ frame, in the market colour, with the store mark. Letting an editor
 * mix them would produce a page where the colour says "learning" and the
 * illustration says "quotations", which reads as a bug rather than as a choice.
 */
export const PRESET_LOOK: Record<
  FeaturePreset,
  { icon: LucideIcon; tint: string; frame: React.ReactNode }
> = {
  directory: { icon: Building2, tint: "bg-brand/10 text-brand", frame: <DirectoryFrame /> },
  marketplace: { icon: Store, tint: "bg-market/10 text-market", frame: <RfqFrame /> },
  communities: { icon: Users, tint: "bg-community/10 text-community", frame: <CommunitiesFrame /> },
  "unik-ai": { icon: Sparkles, tint: "bg-ai/10 text-ai", frame: <AiFrame /> },
  learning: { icon: GraduationCap, tint: "bg-learn/10 text-learn", frame: <LearningFrame /> },
  workspace: { icon: LayoutGrid, tint: "bg-brand/10 text-brand", frame: <WorkspaceFrame /> },
  growth: { icon: TrendingUp, tint: "bg-events/10 text-events", frame: <GrowthFrame /> },
};

/* ---------------------------------- text ---------------------------------- */

/**
 * `Some words *set in the display italic.*`
 *
 * Renders alternating plain runs and `<em>` runs. Never `dangerouslySetInnerHTML`
 * — this text comes out of a database row an admin typed into, and the landing
 * page is the one surface where stored markup would be served to every visitor
 * and every crawler.
 */
export function Emphasis({ text }: { text: string }) {
  return (
    <>
      {emphasisParts(text).map((part, i) =>
        part.em ? <em key={i}>{part.text}</em> : <span key={i}>{part.text}</span>,
      )}
    </>
  );
}

/**
 * The hero headline: one line per line typed, emphasis honoured within each.
 *
 * The `<br />` goes BETWEEN lines rather than after each one — a trailing break
 * on the last line adds a blank row under the tallest text on the page, which at
 * hero scale is a visible gap rather than a rounding error.
 */
export function EmphasisLines({ text }: { text: string }) {
  const lines = textLines(text);
  return (
    <>
      {lines.map((line, i) => (
        <span key={i}>
          {i > 0 ? <br /> : null}
          <Emphasis text={line} />
        </span>
      ))}
    </>
  );
}

/**
 * `**bold**` inside an otherwise plain sentence, for the one closing line that
 * needs a lead-in — "**Your next introduction is already here.** Start with…".
 */
export function BoldLead({ text }: { text: string }) {
  const parts = (text || "").split(/\*\*(.+?)\*\*/g);
  return (
    <>
      {parts.map((part, i) =>
        i % 2 === 1 ? <strong key={i}>{part}</strong> : <span key={i}>{part}</span>,
      )}
    </>
  );
}
