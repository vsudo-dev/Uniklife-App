import type { LucideIcon } from "lucide-react";
import {
  BarChart3,
  Bell,
  Building2,
  CalendarDays,
  Compass,
  Gift,
  GraduationCap,
  Home,
  MessageSquare,
  Settings,
  Sparkles,
  Store,
  Trophy,
  User,
  Users,
} from "lucide-react";

export type NavItem = {
  href: string;
  label: string;
  short?: string;
  icon: LucideIcon;
  accent: string;
  tint: string;
  badge?: number;
};

export const mainNav: NavItem[] = [
  { href: "/home", label: "Home", icon: Home, accent: "text-brand", tint: "bg-brand/10" },
  { href: "/explore", label: "Explore", icon: Compass, accent: "text-analytics", tint: "bg-analytics/10" },
  { href: "/marketplace", label: "Marketplace", short: "Market", icon: Store, accent: "text-market", tint: "bg-market/10" },
  /* Badges are live from the store in Sidebar — never hardcode fake counts. */
  { href: "/messages", label: "Messages", icon: MessageSquare, accent: "text-msg", tint: "bg-msg/10" },
  { href: "/notifications", label: "Notifications", short: "Alerts", icon: Bell, accent: "text-events", tint: "bg-events/10" },
];

/** Guest sidebar — only public browse surfaces (Explore + Marketplace). */
export const guestNav: NavItem[] = [
  { href: "/explore", label: "Explore", icon: Compass, accent: "text-analytics", tint: "bg-analytics/10" },
  { href: "/marketplace", label: "Marketplace", short: "Market", icon: Store, accent: "text-market", tint: "bg-market/10" },
];

export const growNav: NavItem[] = [
  { href: "/communities", label: "Communities", icon: Users, accent: "text-community", tint: "bg-community/10" },
  { href: "/leaderboard", label: "Leaderboard", icon: Trophy, accent: "text-gold", tint: "bg-gold/10" },
  { href: "/refer", label: "Invite & Earn", icon: Gift, accent: "text-events", tint: "bg-events/10" },
  { href: "/events", label: "Events", icon: CalendarDays, accent: "text-events", tint: "bg-events/10" },
  { href: "/learning", label: "Learning", icon: GraduationCap, accent: "text-learn", tint: "bg-learn/10" },
  { href: "/directory", label: "Business Directory", icon: Building2, accent: "text-brand", tint: "bg-brand/10" },
  { href: "/analytics", label: "Analytics", icon: BarChart3, accent: "text-analytics", tint: "bg-analytics/10" },
  { href: "/ai", label: "Unik AI", icon: Sparkles, accent: "text-ai", tint: "bg-ai/10" },
];

/** Business operations — separate from personal Profile.
    The Business CRM lives inside each business workspace
    (/businesses/<slug>/workspace), not as a platform-level page. */
export const businessNav: NavItem[] = [
  {
    href: "/businesses",
    label: "Business Profiles",
    short: "Business",
    icon: Building2,
    accent: "text-market",
    tint: "bg-market/10",
  },
];

export const youNav: NavItem[] = [
  { href: "/profile", label: "Profile", icon: User, accent: "text-brand", tint: "bg-brand/10" },
  { href: "/settings", label: "Settings", icon: Settings, accent: "text-ink-2", tint: "bg-ink-2/10" },
];

export const bottomNavItems: NavItem[] = [
  mainNav[0],
  mainNav[1],
  mainNav[2],
  mainNav[3],
  youNav[0],
];
