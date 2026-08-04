import type { LucideIcon } from "lucide-react";
import {
  BarChart3,
  BookOpen,
  Briefcase,
  Building2,
  CalendarDays,
  Compass,
  CreditCard,
  Gem,
  Gift,
  GraduationCap,
  Handshake,
  Home,
  Languages,
  LifeBuoy,
  MessageSquare,
  RefreshCw,
  Rocket,
  Settings,
  Shield,
  Sparkles,
  Store,
  Trophy,
  User,
  Users,
} from "lucide-react";

/**
 * The surface switch a destination depends on, when it depends on one.
 *
 * Kept as a plain string union rather than an import from `lib/surfaces` so
 * this module stays a data file — it is pulled into server components that must
 * not drag the entitlement fetch behind them. `visibleNav` / `visibleGroups`
 * below do the filtering, and callers pass the resolved flags in.
 */
export type NavGate = "products" | "requirements" | "learning";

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

const HOME: NavItem = { href: "/home", label: "Home", icon: Home, accent: "text-brand", tint: "bg-brand/10" };
const EXPLORE: NavItem = { href: "/explore", label: "Explore", icon: Compass, accent: "text-analytics", tint: "bg-analytics/10" };

const MESSAGES: NavItem = { href: "/messages", label: "Messages", icon: MessageSquare, accent: "text-msg", tint: "bg-msg/10" };
const COMMUNITIES: NavItem = { href: "/communities", label: "Communities", icon: Users, accent: "text-community", tint: "bg-community/10" };
const EVENTS: NavItem = { href: "/events", label: "Events", icon: CalendarDays, accent: "text-events", tint: "bg-events/10" };

const MARKETPLACE: NavItem = { href: "/marketplace", label: "Marketplace", short: "Market", icon: Store, accent: "text-market", tint: "bg-market/10" };
const BUSINESSES: NavItem = { href: "/businesses", label: "Businesses", short: "Business", icon: Building2, accent: "text-market", tint: "bg-market/10" };
const DIRECTORY: NavItem = { href: "/directory", label: "Business Directory", short: "Directory", icon: Building2, accent: "text-brand", tint: "bg-brand/10" };
const FOR_YOU: NavItem = { href: "/directory?view=foryou", label: "For You", icon: Gem, accent: "text-gold", tint: "bg-gold/10" };
const PROFILE: NavItem = { href: "/profile", label: "Profile", icon: User, accent: "text-brand", tint: "bg-brand/10" };

/* Marketplace deliberately carries no gate: it hosts Suppliers as well as
   Products and Requirements, and Suppliers is not switchable. Turning products
   off empties a tab, not the destination. */
const LEARNING: NavItem = { href: "/learning", label: "Learning", icon: GraduationCap, accent: "text-learn", tint: "bg-learn/10", gate: "learning" };

const UNIK_AI: NavItem = { href: "/ai", label: "Unik AI", icon: Sparkles, accent: "text-ai", tint: "bg-ai/10" };
const ANALYTICS: NavItem = { href: "/analytics", label: "Analytics", icon: BarChart3, accent: "text-analytics", tint: "bg-analytics/10" };

const LEADERBOARD: NavItem = { href: "/leaderboard", label: "Leaderboard", icon: Trophy, accent: "text-gold", tint: "bg-gold/10" };
const REFER: NavItem = { href: "/refer", label: "Invite & Earn", icon: Gift, accent: "text-events", tint: "bg-events/10" };

const BILLING: NavItem = { href: "/settings/billing", label: "Billing & Plan", icon: CreditCard, accent: "text-gold", tint: "bg-gold/10" };
const SECURITY: NavItem = { href: "/settings/security", label: "Security", icon: Shield, accent: "text-success", tint: "bg-success/10" };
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

/** Guest sidebar — only public browse surfaces. */
export const guestNav: NavItem[] = [EXPLORE, MARKETPLACE];

/** Personal block at the foot of the sidebar. */
export const youNav: NavItem[] = [PROFILE, MY_BUSINESSES, SETTINGS];

/** Desktop sidebar groups. */
export const sidebarGroups: NavGroup[] = [
  {
    id: "connect",
    label: "Connect",
    icon: Handshake,
    /* Notifications is not here — the topbar bell is its permanent home, so a
       sidebar row would only duplicate it. */
    items: [MESSAGES, COMMUNITIES, EVENTS],
  },
  {
    id: "deal",
    label: "Deal",
    icon: Briefcase,
    /* Businesses is not here — it sits in the personal block below as
       "My Businesses", next to Profile. */
    items: [MARKETPLACE, DIRECTORY],
  },
  {
    id: "learn",
    label: "Learn",
    icon: BookOpen,
    items: [LEARNING],
  },
  {
    id: "grow",
    label: "Grow",
    icon: Rocket,
    items: [UNIK_AI, ANALYTICS],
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
    items: [MY_PROFILE, BUSINESSES, MARKETPLACE, DIRECTORY, FOR_YOU],
  },
  {
    id: "learn",
    label: "Learn",
    icon: BookOpen,
    items: [LEARNING],
  },
  {
    id: "grow",
    label: "Grow",
    icon: Rocket,
    items: [ANALYTICS, UNIK_AI],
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
    items: [BILLING, SECURITY, LANGUAGE, SYNC, SUPPORT, SETTINGS],
  },
];
