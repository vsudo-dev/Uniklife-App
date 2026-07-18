"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import type { LucideIcon } from "lucide-react";
import {
  ArrowLeft,
  BarChart3,
  Briefcase,
  Building2,
  CalendarDays,
  FileText,
  FolderOpen,
  Inbox,
  GraduationCap,
  LayoutDashboard,
  Newspaper,
  Package,
  PenLine,
  Settings,
  ShoppingBag,
  Sparkles,
  Star,
  Store,
  Users,
  UsersRound,
  Wallet,
  X,
} from "lucide-react";
import { Avatar } from "@/components/ui/avatar";
import { Verified } from "@/components/ui/badge";
import { planLabel, roleLabel, type MyBusiness } from "@/lib/business-profiles";
import { cn } from "@/lib/utils";
import { BusinessSwitcher } from "./business-switcher";

export type BizNavItem = {
  id: string;
  label: string;
  icon: LucideIcon;
  tab?: string; // workspace query tab; omit = dashboard
};

export const BIZ_NAV_GROUPS: { label: string; items: BizNavItem[] }[] = [
  {
    label: "Overview",
    items: [
      { id: "dashboard", label: "Dashboard", icon: LayoutDashboard },
      { id: "edit", label: "Edit business", icon: PenLine, tab: "edit" },
      { id: "public", label: "Public page", icon: Building2, tab: "public" },
    ],
  },
  {
    label: "Commerce",
    items: [
      { id: "marketplace", label: "Marketplace", icon: Store, tab: "marketplace" },
      { id: "catalog", label: "Catalogue", icon: Package, tab: "catalog" },
      { id: "products", label: "Products", icon: ShoppingBag, tab: "products" },
      { id: "services", label: "Services", icon: Briefcase, tab: "services" },
      { id: "enquiries", label: "Enquiries", icon: Inbox, tab: "enquiries" },
      { id: "rfqs", label: "RFQs & quotes", icon: FileText, tab: "rfqs" },
    ],
  },
  {
    label: "Growth",
    items: [
      { id: "feed", label: "Business feed", icon: FileText, tab: "feed" },
      { id: "crm", label: "CRM & leads", icon: Users, tab: "crm" },
      { id: "followers", label: "Followers", icon: Users, tab: "followers" },
      { id: "reviews", label: "Reviews", icon: Star, tab: "reviews" },
      { id: "content", label: "Content", icon: Newspaper, tab: "content" },
      { id: "community", label: "Communities", icon: UsersRound, tab: "community" },
      { id: "team", label: "Team", icon: UsersRound, tab: "team" },
      { id: "events", label: "Events", icon: CalendarDays, tab: "events" },
      { id: "learning", label: "Learning", icon: GraduationCap, tab: "learning" },
    ],
  },
  {
    label: "Insights",
    items: [
      { id: "analytics", label: "Analytics", icon: BarChart3, tab: "analytics" },
      { id: "ai", label: "AI Assistant", icon: Sparkles, tab: "ai" },
    ],
  },
  {
    label: "Account",
    items: [
      { id: "documents", label: "Documents", icon: FolderOpen, tab: "documents" },
      { id: "subscription", label: "Subscription", icon: Wallet, tab: "subscription" },
      { id: "billing", label: "Billing", icon: Wallet, tab: "billing" },
      { id: "settings", label: "Settings", icon: Settings, tab: "settings" },
    ],
  },
];

export function workspaceHref(slug: string, tab?: string) {
  if (!tab || tab === "dashboard") return `/businesses/${slug}/workspace`;
  return `/businesses/${slug}/workspace?tab=${tab}`;
}

