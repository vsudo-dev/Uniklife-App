"use client";

import { useEffect, useState } from "react";
import {
  ChevronLeft,
  ChevronRight,
  Plus,
  Search,
  ShieldCheck,
  Sparkles,
} from "lucide-react";
import { usePathname } from "next/navigation";
import { Avatar } from "@/components/ui/avatar";
import {
  guestNav,
  primaryNav,
  sidebarGroups,
  youNav,
  type NavGroup,
  type NavItem,
} from "@/lib/nav";
import { openCreateMenu, openPalette, toggleSidebar, useStore } from "@/lib/store";
import { useT } from "@/components/i18n/use-t";
import { isBusinessWorkspacePath } from "@/lib/business-mode";
import { fetchMyStaffAccess, hasPermission } from "@/lib/platform-rbac";
import { btn } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { useMyTier } from "@/lib/tier-tag";
import { FastLink, useNav } from "./nav-progress";
import { Logo, Wordmark } from "./logo";
import { NavScrollArea } from "./nav-scroll-area";

function liveBadge(href: string, unreadMsg: number, unreadNotif: number): number | undefined {
  if (href === "/messages" && unreadMsg > 0) return unreadMsg;
  if (href === "/notifications" && unreadNotif > 0) return unreadNotif;
  return undefined;
}

function Item({
  item,
  collapsed,
  badge,
}: {
  item: NavItem;
  collapsed: boolean;
  badge?: number;
}) {
  const { isActive, prefetch } = useNav();
  const t = useT();
  const active = isActive(item.href);
  const Icon = item.icon;
  const label = t(item.label);
  const count = badge ?? item.badge;

  if (collapsed) {
    return (
      <FastLink
        href={item.href}
        title={label}
        aria-label={label}
        aria-current={active ? "page" : undefined}
        onPointerEnter={() => prefetch(item.href)}
        className={cn(
          "relative mx-auto flex size-10 items-center justify-center rounded-[12px]",
          "transition-all duration-150 ease-out",
          active
            ? cn(item.tint, "shadow-soft ring-1 ring-black/[0.04] dark:ring-white/[0.06]")
            : "text-ink-3 hover:bg-card-2/80 hover:text-ink",
        )}
      >
        <Icon
          className={cn("size-[18px]", active ? item.accent : undefined)}
          strokeWidth={active ? 2.2 : 1.8}
        />
        {count != null && count > 0 && (
          <span className="absolute top-1.5 right-1.5 size-2 rounded-full bg-brand ring-2 ring-[var(--rail-bg)]" />
        )}
      </FastLink>
    );
  }

  return (
    <FastLink
      href={item.href}
      aria-current={active ? "page" : undefined}
      onPointerEnter={() => prefetch(item.href)}
      className={cn(
        "group relative flex h-9 items-center gap-2.5 rounded-[12px] px-2.5",
        "text-[13.5px] tracking-[-0.012em] transition-all duration-150 ease-out",
        active
          ? "bg-card font-semibold text-ink shadow-soft ring-1 ring-black/[0.04] dark:ring-white/[0.06]"
          : "font-medium text-ink-2 hover:bg-card-2/70 hover:text-ink",
      )}
    >
      {/* Brand edge indicator */}
      <span
        aria-hidden
        className={cn(
          "absolute left-0 top-1/2 h-4 w-[3px] -translate-y-1/2 rounded-full transition-all duration-150",
          active ? "bg-brand opacity-100" : "opacity-0",
        )}
      />
      <span
        className={cn(
          "flex size-7 shrink-0 items-center justify-center rounded-[9px] transition-colors",
          active ? item.tint : "bg-transparent group-hover:bg-card/60",
        )}
      >
        <Icon
          className={cn(
            "size-[16px]",
            active ? item.accent : "text-ink-3 group-hover:text-ink-2",
          )}
          strokeWidth={active ? 2.15 : 1.75}
        />
      </span>
      <span className="min-w-0 flex-1 truncate">{label}</span>
      {count != null && count > 0 && (
        <span
          className={cn(
            "min-w-[1.35rem] rounded-full px-1.5 py-0.5 text-center text-[10px] font-bold tabular-nums",
            active
              ? "bg-brand text-white"
              : "bg-brand-soft text-brand",
          )}
        >
          {count > 99 ? "99+" : count}
        </span>
      )}
    </FastLink>
  );
}

