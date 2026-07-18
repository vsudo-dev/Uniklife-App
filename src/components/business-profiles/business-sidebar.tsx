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
  GraduationCap,
  Inbox,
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
  tab?: string;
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
      { id: "feed", label: "Business feed", icon: Newspaper, tab: "feed" },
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
      <button
        type="button"
        aria-label="Close menu"
        tabIndex={open && !isDesktop ? 0 : -1}
        className={cn(
          "fixed inset-0 z-40 bg-ink/40 backdrop-blur-[2px] transition-opacity lg:hidden",
          open ? "opacity-100" : "pointer-events-none opacity-0",
        )}
        onClick={onClose}
      />

      <aside
        className={cn(
          "ub-biz-sidebar flex h-dvh w-[min(17.5rem,88vw)] shrink-0 flex-col border-r border-line bg-card",
          "fixed inset-y-0 left-0 z-50 transition-transform duration-200 ease-[cubic-bezier(0.22,1,0.36,1)]",
          open ? "translate-x-0 shadow-lift" : "-translate-x-full",
          "lg:static lg:z-auto lg:w-[15.5rem] lg:translate-x-0 lg:shadow-none",
        )}
        aria-hidden={!drawerActive}
        {...(!drawerActive ? { inert: true } : {})}
      >
        {/* Top: back + brand */}
        <div className="shrink-0 space-y-3 border-b border-line px-3 pt-[max(0.85rem,env(safe-area-inset-top))] pb-3">
          <div className="flex items-center gap-2">
            <Link
              href="/businesses"
              onClick={handleNav}
              className="flex size-9 items-center justify-center rounded-xl border border-line bg-bg text-ink-2 transition hover:bg-card-2 hover:text-ink active:scale-95"
              title="All businesses"
            >
              <ArrowLeft className="size-4" />
            </Link>
            <div className="min-w-0 flex-1">
              <p className="text-[10px] font-bold tracking-[0.08em] text-brand uppercase">
                Workspace
              </p>
              <p className="truncate text-[12px] font-semibold text-ink-3">CRM · Commerce · Growth</p>
            </div>
            <button
              type="button"
              onClick={onClose}
              className="flex size-9 items-center justify-center rounded-xl border border-line text-ink-3 transition hover:bg-card-2 hover:text-ink lg:hidden"
              aria-label="Close navigation"
            >
              <X className="size-4" />
            </button>
          </div>

          {/* Active business card */}
          <div className="rounded-2xl border border-line bg-bg/80 p-2.5">
            <div className="flex items-center gap-2.5">
              <Avatar
                name={business.name}
                src={business.logoUrl || undefined}
                size={40}
                shape="squircle"
              />
              <div className="min-w-0 flex-1">
                <p className="flex items-center gap-1 truncate text-[13px] font-extrabold tracking-tight text-ink">
                  <span className="truncate">{business.name}</span>
                  {business.verified && <Verified className="size-3.5 shrink-0" />}
                </p>
                <p className="truncate text-[11px] font-medium text-ink-3">
                  {roleLabel(business.role)} · {planLabel(business.planKey)}
                </p>
              </div>
            </div>
            <div className="mt-2.5">
              <BusinessSwitcher />
            </div>
          </div>
        </div>

        {/* Nav groups */}
        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-2.5 py-3 scrollbar-thin">
          <div className="flex flex-col gap-5">
            {BIZ_NAV_GROUPS.map((group) => (
              <div key={group.label}>
                <p className="mb-1.5 px-2.5 text-[10px] font-bold tracking-[0.08em] text-ink-3 uppercase">
                  {group.label}
                </p>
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
                          "group flex min-h-10 items-center gap-2.5 rounded-xl px-2.5 py-2 text-[13px] font-semibold transition",
                          active
                            ? "bg-brand text-white shadow-sm"
                            : "text-ink-2 hover:bg-bg hover:text-ink",
                        )}
                      >
                        <span
                          className={cn(
                            "flex size-7 shrink-0 items-center justify-center rounded-lg transition",
                            active
                              ? "bg-white/15 text-white"
                              : "bg-card-2 text-ink-3 group-hover:text-ink-2",
                          )}
                        >
                          <Icon className="size-[15px]" strokeWidth={active ? 2.25 : 1.9} />
                        </span>
                        <span className="truncate">{item.label}</span>
                      </Link>
                    );
                  })}
                </nav>
              </div>
            ))}
          </div>
        </div>

        <div className="shrink-0 border-t border-line p-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
          <Link
            href="/home"
            onClick={handleNav}
            className="flex min-h-10 items-center justify-center gap-2 rounded-xl border border-line bg-bg px-3 text-[12px] font-bold text-ink-2 transition hover:border-line-strong hover:bg-card-2 hover:text-ink"
          >
            <ArrowLeft className="size-3.5" /> Personal app
          </Link>
        </div>
      </aside>
    </>
  );
}