export function BusinessSidebar({
  business,
  open = false,
  onClose,
}: {
  business: MyBusiness;
  /** Mobile/tablet drawer open state (ignored on lg+) */
  open?: boolean;
  onClose?: () => void;
}) {
  const pathname = usePathname();
  const search = useSearchParams();
  const tab = search.get("tab") || "dashboard";
  const slug = business.slug;
  const [isDesktop, setIsDesktop] = useState(false);

  useEffect(() => {
    const mq = window.matchMedia("(min-width: 1024px)");
    const sync = () => setIsDesktop(mq.matches);
    sync();
    mq.addEventListener("change", sync);
    return () => mq.removeEventListener("change", sync);
  }, []);

  const drawerActive = isDesktop || open;

  function handleNav() {
    onClose?.();
  }

  return (
    <>
      {/* Scrim — phone & tablet only */}
      <button
        type="button"
        aria-label="Close menu"
        tabIndex={open && !isDesktop ? 0 : -1}
        className={cn(
          "fixed inset-0 z-40 bg-black/45 backdrop-blur-[2px] transition-opacity lg:hidden",
          open ? "opacity-100" : "pointer-events-none opacity-0",
        )}
        onClick={onClose}
      />

      <aside
        className={cn(
          "flex h-dvh w-[min(18rem,88vw)] shrink-0 flex-col border-r border-line/70 bg-card/95 backdrop-blur-md",
          /* Mobile/tablet: off-canvas drawer */
          "fixed inset-y-0 left-0 z-50 transition-transform duration-200 ease-[cubic-bezier(0.22,1,0.36,1)]",
          open ? "translate-x-0 shadow-lift" : "-translate-x-full",
          /* Desktop: always visible in flow */
          "lg:static lg:z-auto lg:w-[272px] lg:translate-x-0 lg:bg-card/40 lg:shadow-none lg:backdrop-blur-sm",
        )}
        aria-hidden={!drawerActive}
        {...(!drawerActive ? { inert: true } : {})}
      >
        {/* Brand + switcher */}
        <div className="shrink-0 space-y-3 border-b border-line/60 px-3.5 pt-[max(1rem,env(safe-area-inset-top))] pb-3">
          <div className="flex items-center gap-2 px-0.5">
            <Link
              href="/businesses"
              onClick={handleNav}
              className="flex size-9 items-center justify-center rounded-lg text-ink-3 transition hover:bg-card-2 hover:text-ink active:scale-95"
              title="All businesses"
            >
              <ArrowLeft className="size-4" />
            </Link>
            <div className="min-w-0 flex-1">
              <p className="truncate text-[10px] font-bold tracking-wide text-ink-3 uppercase">
                Business workspace
              </p>
            </div>
            <button
              type="button"
              onClick={onClose}
              className="flex size-9 items-center justify-center rounded-lg text-ink-3 transition hover:bg-card-2 hover:text-ink lg:hidden"
              aria-label="Close navigation"
            >
              <X className="size-4" />
            </button>
          </div>

          <div className="flex items-center gap-2.5 rounded-2xl border border-line bg-card p-2.5 shadow-soft">
            <Avatar
              name={business.name}
              src={business.logoUrl || undefined}
              size={40}
              shape="squircle"
            />
            <div className="min-w-0 flex-1">
              <p className="flex items-center gap-1 truncate text-[13px] font-bold">
                <span className="truncate">{business.name}</span>
                {business.verified && <Verified className="size-3.5 shrink-0" />}
              </p>
              <p className="truncate text-[10px] text-ink-3">
                {roleLabel(business.role)} · {planLabel(business.planKey)}
              </p>
            </div>
          </div>

          <BusinessSwitcher />
        </div>

        {/* Nav */}
        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-2.5 py-3 scrollbar-thin">
          <div className="flex flex-col gap-4">
            {BIZ_NAV_GROUPS.map((group) => (
              <div key={group.label}>
                <p className="section-label mb-1 px-2">{group.label}</p>
                <nav className="flex flex-col gap-0.5">
                  {group.items.map((item) => {
                    const href =
                      item.id === "public"
                        ? `/business/${slug}`
                        : workspaceHref(slug, item.tab);
                    const active =
                      item.id === "public"
                        ? pathname.startsWith(`/business/${slug}`)
                        : (item.tab || "dashboard") === tab;
                    const Icon = item.icon;
                    return (
                      <Link
                        key={item.id}
                        href={href}
                        onClick={handleNav}
                        className={cn(
                          "group flex min-h-11 items-center gap-2.5 rounded-xl px-2.5 py-2 text-[13px] font-semibold transition active:scale-[0.99] lg:min-h-0",
                          active
                            ? "bg-market/12 text-market shadow-soft"
                            : "text-ink-2 hover:bg-card-2 hover:text-ink",
                        )}
                      >
                        <span
                          className={cn(
                            "flex size-8 shrink-0 items-center justify-center rounded-lg transition",
                            active
                              ? "bg-market/15 text-market"
                              : "bg-card-2 text-ink-3 group-hover:text-ink-2",
                          )}
                        >
                          <Icon className="size-4" strokeWidth={active ? 2.2 : 1.9} />
                        </span>
                        {item.label}
                      </Link>
                    );
                  })}
                </nav>
              </div>
            ))}
          </div>
        </div>

        <div className="shrink-0 border-t border-line/60 p-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
          <Link
            href="/home"
            onClick={handleNav}
            className="flex min-h-11 items-center gap-2 rounded-xl px-2.5 py-2 text-[12px] font-semibold text-ink-3 transition hover:bg-card-2 hover:text-ink lg:min-h-0"
          >
            <ArrowLeft className="size-3.5" /> Back to personal app
          </Link>
        </div>
      </aside>
    </>
  );
}