/**
 * One labelled section. `group` carries the icon shown beside the heading —
 * the divider above it is what separates sections when the rail is collapsed
 * and headings are gone.
 */
function Group({
  group,
  items,
  collapsed,
  unreadMsg,
  unreadNotif,
  divider,
}: {
  group?: NavGroup;
  items: NavItem[];
  collapsed: boolean;
  unreadMsg: number;
  unreadNotif: number;
  /** Rule above the block. Defaults on for labelled groups, off for the first. */
  divider?: boolean;
}) {
  const t = useT();
  const GroupIcon = group?.icon;
  const label = group ? t(group.label) : undefined;
  const showDivider = divider ?? !!group;

  return (
    <div className="space-y-0.5">
      {showDivider && (
        <div
          aria-hidden
          className={cn("bg-line/70", collapsed ? "mx-auto my-2.5 h-px w-6" : "mx-2.5 mt-3.5 h-px")}
        />
      )}
      {group && !collapsed && (
        <p className="flex items-center gap-1.5 px-2.5 pt-2.5 pb-1.5 text-[10.5px] font-semibold uppercase tracking-[0.08em] text-ink-3">
          {GroupIcon && <GroupIcon className="size-3 shrink-0" strokeWidth={2.2} aria-hidden />}
          {label}
        </p>
      )}
      <nav className="flex flex-col gap-0.5" aria-label={label ?? "Primary"}>
        {items.map((item) => (
          <Item
            key={item.href}
            item={item}
            collapsed={collapsed}
            badge={liveBadge(item.href, unreadMsg, unreadNotif)}
          />
        ))}
      </nav>
    </div>
  );
}

/**
 * Modern product sidebar — glass surface, brand-active, feature-tinted icons.
 * Soft elevation + crisp geometry (design system v3.2).
 */
