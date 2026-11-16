"use client";

import { useEffect, useRef, useState } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { isGuestAllowedPath, safeNextPath } from "@/lib/business-mode";
import { supabase } from "@/lib/supabase/client";
import { wasRemoteSignOut } from "@/lib/signout-tracker";

function loginWithReturn(path: string, search: string) {
  const next = safeNextPath(`${path}${search || ""}`, "/");
  return `/login?next=${encodeURIComponent(next)}`;
}

/**
 * Login required for private app areas.
 *
 * Guests may only open Explore, Pricing, and shareable entity deep links.
 * All other (app) routes require a live Supabase session.
 *
 * Critical: never flip `authed` back to `null` once proven true — that
 * unmounted the entire app shell and caused pages (e.g. /businesses) to
 * remount and flicker loading forever when searchParams/router deps churned.
 */
export function AuthGate({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const pathname = usePathname() || "/";
  const searchParams = useSearchParams();
  // Stable string — not the searchParams object (new ref every render in some Next versions)
  const searchKey = searchParams?.toString() ?? "";
  const guestOk = isGuestAllowedPath(pathname);
  const [authed, setAuthed] = useState<boolean | null>(guestOk ? true : null);
  const authedRef = useRef(authed);
  authedRef.current = authed;

  useEffect(() => {
    let active = true;
    const search = searchKey ? `?${searchKey}` : "";

    // Guest browse routes — always allow (session optional)
    if (guestOk) {
      setAuthed(true);
      if (!supabase) return;
      const { data: sub } = supabase.auth.onAuthStateChange((event) => {
        if (!active) return;
        if (event === "SIGNED_OUT") {
          void import("@/lib/store").then((m) => m.clearSessionIdentity()).catch(() => {});
        }
      });
      return () => {
        active = false;
        sub.subscription.unsubscribe();
      };
    }

    // Private routes — require session
    if (!supabase) {
      setAuthed(false);
      router.replace(loginWithReturn(pathname, search));
      return;
    }

    // Do NOT setAuthed(null) here when already true — that unmounts children
    // and restarts every page's local loading state (flicker loop).

    const sb = supabase;
    void sb.auth.getSession().then(async ({ data }) => {
      if (!active) return;
      const ok = !!data.session?.user;
      if (ok && data.session?.user?.app_metadata?.provider === "google") {
        try {
          const { data: chk } = await sb.rpc("verify_and_guard_google_session");
          if (chk && (chk as { ok?: boolean }).ok === false) {
            await sb.auth.signOut();
            setAuthed(false);
            void import("@/lib/store").then((m) => m.clearSessionIdentity()).catch(() => {});
            router.replace("/login?error=oauth_unregistered");
            return;
          }
        } catch {
          /* network failure: do not block offline */
        }
      }
      setAuthed(ok);
      if (!ok) {
        void import("@/lib/store").then((m) => m.clearSessionIdentity()).catch(() => {});
        router.replace(loginWithReturn(pathname, search));
      }
    });

    const { data: sub } = supabase.auth.onAuthStateChange((event, session) => {
      if (!active) return;
      if (session?.user) {
        setAuthed(true);
        return;
      }
      // Only hard-fail on real sign-out / missing session after initial events.
      // TOKEN_REFRESHED always carries a session when healthy.
      if (event === "SIGNED_OUT") {
        setAuthed(false);
        void import("@/lib/store").then((m) => m.clearSessionIdentity()).catch(() => {});
        // Session ended without a sign-out here: most likely signed out from
        // another device (Settings → Devices, or the device limit).
        router.replace(
          loginWithReturn(pathname, search) + (wasRemoteSignOut() ? "&signed_out=remote" : ""),
        );
        return;
      }
      if (!session && authedRef.current !== true) {
        setAuthed(false);
        void import("@/lib/store").then((m) => m.clearSessionIdentity()).catch(() => {});
        router.replace(loginWithReturn(pathname, search));
      }
    });

    return () => {
      active = false;
      sub.subscription.unsubscribe();
    };
  }, [router, pathname, searchKey, guestOk]);

  // Private route: block paint until session proven (first visit only)
  if (!guestOk && authed !== true) {
    return (
      <div className="grid min-h-dvh place-items-center bg-bg text-sm text-ink-3">
        {authed === false ? "Redirecting to sign in…" : "Loading…"}
      </div>
    );
  }

  return <>{children}</>;
}
