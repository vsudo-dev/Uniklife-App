"use client";

import { useEffect, useState } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { isGuestAllowedPath, safeNextPath } from "@/lib/business-mode";
import { supabase } from "@/lib/supabase/client";

function loginWithReturn(path: string, search: string) {
  const next = safeNextPath(`${path}${search || ""}`, "/home");
  return `/login?next=${encodeURIComponent(next)}`;
}

/**
 * Login required for private app areas.
 *
 * Guests may only open Explore, Marketplace, Pricing, and shareable
 * entity deep links (post / product / business / content / invite).
 * All other (app) routes require a live Supabase session — after logout
 * they hard-redirect to login and never re-render private UI.
 */
export function AuthGate({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const pathname = usePathname() || "/home";
  const searchParams = useSearchParams();
  const guestOk = isGuestAllowedPath(pathname);
  const [authed, setAuthed] = useState<boolean | null>(guestOk ? true : null);

  useEffect(() => {
    let active = true;
    const search = searchParams?.toString() ? `?${searchParams.toString()}` : "";

    // Guest browse routes — always allow (session optional)
    if (guestOk) {
      setAuthed(true);
      // Still clear identity on SIGNED_OUT so chrome doesn't keep "me"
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

    setAuthed(null);

    supabase.auth.getSession().then(({ data }) => {
      if (!active) return;
      const ok = !!data.session?.user;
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
      // SIGNED_OUT or missing session on a private page
      setAuthed(false);
      void import("@/lib/store").then((m) => m.clearSessionIdentity()).catch(() => {});
      router.replace(loginWithReturn(pathname, search));
    });

    return () => {
      active = false;
      sub.subscription.unsubscribe();
    };
  }, [router, pathname, searchParams, guestOk]);

  // Private route: block paint until session proven
  if (!guestOk && authed !== true) {
    return (
      <div className="grid min-h-dvh place-items-center bg-bg text-sm text-ink-3">
        {authed === false ? "Redirecting to sign in…" : "Loading…"}
      </div>
    );
  }

  return <>{children}</>;
}
