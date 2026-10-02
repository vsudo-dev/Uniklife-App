"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { ArrowLeft, Bell, Search, ShieldCheck } from "@/components/ui/icons";
import { Avatar } from "@/components/ui/avatar";
import { Wordmark } from "@/components/layout/logo";
import { supabase } from "@/lib/supabase/client";
import { toast, useStore } from "@/lib/store";
import { cn } from "@/lib/utils";
import { ADMIN_NAV, ADMIN_ITEMS, adminItem } from "./nav";
import { useStaffAccess } from "./staff-access";
import { GO_KEYS, buildCommands, sectionHref } from "./admin-commands";
import { AdminCommandPalette, ShortcutSheet, rememberVisit } from "./admin-command-palette";

function currentSlug(pathname: string) {
  return pathname.replace(/^\/admin\/?/, "").split("/")[0] ?? "";
}

/** True while the person is typing — shortcuts must never steal letters from a field. */
function isTyping(t: EventTarget | null) {
  const el = t as HTMLElement | null;
  if (!el) return false;
  const tag = el.tagName;
  return tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT" || el.isContentEditable === true;
}

export function AdminShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const search = useSearchParams();
  const slug = currentSlug(pathname);
  const active = adminItem(slug);
  const section = search.get("section");
  const activeTab = active.tabs?.find((t) => t.id === section) ?? null;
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

  const goKeyOf = useMemo(() => new Map(GO_KEYS.map((g) => [g.slug, g.key])), []);
  const commands = useMemo(() => buildCommands({ can, canSlug }), [can, canSlug]);

  const [paletteOpen, setPaletteOpen] = useState(false);
  const [helpOpen, setHelpOpen] = useState(false);
  const [pending, setPending] = useState(0);
  const [isMac, setIsMac] = useState(false);
  useEffect(() => setIsMac(/Mac|iPhone|iPad/.test(navigator.platform)), []);

  /** Open an admin URL. Within the page already open it only changes the query string and tells the
      tab strips and filters (which read the address on `popstate`) to look again — no reload. */
  const go = useCallback(
    (href: string, label?: string) => {
      if (label) rememberVisit(href, label);
      const url = new URL(href, window.location.origin);
      if (url.pathname === window.location.pathname) {
        window.history.pushState(null, "", url.pathname + url.search);
        window.dispatchEvent(new PopStateEvent("popstate"));
      } else {
        router.push(url.pathname + url.search);
      }
    },
    [router],
  );

  // Remember where staff have been, for the palette's "Recent".
  useEffect(() => {
    const label = activeTab ? `${active.label} › ${activeTab.label}` : active.label;
    rememberVisit(sectionHref(slug, section ?? undefined), label);
  }, [slug, section, active.label, activeTab]);

  // Members waiting for approval — the one thing that is always worth a glance.
  useEffect(() => {
    if (!supabase || !(canSlug("people") || can("*"))) return;
    let live = true;
    void supabase.rpc("admin_people_stats").then(({ data }) => {
      const n = (data as { pending?: number } | null)?.pending;
      if (live && typeof n === "number") setPending(n);
    });
    return () => {
      live = false;
    };
  }, [pathname, canSlug, can]);

  // Keyboard: Ctrl/⌘ K or / opens the palette, ? the cheat sheet, g then a letter jumps to a section.
  const gTimer = useRef<number | null>(null);
  const gArmed = useRef(false);
  useEffect(() => {
    const disarm = () => {
      gArmed.current = false;
      if (gTimer.current) window.clearTimeout(gTimer.current);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "k" && (e.ctrlKey || e.metaKey) && !e.altKey) {
        e.preventDefault();
        setHelpOpen(false);
        setPaletteOpen((o) => !o);
        return;
      }
      if (e.defaultPrevented || e.ctrlKey || e.metaKey || e.altKey || isTyping(e.target)) return;
      // Another window (a modal, the palette itself) is open: leave the keyboard to it.
      if (document.querySelector('[role="dialog"][aria-modal="true"], [data-modal-open="true"]')) return;

      if (gArmed.current) {
        const k = e.key.toLowerCase();
        disarm();
        if (k === "x") {
          e.preventDefault();
          router.push("/");
          return;
        }
        const target = GO_KEYS.find((g) => g.key === k);
        if (target && (canSlug(target.slug) || can("*"))) {
          e.preventDefault();
          go(sectionHref(target.slug), target.label);
        }
        return;
      }
      if (e.key === "/") {
        e.preventDefault();
        setPaletteOpen(true);
      } else if (e.key === "?") {
        e.preventDefault();
        setHelpOpen(true);
      } else if (e.key.toLowerCase() === "g") {
        gArmed.current = true;
        gTimer.current = window.setTimeout(disarm, 1200);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("keydown", onKey);
      disarm();
    };
  }, [go, router, canSlug, can]);

  const canSearchMembers = canSlug("people") || can("*");

  return (
    <div className="min-h-dvh bg-bg">
      <a
        href="#admin-main"
        className="sr-only focus:not-sr-only focus:fixed focus:left-3 focus:top-3 focus:z-[130] focus:rounded-lg focus:bg-brand focus:px-3 focus:py-2 focus:text-sm focus:font-semibold focus:text-white"
      >
        Skip to content
      </a>
      <div className="flex">
        {/* Sidebar */}
        <aside className="scroll-panel scroll-panel-nav sticky top-0 hidden h-dvh w-[260px] shrink-0 flex-col gap-5 border-r border-line px-4 py-5 lg:flex">
          <div className="flex items-center gap-2 px-1">
            <Link href="/" className="rounded-lg transition hover:opacity-90">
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
                <nav className="flex flex-col gap-0.5" aria-label={group.label}>
                  {group.items.map((item) => {
                    const Icon = item.icon;
                    const isActive = item.slug === slug;
                    const href = item.slug ? `/admin/${item.slug}` : "/admin";
                    const key = goKeyOf.get(item.slug);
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
                        <span className="min-w-0 flex-1 truncate">{item.label}</span>
                        {key && (
                          <kbd className="rounded border border-line bg-card px-1 font-mono text-[10px] text-ink-3 opacity-0 transition group-hover:opacity-100 group-focus-visible:opacity-100">
                            g {key}
                          </kbd>
                        )}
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
            <button type="button" onClick={() => setHelpOpen(true)} className="nav-item justify-between">
              <span>Keyboard shortcuts</span>
              <kbd className="rounded border border-line bg-card px-1 font-mono text-[10px] text-ink-3">?</kbd>
            </button>
            <Link href="/" className="nav-item">
              <ArrowLeft className="size-4 text-ink-3" /> Back to app
            </Link>
          </div>
        </aside>

        {/* Main */}
        <div className="min-w-0 flex-1">
          <header className="sticky top-0 z-30 flex h-14 items-center gap-3 border-b border-line surface-glass px-4 lg:px-6">
            <h1 className="text-[15px] font-bold tracking-tight lg:hidden">{active.label}</h1>
            <nav aria-label="Breadcrumb" className="hidden min-w-0 items-center gap-1.5 text-[13px] lg:flex">
              <Link href="/admin" className="text-ink-3 transition hover:text-ink">
                Admin
              </Link>
              <span className="text-ink-3" aria-hidden>
                /
              </span>
              <h1 className={cn("truncate tracking-tight", activeTab ? "font-medium text-ink-3" : "text-[15px] font-bold text-ink")}>
                {activeTab ? (
                  <Link href={sectionHref(slug)} className="transition hover:text-ink">
                    {active.label}
                  </Link>
                ) : (
                  active.label
                )}
              </h1>
              {activeTab && (
                <>
                  <span className="text-ink-3" aria-hidden>
                    /
                  </span>
                  <span className="truncate text-[15px] font-bold tracking-tight text-ink" aria-current="page">
                    {activeTab.label}
                  </span>
                </>
              )}
            </nav>

            <button
              type="button"
              onClick={() => setPaletteOpen(true)}
              aria-label="Search or jump to…"
              className="ml-auto flex items-center gap-2 rounded-xl border border-line bg-card-2 px-3 py-2 text-xs text-ink-3 transition hover:border-brand/30 hover:bg-card sm:min-w-[260px]"
            >
              <Search className="size-3.5 shrink-0" />
              <span className="hidden flex-1 text-left sm:block">Search or jump to…</span>
              <kbd className="hidden rounded border border-line bg-card px-1.5 font-mono text-[10px] sm:block">{isMac ? "⌘ K" : "Ctrl K"}</kbd>
            </button>
            <span className="hidden items-center gap-1.5 rounded-full bg-success/10 px-2.5 py-1 text-[11px] font-semibold text-success md:inline-flex">
              <span className="size-1.5 rounded-full bg-success" /> Production
            </span>
            <button
              type="button"
              onClick={() => {
                if (pending > 0) go("/admin/people?section=members&segment=pending", "People › Pending approval");
                else toast("You're all caught up — nothing is waiting for approval", "info");
              }}
              aria-label={pending > 0 ? `${pending} member${pending === 1 ? "" : "s"} waiting for approval` : "Alerts — nothing waiting"}
              title={pending > 0 ? `${pending} waiting for approval` : "Nothing needs attention"}
              className="relative icon-btn"
            >
              <Bell className="size-[18px]" />
              {pending > 0 && (
                <span className="absolute -right-0.5 -top-0.5 grid min-w-4 place-items-center rounded-full bg-danger px-1 text-[9px] font-bold leading-4 text-white">
                  {pending > 99 ? "99+" : pending}
                </span>
              )}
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

          <main id="admin-main" tabIndex={-1} className="mx-auto w-full max-w-6xl px-4 py-5 outline-none lg:px-6 lg:py-6">
            {children}
          </main>
        </div>
      </div>

      <AdminCommandPalette
        open={paletteOpen}
        onClose={() => setPaletteOpen(false)}
        commands={commands}
        onGo={go}
        canSearchMembers={canSearchMembers}
      />
      <ShortcutSheet open={helpOpen} onClose={() => setHelpOpen(false)} />
    </div>
  );
}
