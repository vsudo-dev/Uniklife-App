import type { LucideIcon } from "@/components/ui/icons";
import { SLUG_PERMISSION, SLUG_TAB_PERMISSIONS } from "@/lib/platform-rbac";
import {
  Building2,
  GraduationCap,
  LayoutDashboard,
  Megaphone,
  Newspaper,
  Settings,
  ShieldCheck,
  Users,
  UsersRound,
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
   The admin console's shape — ten top-level areas.

   Overview · People · Community · Business & Directory · Learning & Events ·
   Content & Engagement · Communications · Money · Platform & Settings ·
   Security & Audit.

   Before this (2026-09-26) it was 18 entries in four groups, with the same
   thing reachable in two places (email templates inside Campaigns AND under
   Messaging; the audit log under Staff AND in Reports AND in Staff's own inner
   tab; Partner sync under Integrations AND inside API & webhooks) and
   configuration spread between Settings, Integrations and three top-level
   screens.

   PERMISSIONS ARE NOT MERGED ALONG WITH THE PAGES

   Merging screens is a navigation change, not an access change. Each tab
   carries its own permission (SLUG_TAB_PERMISSIONS in lib/platform-rbac), the
   section shows only the tabs the viewer holds, and the section itself opens
   for anyone holding ANY of them.
   =========================================================================== */

/* slug "" === /admin (Overview). Everything else is /admin/<slug>. */
export const ADMIN_NAV: AdminNavGroup[] = [
  {
    label: "Run",
    items: [
      {
        slug: "",
        label: "Overview",
        icon: LayoutDashboard,
        tabs: [
          { id: "overview", label: "Overview" },
          { id: "analytics", label: "Analytics" },
          { id: "reports", label: "Reports" },
        ],
      },
      {
        slug: "people",
        label: "People",
        icon: Users,
        tabs: [
          { id: "members", label: "Members" },
          { id: "batches", label: "Batches & plans" },
          { id: "programmes", label: "Special programmes" },
          { id: "staff", label: "Staff & roles" },
          { id: "crm", label: "CRM" },
        ],
      },
      {
        slug: "community",
        label: "Community",
        icon: UsersRound,
        tabs: [
          { id: "communities", label: "Communities" },
          { id: "groups", label: "Groups & channels" },
          { id: "moderation", label: "Moderation" },
          { id: "support", label: "Support" },
        ],
      },
      {
        slug: "business",
        label: "Business & Directory",
        icon: Building2,
        tabs: [
          { id: "businesses", label: "Businesses" },
          { id: "district-icons", label: "District icons" },
        ],
      },
      {
        slug: "learning",
        label: "Learning & Events",
        icon: GraduationCap,
        tabs: [
          { id: "courses", label: "Courses" },
          { id: "progression", label: "Progression" },
          { id: "tracker", label: "Tracker" },
          { id: "events", label: "Events" },
        ],
      },
    ],
  },
  {
    label: "Engage",
    items: [
      {
        slug: "content",
        label: "Content & Engagement",
        icon: Newspaper,
        tabs: [
          { id: "cms", label: "CMS pages" },
          { id: "showcase", label: "Home showcase" },
          { id: "seo", label: "SEO" },
        ],
      },
      {
        slug: "communications",
        label: "Communications",
        icon: Megaphone,
        tabs: [
          { id: "providers", label: "Providers" },
          { id: "email", label: "Email templates" },
          { id: "templates", label: "WhatsApp & SMS templates" },
          { id: "send", label: "Send / Notifications" },
        ],
      },
      {
        slug: "money",
        label: "Money",
        icon: Wallet,
        tabs: [
          { id: "gateways", label: "Gateways" },
          { id: "affiliate", label: "Affiliate & sales" },
          { id: "payments", label: "Payments" },
        ],
      },
    ],
  },
  {
    label: "Configure",
    items: [
      {
        slug: "platform",
        label: "Platform & Settings",
        icon: Settings,
        tabs: [
          { id: "branding", label: "Branding" },
          { id: "mobile", label: "Mobile app" },
          { id: "analytics", label: "Analytics" },
          { id: "flags", label: "Feature flags & kill-switch" },
          { id: "ai", label: "AI" },
          { id: "storage", label: "Storage" },
          { id: "database", label: "Database" },
          { id: "api", label: "API & webhooks" },
          { id: "sync", label: "Partner sync" },
          { id: "automations", label: "Automations" },
        ],
      },
      {
        slug: "security",
        label: "Security & Audit",
        icon: ShieldCheck,
        tabs: [
          { id: "auth", label: "Auth policy" },
          { id: "devices", label: "Devices & streaming" },
          { id: "audit", label: "Audit log" },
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

/* ===========================================================================
   Old URLs.

   They are in bookmarks, in links people have sent each other and in `href`s
   elsewhere in the app (lib/tracker/config.tsx, event links), so they redirect
   rather than 404. Three layers, most specific first:

     1. ADMIN_TAB_REDIRECTS     — an inner `?tab=` that moved to another place
     2. ADMIN_SECTION_REDIRECTS — a merged page's old `?section=`
     3. ADMIN_SLUG_REDIRECTS    — a retired slug

   Every other query parameter (`tab`, `user`, `event`, `new`, `status`…) is
   carried across, so /admin/tracker?tab=program lands on the Tracker's
   Programme tab and /admin/events?event=… still opens that event.
   =========================================================================== */

/** Retired slug → where it lives now. */
export const ADMIN_SLUG_REDIRECTS: Record<string, string> = {
  // → People
  users: "/admin/people?section=members",
  staff: "/admin/people?section=staff",
  crm: "/admin/people?section=crm",
  // → Community
  spaces: "/admin/community?section=communities",
  communities: "/admin/community?section=communities",
  groups: "/admin/community?section=groups",
  moderation: "/admin/community?section=moderation",
  support: "/admin/community?section=support",
  // → Business & Directory
  businesses: "/admin/business?section=businesses",
  // → Learning & Events
  tracker: "/admin/learning?section=tracker",
  events: "/admin/learning?section=events",
  // → Overview
  analytics: "/admin?section=analytics",
  reports: "/admin?section=reports",
  // → Content & Engagement
  cms: "/admin/content?section=cms",
  "feed-promo": "/admin/content?section=showcase",
  seo: "/admin/content?section=seo",
  // → Communications
  messaging: "/admin/communications?section=providers",
  "email-templates": "/admin/communications?section=email",
  notifications: "/admin/communications?section=send",
  // → Money
  finance: "/admin/money?section=gateways",
  referrals: "/admin/money?section=affiliate",
  // → Platform & Settings
  settings: "/admin/platform?section=branding",
  branding: "/admin/platform?section=branding",
  mobile: "/admin/platform?section=mobile",
  flags: "/admin/platform?section=flags",
  ai: "/admin/platform?section=ai",
  storage: "/admin/platform?section=storage",
  database: "/admin/platform?section=database",
  integrations: "/admin/platform?section=api",
  automations: "/admin/platform?section=automations",
  // → Security & Audit
  logs: "/admin/security?section=audit",
};

/** Old merged page + old `?section=` → where that tab lives now. */
export const ADMIN_SECTION_REDIRECTS: Record<string, Record<string, string>> = {
  spaces: {
    communities: "/admin/community?section=communities",
    groups: "/admin/community?section=groups",
  },
  staff: {
    staff: "/admin/people?section=staff",
    security: "/admin/security?section=auth",
    logs: "/admin/security?section=audit",
  },
  analytics: {
    analytics: "/admin?section=analytics",
    reports: "/admin?section=reports",
  },
  messaging: {
    campaigns: "/admin/communications?section=providers",
    email: "/admin/communications?section=email",
    push: "/admin/communications?section=send",
  },
  money: {
    monetization: "/admin/money?section=gateways",
  },
  settings: {
    branding: "/admin/platform?section=branding",
    mobile: "/admin/platform?section=mobile",
    content: "/admin/content?section=cms",
    seo: "/admin/content?section=seo",
    levels: "/admin/platform?section=flags",
    ai: "/admin/platform?section=ai",
    storage: "/admin/platform?section=storage",
    database: "/admin/platform?section=database",
  },
  integrations: {
    api: "/admin/platform?section=api",
    sync: "/admin/platform?section=sync",
    automations: "/admin/platform?section=automations",
  },
};

/**
 * Inner tabs that moved out of the screen they were on. Matched on the slug in
 * the address bar, the inner `?tab=`, and optionally the `?section=` it sat in.
 * The matched `tab` is dropped, since it means nothing at the destination.
 */
export const ADMIN_TAB_REDIRECTS: { slug: string; section?: string; tab: string; to: string }[] = [
  // Staff page's inner Audit logs / Security tabs → Security & Audit
  { slug: "staff", tab: "audit", to: "/admin/security?section=audit" },
  { slug: "staff", tab: "security", to: "/admin/security?section=auth" },
  { slug: "people", section: "staff", tab: "audit", to: "/admin/security?section=audit" },
  { slug: "people", section: "staff", tab: "security", to: "/admin/security?section=auth" },
  // Learning's XP tab → Progression
  { slug: "learning", tab: "xp", to: "/admin/learning?section=progression" },
  // "Levels & features" → Level matrix to Progression; flags/denials stay in Platform
  { slug: "settings", section: "levels", tab: "levels", to: "/admin/learning?section=progression" },
  { slug: "flags", tab: "levels", to: "/admin/learning?section=progression" },
  // CMS's Feed showcase tab → its own tab
  { slug: "settings", section: "content", tab: "feed", to: "/admin/content?section=showcase" },
  { slug: "cms", tab: "feed", to: "/admin/content?section=showcase" },
  { slug: "content", tab: "feed", to: "/admin/content?section=showcase" },
  // Campaigns screen's inner tabs → Communications tabs
  { slug: "messaging", section: "campaigns", tab: "email-templates", to: "/admin/communications?section=email" },
  { slug: "messaging", section: "campaigns", tab: "templates", to: "/admin/communications?section=templates" },
  { slug: "communications", tab: "email-templates", to: "/admin/communications?section=email" },
  // Monetization's Revenue tab → Overview → Reports
  { slug: "money", tab: "revenue", to: "/admin?section=reports" },
  { slug: "finance", tab: "revenue", to: "/admin?section=reports" },
  // API & webhooks' duplicate Partner sync tab → the Partner sync tab
  { slug: "integrations", tab: "partner-sync", to: "/admin/platform?section=sync" },
  { slug: "platform", section: "api", tab: "partner-sync", to: "/admin/platform?section=sync" },
];

type Params = Record<string, string | string[] | undefined> | URLSearchParams;

function get(params: Params, key: string): string | null {
  if (params instanceof URLSearchParams) return params.get(key);
  const v = params[key];
  return Array.isArray(v) ? (v[0] ?? null) : (v ?? null);
}

function entries(params: Params): [string, string][] {
  if (params instanceof URLSearchParams) return [...params.entries()];
  return Object.entries(params).flatMap(([k, v]) =>
    v == null ? [] : Array.isArray(v) ? v.map((x) => [k, x] as [string, string]) : [[k, v] as [string, string]],
  );
}

/**
 * Where an admin URL should be redirected to, or null if it is current.
 *
 * Pure, so it is unit-tested; the page calls it with the request's params.
 */
export function resolveAdminRedirect(slug: string, params: Params = {}): string | null {
  const section = get(params, "section");
  const tab = get(params, "tab");

  let target: string | null = null;
  let dropTab = false;

  const tabRule =
    tab != null
      ? ADMIN_TAB_REDIRECTS.find((r) => r.slug === slug && r.tab === tab && (r.section == null || r.section === section))
      : undefined;
  if (tabRule) {
    target = tabRule.to;
    dropTab = true;
  } else if (section != null && ADMIN_SECTION_REDIRECTS[slug]?.[section]) {
    target = ADMIN_SECTION_REDIRECTS[slug][section];
  } else if (ADMIN_SLUG_REDIRECTS[slug]) {
    target = ADMIN_SLUG_REDIRECTS[slug];
  }
  if (!target) return null;

  const [path, query = ""] = target.split("?");
  const out = new URLSearchParams(query);
  for (const [k, v] of entries(params)) {
    if (k === "section") continue;
    if (k === "tab" && dropTab) continue;
    if (!out.has(k)) out.append(k, v);
  }
  const qs = out.toString();
  return qs ? `${path}?${qs}` : path;
}
