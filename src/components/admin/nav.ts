import type { LucideIcon } from "@/components/ui/icons";
import {
  Zap,
  BarChart3,
  Bell,
  Blocks,
  Building2,
  CalendarDays,
  ClipboardList,
  Contact,
  Database,
  FileText,
  Gift,
  GraduationCap,
  HardDrive,
  Search,
  LayoutDashboard,
  LifeBuoy,
  MailOpen,
  Megaphone,
  MessagesSquare,
  ScrollText,
  ShieldAlert,
  ShieldCheck,
  Smartphone,
  Sparkles,
  Store,
  Target,
  GalleryHorizontalEnd,
  ToggleRight,
  UserCog,
  Users,
  UsersRound,
  Wallet,
} from "@/components/ui/icons";

export type AdminNavItem = { slug: string; label: string; icon: LucideIcon };
export type AdminNavGroup = { label: string; items: AdminNavItem[] };

/* slug "" === /admin (Overview). Everything else is /admin/<slug>. */
export const ADMIN_NAV: AdminNavGroup[] = [
  {
    label: "Platform",
    items: [
      { slug: "", label: "Overview", icon: LayoutDashboard },
      { slug: "users", label: "Users", icon: Users },
      { slug: "businesses", label: "Businesses", icon: Building2 },
      { slug: "communities", label: "Communities", icon: UsersRound },
      { slug: "groups", label: "Groups & channels", icon: MessagesSquare },
      { slug: "learning", label: "Learning", icon: GraduationCap },
      { slug: "tracker", label: "Tracker", icon: Target },
      { slug: "events", label: "Events", icon: CalendarDays },
    ],
  },
  {
    label: "Trust & Ops",
    items: [
      { slug: "moderation", label: "Moderation", icon: ShieldAlert },
      { slug: "crm", label: "CRM", icon: Contact },
      { slug: "support", label: "Support", icon: LifeBuoy },
      { slug: "security", label: "Security", icon: ShieldCheck },
      { slug: "staff", label: "Staff & roles", icon: UserCog },
      { slug: "logs", label: "Audit Logs", icon: ScrollText },
    ],
  },
  {
    label: "Growth",
    items: [
      { slug: "analytics", label: "Analytics", icon: BarChart3 },
      { slug: "ai", label: "AI", icon: Sparkles },
      { slug: "communications", label: "Communications", icon: Megaphone },
      { slug: "email-templates", label: "Email templates", icon: MailOpen },
      { slug: "finance", label: "Monetization", icon: Wallet },
      { slug: "referrals", label: "Affiliate", icon: Gift },
      { slug: "notifications", label: "Notifications", icon: Bell },
    ],
  },
  {
    label: "Config",
    items: [
      { slug: "branding", label: "Branding", icon: Sparkles },
      { slug: "mobile", label: "Mobile App", icon: Smartphone },
      { slug: "feed-promo", label: "Feed showcase", icon: GalleryHorizontalEnd },
      { slug: "flags", label: "Levels & features", icon: ToggleRight },
      { slug: "database", label: "Database", icon: Database },
      { slug: "storage", label: "Storage", icon: HardDrive },
      { slug: "cms", label: "CMS", icon: FileText },
      { slug: "seo", label: "SEO & AI discovery", icon: Search },
      { slug: "reports", label: "Reports", icon: ClipboardList },
      { slug: "integrations", label: "API & Integrations", icon: Blocks },
      { slug: "automations", label: "Automations", icon: Zap },
    ],
  },
];

export const ADMIN_ITEMS: AdminNavItem[] = ADMIN_NAV.flatMap((g) => g.items);

export function adminItem(slug: string): AdminNavItem {
  return ADMIN_ITEMS.find((i) => i.slug === slug) ?? ADMIN_ITEMS[0];
}