export function Sidebar() {
  const tier = useMyTier();
  const t = useT();
  const pathname = usePathname();
  const collapsed = useStore((s) => s.sidebarCollapsed);
  const unreadNotif = useStore((s) => s.notifications.filter((n) => !n.read).length);
  const unreadMsg = useStore((s) => Object.values(s.conv).reduce((n, c) => n + (c.unread ?? 0), 0));
  const authUser = useStore((s) => s.authUser);
  const profile = useStore((s) => s.userProfile);
  /** Admin console only for platform staff / owners — never all members. */
  const [showAdmin, setShowAdmin] = useState(false);

  useEffect(() => {
    let active = true;
    if (!authUser?.id) {
      setShowAdmin(false);
      return;
    }
    void fetchMyStaffAccess(authUser.id).then((access) => {
      if (!active) return;
      // Staff row + admin.access (or *). Not shown for regular platform members.
      const allowed =
        access.ok &&
        (hasPermission(access.permissions, "admin.access") ||
          hasPermission(access.permissions, "*"));
      setShowAdmin(!!allowed);
    });
    return () => {
      active = false;
    };
  }, [authUser?.id]);

  if (isBusinessWorkspacePath(pathname)) return null;

  const signedIn = !!authUser?.id;
  const homeHref = signedIn ? "/home" : "/explore";
  const displayName =
    profile.name?.trim() || authUser?.name?.trim() || authUser?.email?.split("@")[0] || "Member";
  const handle = profile.handle?.trim();
  const headline =
    profile.role && profile.company
      ? `${profile.role} · ${profile.company}`
      : profile.role || profile.company || (handle ? `@${handle}` : "Profile");

  return (
    <aside
      className={cn(
        "ub-sidebar sticky top-0 hidden h-dvh shrink-0 flex-col lg:flex",
        "transition-[width] duration-200 ease-[cubic-bezier(0.22,1,0.36,1)]",
        collapsed ? "w-[72px]" : "w-[268px]",
      )}
    >
      {/* Brand row */}
      <div
        className={cn(
          "flex shrink-0 items-center",
          collapsed ? "h-[60px] flex-col justify-center gap-0 px-0" : "h-[60px] justify-between gap-2 px-3.5",
        )}
      >
        {collapsed ? (
          <FastLink href={homeHref} aria-label="Home" className="rounded-[12px]">
            <Logo size={32} />
          </FastLink>
        ) : (
          <>
            <FastLink href={homeHref} className="min-w-0">
              <Wordmark />
            </FastLink>
            <button
              type="button"
              onClick={toggleSidebar}
              aria-label="Collapse sidebar"
              className={cn(
                "flex size-8 items-center justify-center rounded-[10px]",
                "text-ink-3 transition-colors hover:bg-card-2 hover:text-ink",
              )}
            >
              <ChevronLeft className="size-4" strokeWidth={2} />
            </button>
          </>
        )}
      </div>

      {/* Create + Search — members only */}
      {signedIn ? (
        <div className={cn("shrink-0", collapsed ? "px-2.5 pb-2" : "px-3 pb-2")}>
          {collapsed ? (
            <div className="flex flex-col items-center gap-1.5">
              <button
                type="button"
                onClick={toggleSidebar}
                aria-label="Expand sidebar"
                className="mb-0.5 flex size-8 items-center justify-center rounded-[10px] text-ink-3 hover:bg-card-2 hover:text-ink"
              >
                <ChevronRight className="size-4" strokeWidth={2} />
              </button>
              <button
                type="button"
                onClick={openCreateMenu}
                aria-label={t("Create")}
                title={t("Create")}
                className={cn(
                  "flex size-10 items-center justify-center rounded-[12px]",
                  "bg-gradient-to-br from-brand via-brand to-ai text-white",
                  "shadow-glow transition hover:brightness-110 active:scale-[0.97]",
                )}
              >
                <Plus className="size-[18px]" strokeWidth={2.5} />
              </button>
              <button
                type="button"
                onClick={openPalette}
                aria-label={t("Search")}
                title={t("Search")}
                className="flex size-10 items-center justify-center rounded-[12px] text-ink-3 transition hover:bg-card-2 hover:text-ink"
              >
                <Search className="size-[18px]" strokeWidth={1.9} />
              </button>
            </div>
          ) : (
            <div className="flex flex-col gap-2">
              <button
                type="button"
                onClick={openCreateMenu}
                className={cn(
                  "flex h-9 w-full items-center justify-center gap-1.5 rounded-[12px]",
                  "bg-gradient-to-r from-brand via-brand to-ai",
                  "text-[13.5px] font-semibold text-white tracking-[-0.01em]",
                  "shadow-glow transition hover:brightness-110 active:scale-[0.985]",
                )}
              >
                <Plus className="size-4" strokeWidth={2.5} />
                {t("Create")}
              </button>
              <button
                type="button"
                onClick={openPalette}
                className={cn(
                  "flex h-9 w-full items-center gap-2 rounded-[12px] px-2.5",
                  "border border-line bg-card/70 text-[13px] font-medium text-ink-3",
                  "shadow-soft transition hover:border-line-strong hover:bg-card hover:text-ink",
                )}
              >
                <Search className="size-3.5 shrink-0" strokeWidth={2} />
                <span className="flex-1 text-left">{t("Search")}</span>
                <kbd className="rounded-md border border-line bg-card-2/80 px-1.5 py-0.5 font-mono text-[10px] font-medium text-ink-3">
                  ⌘K
                </kbd>
              </button>
            </div>
          )}
        </div>
      ) : (
        <div className={cn("shrink-0", collapsed ? "px-2.5 pb-2" : "px-3 pb-2")}>
          {!collapsed && (
            <div className="space-y-2 rounded-[14px] border border-line bg-card-2/40 p-3">
              <p className="text-[12px] font-semibold leading-snug text-ink">
                Sign in to open your feed, messages and workspace
              </p>
              <FastLink href="/login?next=/home" className={cn(btn("primary", "sm"), "w-full justify-center")}>
                Sign in
              </FastLink>
              <FastLink href="/signup" className={cn(btn("soft", "sm"), "w-full justify-center")}>
                Join free
              </FastLink>
            </div>
          )}
        </div>
      )}

      {/* Nav scroll — fades + thin track + “More” when options continue below */}
      <NavScrollArea contentClassName={collapsed ? "px-2" : "px-2.5"}>
        <div className="pb-5">
          {signedIn ? (
            <>
              {/* Home + Explore sit above the first divider, ungrouped. */}
              <Group
                items={primaryNav}
                collapsed={collapsed}
                unreadMsg={unreadMsg}
                unreadNotif={unreadNotif}
              />
              {sidebarGroups.map((group) => (
                <Group
                  key={group.id}
                  group={group}
                  items={group.items}
                  collapsed={collapsed}
                  unreadMsg={unreadMsg}
                  unreadNotif={unreadNotif}
                />
              ))}
              {/* Business switcher lives in the topbar now — one switcher,
                  visible from every page including the ones with no sidebar. */}
              <Group
                items={youNav}
                collapsed={collapsed}
                unreadMsg={unreadMsg}
                unreadNotif={unreadNotif}
                divider
              />
            </>
          ) : (
            <Group
              items={guestNav}
              collapsed={collapsed}
              unreadMsg={0}
              unreadNotif={0}
            />
          )}
        </div>
      </NavScrollArea>

      {/* Footer */}
      <div
        className={cn(
          "shrink-0 space-y-1.5 border-t border-line/80",
          collapsed ? "p-2" : "p-2.5",
        )}
      >
        {/* Upgrade card.

            Previously rendered on `!collapsed` alone — no plan check at all — so a
            Pro subscriber was told to "Upgrade to Pro" and a Max subscriber was
            told to upgrade to a tier they already had. It now reads the real
            entitlement (my_plan, which covers subscriptions AND comps) and
            disappears entirely at the top tier: there is nothing to sell someone
            on Max, and a dead upsell is worse than empty space. */}
        {!collapsed && tier && tier.planKey !== "max" && (
          <FastLink
            href="/pricing"
            className={cn(
              "group flex items-start gap-2.5 rounded-[14px] px-2.5 py-2.5",
              "bg-gradient-to-br from-brand-soft via-brand-soft to-ai/10",
              "ring-1 ring-brand/10 transition hover:ring-brand/20",
            )}
          >
            <span className="mt-0.5 flex size-8 shrink-0 items-center justify-center rounded-[10px] bg-gradient-to-br from-brand to-ai text-white shadow-soft">
              <Sparkles className="size-3.5" strokeWidth={2.2} />
            </span>
            <span className="min-w-0 pt-0.5">
              <span className="block text-[12.5px] font-semibold tracking-tight text-ink">
                {tier.planKey === "pro" ? "Upgrade to Max" : "Upgrade to Pro"}
              </span>
              <span className="mt-0.5 block text-[11px] leading-snug text-ink-2">
                {tier.planKey === "pro"
                  ? "Higher limits & unlimited AI"
                  : "AI matching & priority RFQs"}
              </span>
            </span>
          </FastLink>
        )}

        {collapsed ? (
          <div className="flex flex-col items-center gap-1.5">
            {showAdmin && (
              <FastLink
                href="/admin"
                title={t("Admin console")}
                className="flex size-10 items-center justify-center rounded-[12px] text-ink-3 transition hover:bg-card-2 hover:text-ink"
              >
                <ShieldCheck className="size-[18px]" strokeWidth={1.9} />
              </FastLink>
            )}
            {authUser && (
              <FastLink href="/profile" title={displayName} className="relative mt-0.5">
                <Avatar name={displayName} src={profile.avatarUrl || undefined} size={32} />
                <span className="absolute bottom-0 right-0 size-2.5 rounded-full bg-success ring-2 ring-[var(--rail-bg)]" />
              </FastLink>
            )}
          </div>
        ) : (
          <>
            {showAdmin && (
              <FastLink
                href="/admin"
                className={cn(
                  "flex h-9 items-center gap-2.5 rounded-[12px] px-2.5",
                  "text-[13px] font-medium text-ink-2 transition hover:bg-card-2 hover:text-ink",
                )}
              >
                <span className="flex size-7 items-center justify-center rounded-[9px] bg-card-2 text-ink-3">
                  <ShieldCheck className="size-3.5" strokeWidth={2} />
                </span>
                <span className="flex-1">{t("Admin console")}</span>
              </FastLink>
            )}
            {authUser && (
              <FastLink
                href="/profile"
                className={cn(
                  "flex items-center gap-2.5 rounded-[14px] border border-line bg-card/80 px-2 py-2",
                  "shadow-soft transition hover:border-line-strong hover:bg-card",
                )}
              >
                <span className="relative shrink-0">
                  <Avatar name={displayName} src={profile.avatarUrl || undefined} size={34} />
                  <span className="absolute bottom-0 right-0 size-2.5 rounded-full bg-success ring-2 ring-card" />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-[13px] font-semibold tracking-tight text-ink">
                    {displayName}
                  </span>
                  <span className="block truncate text-[11px] text-ink-3">{headline}</span>
                </span>
              </FastLink>
            )}
          </>
        )}
      </div>
    </aside>
  );
}
