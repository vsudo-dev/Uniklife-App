"use client";

/**
 * Sends a signed-in member from the public homepage to their feed.
 *
 * This is what preserves the login-first product behaviour now that `/` serves
 * a real page instead of redirecting. The difference from the old
 * `redirect("/login")` is that the decision is made from a SESSION rather than
 * applied to everyone: a member goes to the feed, and anonymous visitors and
 * crawlers get a page that describes the product.
 *
 * Client-side on purpose. The session lives in the browser, so the server
 * cannot know who is asking — and if it could, redirecting server-side by
 * cookie would put a redirect back on the root URL for anyone whose session
 * cookie is stale, which is how the original SEO problem happened.
 *
 * Renders nothing. It never blocks the page: the marketing copy is in the HTML
 * either way, so a member sees it for the instant before the redirect rather
 * than seeing a spinner, and a crawler simply never runs this at all.
 */

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { supabase } from "@/lib/supabase/client";

export function HomeGate() {
  const router = useRouter();

  useEffect(() => {
    if (!supabase) return;
    let active = true;
    void supabase.auth.getSession().then(({ data }) => {
      if (active && data.session) router.replace("/home");
    });
    return () => {
      active = false;
    };
  }, [router]);

  return null;
}
