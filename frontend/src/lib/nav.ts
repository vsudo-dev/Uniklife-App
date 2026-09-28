import type { LucideIcon } from "@/components/ui/icons";
import { hasReached, type JourneyKey } from "@/lib/uniklife";
import {
  BarChart3,
  BookOpen,
  Briefcase,
  Building2,
  CalendarDays,
  Compass,
  Gift,
  GraduationCap,
  Target,
  Handshake,
  Home,
  Languages,
  LifeBuoy,
  MessageSquare,
  Radio,
  RefreshCw,
  Rocket,
  Settings,
  Sparkles,
  Store,
  Trophy,
  User,
  Users,
} from "@/components/ui/icons";

/**
 * The surface switch a destination depends on, when it depends on one.
 *
 * Kept as a plain string union rather than an import from `lib/surfaces` so
 * this module stays a data file — it is pulled into server components that must
 * not drag the entitlement fetch behind them. `visibleNav` / `visibleGroups`
 * below do the filtering, and callers pass the resolved flags in.
 */
export type NavGate = "products" | "requirements" | "learning" | "tracker" | "communities";

export type NavItem = {
  href: string;
  label: string;
  short?: string;
  icon: LucideIcon;
  accent: string;
  tint: string;
  badge?: number;
  /** Hidden platform-wide when this surface is switched off in the admin. */
  gate?: NavGate;
};

/**
 * A labelled section of the menu. The same five groups drive the desktop
 * sidebar and the mobile workspace hub, so a destination cannot end up filed
 * under "Grow" in one place and "Business" in the other.
 */
export type NavGroup = {
  id: string;
  label: string;
  icon: LucideIcon;
  items: NavItem[];
};

/* ── Destinations ──────────────────────────────────────────────────────────
   Declared once and composed into groups below. One definition per route
   keeps a label or tint from drifting between the two menus. */

const HOME: NavItem = { href: "/", label: "Home", icon: Home, accent: "text-brand", tint: "bg-brand/10" };
const EXPLORE: NavItem = { href: "/explore", label: "Explore", icon: Compass, accent: "text-analytics", tint: "bg-analytics/10" };

const MESSAGES: NavItem = { href: "/messages", label: "Messages", icon: MessageSquare, accent: "text-msg", tint: "bg-msg/10" };
/* Channels sit beside Messages rather than inside it. A direct message is a person
   waiting for you; a channel is something to catch up on, and one channel with
   forty unread posts buries the one message that was actually for you. The
   broadcast icon says "read this", which is what a channel is. */
const CHANNELS: NavItem = { href: "/channels", label: "Channels", icon: Radio, accent: "text-community", tint: "bg-community/10" };
/* Held back for a later public launch — gate: "communities" hides this from
   every list that filters through visibleNav/visibleGroups (the sidebar
   group below included) without deleting the entry, so turning
   surface.communities back on restores it everywhere at once. The top bar
   slot itself is handled separately below (CHANNELS stands in for it there,
   not a gate) since a hidden slot needs to become a different destination,
   not just disappear. */
const COMMUNITIES: NavItem = { href: "/communities", label: "Communities", icon: Users, accent: "text-community", tint: "bg-community/10", gate: "communities" };
const EVENTS: NavItem = { href: "/events", label: "Events", icon: CalendarDays, accent: "text-events", tint: "bg-events/10" };

const BUSINESSES: NavItem = { href: "/businesses", label: "Businesses", short: "Business", icon: Building2, accent: "text-market", tint: "bg-market/10" };
/* Store — a shopfront — after two wrong turns, both instructive.

   Building2 is a tower block: at tab size it read as a factory, and it is the
   same glyph "My Businesses" uses, so the two pages looked like one. Contact
   fixed the factory but broke something worse — a card with a person on it
   sits two tabs from Communities, which is a pair of people, and at 22px two
   people-shaped glyphs are the same icon.
   
   So the rule this landed on: the directory's neighbours are people
   (Communities) and a graduation cap (Learning), so it needs a silhouette that
   is neither a person nor a building. A shopfront is a business you can walk
   into and ask for something, which is what this page is for — the screen's own
   search box reads "business name, category, products, or city".
   
   Not the magnifier, tempting as it is: the top bar already has one for search
   itself, and two magnifying glasses in one row is a coin toss over which does
   what. */
