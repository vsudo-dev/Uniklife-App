import type { LucideIcon } from "@/components/ui/icons";
import { SLUG_PERMISSION, SLUG_TAB_PERMISSIONS } from "@/lib/platform-rbac";
import {
  Zap,
  BarChart3,
  Building2,
  CalendarDays,
  Contact,
  GraduationCap,
  LayoutDashboard,
  LifeBuoy,
  Megaphone,
  ShieldAlert,
  ShieldCheck,
  Settings,
  Target,
  UsersRound,
  Users,
  Wallet,
} from "@/components/ui/icons";

export type AdminNavItem = {
  slug: string;
  label: string;
  icon: LucideIcon;
  /**
   * Tabs inside a merged section, when it has any.
   *
   * This lives here rather than in the section component because the access
   * check needs it too: a section that merges areas with DIFFERENT permissions
   * must not become a way to see all of them. See `sectionPermissions`.
   */
  tabs?: AdminNavTab[];
};

export type AdminNavTab = { id: string; label: string };

export type AdminNavGroup = { label: string; items: AdminNavItem[] };

/* ===========================================================================
   The admin console's shape.

   This was 32 entries across four groups, with "Config" alone holding eleven —
   Branding, Mobile App, Feed showcase, Levels & features, Database, Storage,
   CMS, SEO, Reports, API & Integrations and Automations, each a top-level
   destination. Finding a setting meant knowing which of the eleven someone had
   filed it under, and "Feed showcase" was not even its own screen: it rendered
   `<CmsAdmin defaultTab="feed" />`, the CMS section's own tab given a second
   entry in the sidebar.

   Now: related work sits together, and everything that configures the platform
   is under Settings.

   PERMISSIONS ARE NOT MERGED ALONG WITH THE PAGES

   Merging screens is a navigation change, not an access change. Staff & roles,
   Security and Audit logs share a page now but remain `staff.view`,
   `security.view` and `audit.view` — three separate grants, which migrations
   0219-0223 exist to keep apart. So each tab carries its own permission, the
   section shows only the tabs the viewer holds, and the section itself opens
   for anyone holding ANY of them. Holding `staff.view` gets you the Staff tab
   and nothing else on that page.
   =========================================================================== */

/* slug "" === /admin (Overview). Everything else is /admin/<slug>. */
export const ADMIN_NAV: AdminNavGroup[] = [
  {
    label: "Platform",
    items: [
      { slug: "", label: "Overview", icon: LayoutDashboard },
      { slug: "users", label: "Users", icon: Users },
      { slug: "businesses", label: "Businesses", icon: Building2 },
      {
        slug: "spaces",
        label: "Spaces",
        icon: UsersRound,
        tabs: [
          { id: "communities", label: "Communities" },
          { id: "groups", label: "Groups & channels" },
        ],
      },
      { slug: "learning", label: "Learning", icon: GraduationCap },
      { slug: "events", label: "Events", icon: CalendarDays },
      { slug: "tracker", label: "Tracker", icon: Target },
    ],
  },
  {
    label: "Operations",
    items: [
      { slug: "moderation", label: "Moderation", icon: ShieldAlert },
      { slug: "support", label: "Support", icon: LifeBuoy },
      { slug: "crm", label: "CRM", icon: Contact },
      {
        slug: "staff",
        label: "Staff & access",
        icon: ShieldCheck,
        tabs: [
          { id: "staff", label: "Staff & roles" },
          { id: "security", label: "Security" },
          { id: "logs", label: "Audit logs" },
        ],
      },
    ],
  },
  {
    label: "Growth",
    items: [
      {
        slug: "analytics",
        label: "Analytics & reports",
        icon: BarChart3,
        tabs: [
          { id: "analytics", label: "Analytics" },
          { id: "reports", label: "Reports" },
        ],
      },
      {
        slug: "messaging",
        label: "Messaging",
        icon: Megaphone,
        tabs: [
          { id: "campaigns", label: "Campaigns" },
          { id: "email", label: "Email templates" },
          { id: "push", label: "Notifications" },
        ],
      },
      {
        slug: "money",
        label: "Money",
        icon: Wallet,
        tabs: [
          { id: "monetization", label: "Payments & gateways" },
          { id: "affiliate", label: "Affiliate" },
        ],
      },
    ],
  },
  {
    label: "Configure",
    items: [
      {
        slug: "settings",
        label: "Settings",
        icon: Settings,
        tabs: [
          { id: "branding", label: "Branding" },
          { id: "mobile", label: "Mobile app" },
          { id: "content", label: "Content & CMS" },
          { id: "seo", label: "SEO" },
          { id: "levels", label: "Levels & features" },
          { id: "ai", label: "AI" },
          { id: "storage", label: "Storage" },
          { id: "database", label: "Database" },
        ],
      },
      {
        slug: "integrations",
        label: "Integrations",
        icon: Zap,
        tabs: [
          { id: "api", label: "API & webhooks" },
          { id: "sync", label: "Partner sync" },
          { id: "automations", label: "Automations" },
        ],
      },
    ],
  },
];

export const ADMIN_ITEMS: AdminNavItem[] = ADMIN_NAV.flatMap((g) => g.items);

export function adminItem(slug: string): AdminNavItem {
  return ADMIN_ITEMS.find((i) => i.slug === slug) ?? ADMIN_ITEMS[0];
}

/**
 * The tabs of `slug` that `can` allows, in nav order.
 *
 * Permissions come from `SLUG_TAB_PERMISSIONS` in the RBAC module, not from
 * here, so the tab strip and `canAccessAdminSlug` can never drift apart. A tab
 * with no entry there is treated as requiring the section's own permission,
 * which fails closed rather than open.
 */
export function visibleTabs(slug: string, can: (perm: string) => boolean): AdminNavTab[] {
  const item = ADMIN_ITEMS.find((i) => i.slug === slug);
  if (!item?.tabs?.length) return [];
  const perms = SLUG_TAB_PERMISSIONS[slug] ?? {};
  return item.tabs.filter((t) => can(perms[t.id] ?? SLUG_PERMISSION[slug] ?? "admin.access"));
}

/**
 * Where a retired slug now lives.
 *
 * The old URLs are in bookmarks, in links people have sent each other and in
 * the odd `href` elsewhere in the app, so they redirect rather than 404. The
 * value is a path with the tab already selected, which is why the tab ids above
 * are worth pinning down.
 */
export const ADMIN_SLUG_REDIRECTS: Record<string, string> = {
  communities: "/admin/spaces?section=communities",
  groups: "/admin/spaces?section=groups",
  security: "/admin/staff?section=security",
  logs: "/admin/staff?section=logs",
  reports: "/admin/analytics?section=reports",
  communications: "/admin/messaging?section=campaigns",
  "email-templates": "/admin/messaging?section=email",
  notifications: "/admin/messaging?section=push",
  finance: "/admin/money?section=monetization",
  referrals: "/admin/money?section=affiliate",
  branding: "/admin/settings?section=branding",
  mobile: "/admin/settings?section=mobile",
  cms: "/admin/settings?section=content",
  "feed-promo": "/admin/settings?section=content",
  seo: "/admin/settings?section=seo",
  flags: "/admin/settings?section=levels",
  ai: "/admin/settings?section=ai",
  storage: "/admin/settings?section=storage",
  database: "/admin/settings?section=database",
  automations: "/admin/integrations?section=automations",
};
