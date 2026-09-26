"use client";

import { useEffect, useId, useRef, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import type { LucideIcon } from "@/components/ui/icons";
import {
  ChevronDown,
  Crown,
  Languages,
  LogIn,
  LogOut,
  Moon,
  Settings,
  Sun,
  UserPlus,
} from "@/components/ui/icons";
import { Avatar } from "@/components/ui/avatar";
import { Verified } from "@/components/ui/badge";
import { btn } from "@/components/ui/button";
import { langName } from "@/lib/i18n";
import { useSignupOpen } from "@/lib/signup-gate";
import { isGuestAllowedPath, pathAfterLogout, safeNextPath } from "@/lib/business-mode";
import { toast, useStore } from "@/lib/store";
import { signOutUser } from "@/lib/supabase/auth";
import { resetAffiliateHome } from "@/lib/use-affiliate-home";
import { clearAffiliate } from "@/lib/affiliates";
import { flipTheme } from "@/lib/theme";
import { cn } from "@/lib/utils";
import { FastLink } from "./nav-progress";

/**
 * LinkedIn / Facebook-style account menu.
 * Guests never see a fake “admin / demo” identity — only Sign in / Join.
 */
export function AccountMenu() {
  const router = useRouter();
  const pathname = usePathname() || "/";
  const authUser = useStore((s) => s.authUser);
  const userProfile = useStore((s) => s.userProfile);
  const locale = useStore((s) => s.locale);
  const signupOpen = useSignupOpen();
  const [open, setOpen] = useState(false);
  const [theme, setTheme] = useState<"dark" | "light">("light");
  const rootRef = useRef<HTMLDivElement>(null);
  const menuId = useId();

  // Only real session identity — never fall back to mock founder data
  const signedIn = !!authUser?.id;
  const name = (userProfile.name || authUser?.name || "").trim() || "Member";
  const email = authUser?.email ?? "";
  const avatarUrl = userProfile.avatarUrl;
  const verified = userProfile.name ? true : false;
  const headline =
    userProfile.role && userProfile.company
      ? `${userProfile.role} · ${userProfile.company}`
      : userProfile.role || userProfile.company || "Member";

  const loginHref = (() => {
    const next = safeNextPath(isGuestAllowedPath(pathname) ? pathname : "/", "/");
    return `/login?next=${encodeURIComponent(next)}`;
  })();

  useEffect(() => {
    const read = () => {
      const t = document.documentElement.getAttribute("data-theme");
      setTheme(t === "light" ? "light" : "dark");
    };
    read();
    const obs = new MutationObserver(read);
    obs.observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });
    return () => obs.disconnect();
  }, []);

  useEffect(() => {
    if (!open) return;
    function onDoc(e: MouseEvent) {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) setOpen(false);
    }
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") setOpen(false);
    }
    document.addEventListener("mousedown", onDoc);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDoc);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  async function signOut() {
    setOpen(false);
    try {
      await signOutUser();
    } catch {
      /* local session clear still navigates */
    }
    /* The affiliate cache lives at module scope, so on a shared device it would
       otherwise survive into the next person's session and show them someone
       else's balance. */
    resetAffiliateHome();
    clearAffiliate();
    toast("Signed out", "info");
    // Private pages → login; explore → stay as guest
    router.replace(pathAfterLogout(pathname));
  }

  /* ── Guest: no session — never show someone else’s profile ─────────── */
  if (!signedIn) {
    return (
      <div className="flex shrink-0 items-center gap-1.5">
        <FastLink
          href={loginHref}
          className={cn(btn("soft", "sm"), "hidden h-9 touch-manipulation sm:inline-flex")}
        >
          <LogIn className="size-3.5" />
          Sign in
        </FastLink>
        {/* Hidden while self-registration is closed — see lib/signup-gate. */}
        {signupOpen === true && (
          <FastLink
            href={`/signup?next=${encodeURIComponent(safeNextPath(isGuestAllowedPath(pathname) ? pathname : "/", "/"))}`}
            className={cn(btn("primary", "sm"), "h-9 touch-manipulation")}
          >
            <UserPlus className="size-3.5" />
            <span className="hidden sm:inline">Join</span>
            <span className="sm:hidden">Join</span>
          </FastLink>
        )}
      </div>
    );
  }

  return (
    <div ref={rootRef} className="relative shrink-0">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={menuId}
        aria-label={`Account menu — ${name}`}
        className={cn(
          "group flex items-center gap-1 rounded-full p-0.5 transition",
          "hover:bg-card-2 focus-visible:ring-2 focus-visible:ring-brand/40 focus-visible:outline-none",
          open && "bg-card-2 ring-2 ring-brand/20",
        )}
      >
        <Avatar name={name} src={avatarUrl} size={32} />
        <ChevronDown
          className={cn(
            "mr-0.5 hidden size-3.5 text-ink-3 transition sm:block",
            open && "rotate-180 text-ink",
          )}
          strokeWidth={2.25}
        />
      </button>

      {open && (
        <div
          id={menuId}
          role="menu"
          aria-label="Account menu"
          className={cn(
            "absolute top-[calc(100%+0.5rem)] right-0 z-50 w-[min(calc(100vw-1.5rem),18.5rem)]",
            "overflow-hidden rounded-2xl border border-line bg-card shadow-lift",
            "animate-[rise_0.12s_var(--ease-emphasized)_both]",
          )}
        >
          <div className="border-b border-line p-3.5">
            <div className="flex items-start gap-3">
              <Avatar name={name} src={avatarUrl} size={48} />
              <div className="min-w-0 flex-1">
                <p className="flex min-w-0 items-center gap-1 text-[14px] font-bold">
                  <span className="truncate">{name}</span>
                  {verified && <Verified className="size-3.5 shrink-0" />}
                </p>
                <p className="mt-0.5 line-clamp-2 text-[12px] leading-snug text-ink-3">{headline}</p>
                {email ? (
                  <p className="mt-0.5 truncate text-[11px] text-ink-3">{email}</p>
                ) : null}
              </div>
            </div>
            <FastLink
              href="/profile"
              role="menuitem"
              onClick={() => setOpen(false)}
              className={cn(
                "mt-3 flex h-9 w-full items-center justify-center rounded-full",
                "border border-brand/40 text-[13px] font-semibold text-brand",
                "transition hover:bg-brand/5",
              )}
            >
              View profile
            </FastLink>
          </div>

          {/* One flat list. There is no longer enough here to justify "Account"
              and "Preferences" headings over one row each:

              · "My profile" pointed at /profile — the same place as the View
                profile button directly above it.
              · "Billing & plan" pointed at /settings/billing, which does not
                exist; subscriptions were removed on 2026-09-11, so it also
                showed a plan badge for a plan system that is gone.
              · "Security" pointed at /settings/security, which does not exist
                either — two-factor and recovery codes were removed and the
                remaining security settings were merged into the Account tab.
              · "Primary language" opened /settings/language, exactly like the
                row above it. That screen still edits both languages.

              The two dead routes did not 404, which is why they survived this
              long: /settings/[[...tab]] falls back to the Account tab for an
              unknown tab, so both quietly opened the wrong page. */}
          <div className="py-1.5">
            <MenuLink href="/membership" icon={Crown} label="Membership" onNavigate={() => setOpen(false)} />
            <MenuLink href="/settings" icon={Settings} label="Settings & privacy" onNavigate={() => setOpen(false)} />
            <button
              type="button"
              role="menuitem"
              onClick={() => {
                flipTheme();
              }}
              className={menuRowClass}
            >
              {theme === "dark" ? (
                <Sun className="size-4 shrink-0 text-ink-3" />
              ) : (
                <Moon className="size-4 shrink-0 text-ink-3" />
              )}
              <span className="min-w-0 flex-1 truncate text-left">
                {theme === "dark" ? "Switch to light mode" : "Switch to dark mode"}
              </span>
            </button>
            <MenuLink
              href="/settings/language"
              icon={Languages}
              label="App language"
              hint={langName(locale)}
              onNavigate={() => setOpen(false)}
            />
          </div>

          <div className="border-t border-line py-1.5">
            <button
              type="button"
              role="menuitem"
              onClick={() => void signOut()}
              className={cn(menuRowClass, "text-danger hover:bg-danger/5")}
            >
              <LogOut className="size-4 shrink-0" />
              <span className="min-w-0 flex-1 truncate text-left font-semibold">Sign out</span>
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

const menuRowClass =
  "flex w-full items-center gap-3 px-3.5 py-2.5 text-[13px] font-medium text-ink transition hover:bg-card-2";

function MenuLink({
  href,
  icon: Icon,
  label,
  hint,
  onNavigate,
}: {
  href: string;
  icon: LucideIcon;
  label: string;
  hint?: string;
  onNavigate?: () => void;
}) {
  return (
    <FastLink href={href} role="menuitem" onClick={onNavigate} className={menuRowClass}>
      <Icon className="size-4 shrink-0 text-ink-3" />
      <span className="min-w-0 flex-1 truncate text-left">{label}</span>
      {hint ? <span className="shrink-0 text-[11px] text-ink-3 capitalize">{hint}</span> : null}
    </FastLink>
  );
}