const DIRECTORY: NavItem = { href: "/directory", label: "Business Directory", short: "Directory", icon: Store, accent: "text-brand", tint: "bg-brand/10" };
const PROFILE: NavItem = { href: "/profile", label: "Profile", icon: User, accent: "text-brand", tint: "bg-brand/10" };

const LEARNING: NavItem = { href: "/learning", label: "Learning", icon: GraduationCap, accent: "text-learn", tint: "bg-learn/10", gate: "learning" };

/* The VKM tracker. The surface flag hides it platform-wide. The level check
   lives in `memberNavGates`: the menu entry exists only for members who have
   reached VKM, which is the same door the page itself enforces. */
const TRACKER: NavItem = { href: "/habits", label: "Tracker", icon: Target, accent: "text-success", tint: "bg-success/10", gate: "tracker" };

const UNIK_AI: NavItem = { href: "/ai", label: "Unik AI", icon: Sparkles, accent: "text-ai", tint: "bg-ai/10" };

const LEADERBOARD: NavItem = { href: "/leaderboard", label: "Leaderboard", icon: Trophy, accent: "text-gold", tint: "bg-gold/10" };
const REFER: NavItem = { href: "/refer", label: "Affiliate", icon: Gift, accent: "text-events", tint: "bg-events/10" };

const LANGUAGE: NavItem = { href: "/settings/language", label: "Language & region", icon: Languages, accent: "text-analytics", tint: "bg-analytics/10" };
const SYNC: NavItem = { href: "/settings/sync", label: "Sync & Offline", icon: RefreshCw, accent: "text-community", tint: "bg-community/10" };
/* Settings has no `support` tab — it falls through to the general screen, so
   this points at /settings rather than inventing a URL that renders the wrong
   page under a convincing path. */
const SUPPORT: NavItem = { href: "/settings", label: "Support", icon: LifeBuoy, accent: "text-info", tint: "bg-info/10" };
const SETTINGS: NavItem = { href: "/settings", label: "Settings", icon: Settings, accent: "text-ink-2", tint: "bg-ink-2/10" };

/* Same routes, worded for where they sit. Spread from the originals so the
   href, icon and tint stay defined once — only the wording differs. In the
   sidebar these sit in the personal block under the member's own name, where
   "My Businesses" reads right; the workspace hub files them among places to
   trade, where the plainer label fits. */
const MY_BUSINESSES: NavItem = { ...BUSINESSES, label: "My Businesses" };
const MY_PROFILE: NavItem = { ...PROFILE, label: "My Profile" };

/* ── Surface filtering ─────────────────────────────────────────────────────
   Applied by every menu that renders these lists. A group whose items all
   vanish is dropped entirely, so switching Learning off removes the "Learn"
   heading too rather than leaving a label with nothing under it. */

/**
 * Apply the member-level rule on top of the surface flags.
 *
 * The tracker can be switched off for everyone. While it is on, it is still a
 * VKM tool: a member below that level does not get the menu entry. A level
 * that has not loaded yet counts as not-yet-VKM, so the item cannot flash in
 * front of someone the page will refuse.
 */
export function memberNavGates<T extends { tracker: boolean }>(gates: T, level: JourneyKey | null): T {
  return { ...gates, tracker: gates.tracker && hasReached(level, "vkm") };
}

/** Drop the destinations whose surface is switched off. */
export function visibleNav(items: NavItem[], gates: Record<NavGate, boolean>): NavItem[] {
  return items.filter((i) => !i.gate || gates[i.gate]);
}

