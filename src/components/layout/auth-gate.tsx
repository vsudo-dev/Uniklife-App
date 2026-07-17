"use client";

import { useEffect, useState } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { isSeoPublicPath } from "@/lib/business-mode";
import { supabase } from "@/lib/supabase/client";

function loginWithReturn(path: string, search: string) {
  const next = `${path}${search || ""}`;
  const safe = next.startsWith("/") && !next.startsWith("//") ? next : "/home";
  return `/login?next=${encodeURIComponent(safe)}`;
}

/**
 * Login required for private app areas.
 * SEO / shareable public paths (directory, business, product, post, …) stay open
 * so Google, Bing and AI crawlers can index live listings.
 */
export function AuthGate({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const pathname = usePathname() || "/home";
  const searchParams = useSearchParams();
  const publicPath = isSeoPublicPath(pathname);
  const [authed, setAuthed] = useState<boolean | null>(publicPath ? true : null);

  useEffect(() => {
    if (publicPath) {
      setAuthed(true);
      return;
    }
    if (!supabase) {
      setAuthed(true);
      return;
    }
    let active = true;
    const search = searchParams?.toString() ? `?${searchParams.toString()}` : "";
    supabase.auth.getSession().then(({ data }) => {
      if (!active) return;
      const ok = !!data.session;
      setAuthed(ok);
      if (!ok) router.replace(loginWithReturn(pathname, search));
    });
    const { data: sub } = supabase.auth.onAuthStateChange((_e, session) => {
      if (!active) return;
      if (session) {
        setAuthed(true);
      } else if (!isSeoPublicPath(pathname)) {
        setAuthed(false);
        router.replace(loginWithReturn(pathname, search));
      }
    });
    return () => {
      active = false;
      sub.subscription.unsubscribe();
    };
  }, [router, pathname, searchParams, publicPath]);

  if (authed === null || (!authed && !publicPath)) {
    return (
      <div className="grid min-h-dvh place-items-center bg-bg text-sm text-ink-3">
        Loading…
      </div>
    );
  }
  return <>{children}</>;
}
