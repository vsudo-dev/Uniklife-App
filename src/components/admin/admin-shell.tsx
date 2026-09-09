"use client";

import { useMemo } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { ArrowLeft, Bell, Search, ShieldCheck } from "@/components/ui/icons";
import { Avatar } from "@/components/ui/avatar";
import { Wordmark } from "@/components/layout/logo";
import { toast, useStore } from "@/lib/store";
import { cn } from "@/lib/utils";
import { ADMIN_NAV, ADMIN_ITEMS, adminItem } from "./nav";
import { useStaffAccess } from "./staff-access";

function currentSlug(pathname: string) {
  return pathname.replace(/^\/admin\/?/, "").split("/")[0] ?? "";
}

export function AdminShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const slug = currentSlug(pathname);
  const active = adminItem(slug);
  const authUser = useStore((s) => s.authUser);
  const { canSlug, role, can } = useStaffAccess();
  const adminName = authUser?.name || role?.name || "Staff";
  const adminEmail = authUser?.email || "—";
  const roleLabel = role?.name || "Staff";

  const navGroups = useMemo(
    () =>
      ADMIN_NAV.map((group) => ({
        ...group,
        items: group.items.filter((item) => canSlug(item.slug) || can("*")),
      })).filter((g) => g.items.length > 0),
    [canSlug, can],
  );

  const mobileItems = useMemo(
    () => ADMIN_ITEMS.filter((item) => canSlug(item.slug) || can("*")),
    [canSlug, can],
  );

  return (
    <div className="min-h-dvh bg-bg">
      <div className="flex">
        {/* Sidebar */}
        <aside className="scroll-panel scroll-panel-nav sticky top-0 hidden h-dvh w-[260px] shrink-0 flex-col gap-5 border-r border-line px-4 py-5 lg:flex">
          <div className="flex items-center gap-2 px-1">
            <Link href="/home" className="rounded-lg transition hover:opacity-90">
              <Wordmark />
            </Link>
            <span className="rounded-md bg-danger/10 px-1.5 py-0.5 text-[10px] font-bold tracking-wide text-danger uppercase">
              Admin
            </span>
          </div>

          <div className="flex flex-col gap-4">
            {navGroups.map((group) => (
              <div key={group.label}>
                <p className="section-label px-2">{group.label}</p>
                <nav className="flex flex-col gap-0.5">
                  {group.items.map((item) => {
                    const Icon = item.icon;
                    const isActive = item.slug === slug;
                    const href = item.slug ? `/admin/${item.slug}` : "/admin";
                    return (
                      <Link
                        key={item.slug}
                        href={href}
                        aria-current={isActive ? "page" : undefined}
                        className={cn(
                          "group flex items-center gap-2.5 rounded-xl px-2.5 py-2 text-[13px] transition",
                          isActive
                            ? "bg-brand/10 font-semibold text-brand"
                            : "font-medium text-ink-2 hover:bg-card-2 hover:text-ink",
                        )}
                      >
                        <Icon
                          className={cn(
                            "size-4",
                            isActive ? "text-brand" : "text-ink-3 group-hover:text-ink-2",
                          )}
                          strokeWidth={isActive ? 2.2 : 1.9}
                        />
                        {item.label}
                      </Link>
                    );
                  })}
                </nav>
              </div>
            ))}
          </div>

          <div className="mt-auto flex flex-col gap-2 border-t border-line pt-4">
            <div className="flex items-center gap-2.5 px-1">
              <Avatar name={adminName} size={34} />
              <div className="min-w-0">
                <p className="truncate text-[13px] font-bold">{adminName}</p>
                <p className="truncate text-[10px] text-ink-3">{adminEmail}</p>
                <p className="flex items-center gap-1 text-[11px] text-ink-3">
                  <ShieldCheck className="size-3 text-danger" /> {roleLabel}
                </p>
              </div>
            </div>
            <Link href="/home" className="nav-item">
              <ArrowLeft className="size-4 text-ink-3" /> Back to app
            </Link>
          </div>
        </aside>

        {/* Main */}
        <div className="min-w-0 flex-1">
          <header className="sticky top-0 z-30 flex h-14 items-center gap-3 border-b border-line surface-glass px-4 lg:px-6">
            <h1 className="text-[15px] font-bold tracking-tight lg:hidden">Admin</h1>
            <h1 className="hidden text-[15px] font-bold tracking-tight lg:block">{active.label}</h1>
            <button
              type="button"
              onClick={() => toast("Admin search — coming online", "info")}
              className="ml-auto hidden items-center gap-2 rounded-xl border border-line bg-card-2 px-3 py-2 text-xs text-ink-3 transition hover:border-brand/30 hover:bg-card sm:flex"
            >
              <Search className="size-3.5" /> Search users, businesses, logs…
            </button>
            <span className="ml-auto inline-flex items-center gap-1.5 rounded-full bg-success/10 px-2.5 py-1 text-[11px] font-semibold text-success sm:ml-0">
              <span className="size-1.5 rounded-full bg-success" /> Production
            </span>
            <button
              type="button"
              onClick={() => toast("No ops alerts", "info")}
              aria-label="Alerts"
              className="relative icon-btn"
            >
              <Bell className="size-[18px]" />
            </button>
          </header>

          <div className="scroll-rail flex gap-1.5 border-b border-line px-4 py-2 lg:hidden">
            {mobileItems.map((item) => {
              const isActive = item.slug === slug;
              const href = item.slug ? `/admin/${item.slug}` : "/admin";
              return (
                <Link
                  key={item.slug}
                  href={href}
                  className={cn(
                    "shrink-0 rounded-full px-3 py-1 text-[12px] font-semibold whitespace-nowrap transition",
                    isActive ? "bg-brand text-white" : "bg-card-2 text-ink-2",
                  )}
                >
                  {item.label}
                </Link>
              );
            })}
          </div>

          <main className="mx-auto w-full max-w-6xl px-4 py-5 lg:px-6 lg:py-6">{children}</main>
        </div>
      </div>
    </div>
  );
}