/** The same, group by group, dropping any group left empty. */
export function visibleGroups(groups: NavGroup[], gates: Record<NavGate, boolean>): NavGroup[] {
  return groups
    .map((g) => ({ ...g, items: visibleNav(g.items, gates) }))
    .filter((g) => g.items.length > 0);
}

/** Always on top of the sidebar, above the first group divider. */
export const primaryNav: NavItem[] = [HOME, EXPLORE];

/**
 * The destinations in the top bar.
 *
 * These are the places a member moves between all day, so they sit across the
 * chrome where they are always one click away and always in the same place —
 * rather than in a sidebar that scrolls, collapses, and is absent entirely on
 * the pages that render no rail. Navigation you have to open is not navigation.
 *
 * Deliberately short. Six is about the limit before a row of tabs stops being
 * scannable and becomes a list laid on its side; anything rarer stays in the
 * sidebar and the command palette, which both still reach everything.
 *
 * `short` is what renders here where one exists — "Directory", not "Business
 * Directory" — because these sit under an icon in a fixed-width column.
 *
 * Home is deliberately absent. It is the sidebar's first row and the logo in
 * the corner already goes there, so a third route to the same page earns
 * nothing and costs a tab's width.
 */
/* CHANNELS stands in the slot COMMUNITIES held. Communities is surface-gated
   off for now (see the gate on its own definition above); this slot needs a
   real destination in the meantime, not a gap, so it is a literal swap, not
   something visibleNav resolves — when Communities comes back, swap it back
   by hand rather than making this conditional on the flag, since that is
   what was asked for and keeps this array readable as a fixed list. */
export const topNav: NavItem[] = [CHANNELS, LEARNING, EVENTS, DIRECTORY, UNIK_AI];

/** Guest sidebar — only public browse surfaces. */
export const guestNav: NavItem[] = [EXPLORE, DIRECTORY];

/** Personal block at the foot of the sidebar. */
export const youNav: NavItem[] = [PROFILE, MY_BUSINESSES, SETTINGS];

/** Desktop sidebar groups. */
export const sidebarGroups: NavGroup[] = [
  {
    id: "connect",
    label: "Connect",
    /* Users, not Handshake: the handshake glyph in this set draws as a dense
       waving hand that reads filled beside the thin trophy and compass. */
    icon: Users,
    /* Communities, Events, Learning, Directory and Unik AI moved to the top
       bar (see `topNav`). Repeating them here would put the same destinations
       on screen twice, and the duplicate is the one that scrolls away and
       vanishes on pages that render no rail. Notifications is absent for the
       same reason: the topbar bell is its permanent home. */
    items: [MESSAGES, CHANNELS],
  },
  {
    id: "rewards",
    label: "Rewards",
    icon: Trophy,
    items: [LEADERBOARD, REFER],
  },
];

/**
 * Mobile workspace hub.
 *
 * Differs from the sidebar on purpose: Messages and Notifications already have
 * permanent homes in the phone chrome (tab bar and topbar bell), so repeating
 * them here would cost a row each and teach nothing. Profile moves into Deal,
 * where a member's public identity sits alongside the businesses it trades as,
 * and Account carries the settings surfaces the sidebar reaches via its footer.
 */
export const workspaceGroups: NavGroup[] = [
  {
    id: "connect",
    label: "Connect",
    icon: Handshake,
    items: [COMMUNITIES, EVENTS],
  },
  {
    id: "deal",
    label: "Deal",
    icon: Briefcase,
    items: [MY_PROFILE, BUSINESSES, DIRECTORY],
  },
  {
    id: "learn",
    label: "Learn",
    icon: BookOpen,
    items: [LEARNING, TRACKER],
  },
  {
    id: "grow",
    label: "Grow",
    icon: Rocket,
    items: [UNIK_AI],
  },
  {
    id: "rewards",
    label: "Rewards",
    icon: Trophy,
    items: [LEADERBOARD, REFER],
  },
  {
    id: "account",
    label: "Account",
    icon: Settings,
    items: [LANGUAGE, SYNC, SUPPORT, SETTINGS],
  },
];
