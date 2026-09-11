import type { Metadata } from "next";
import { HomeScreen } from "@/components/feed/home-screen";

/**
 * The feed, at the root URL.
 *
 * It lives inside the (app) group rather than at `src/app/page.tsx`, which is
 * what makes `/` a real app route: it inherits AuthGate and AppShell like every
 * other screen, so an anonymous visitor is moved to sign-in with `?next=` and a
 * member gets the normal chrome. A page file at the app root would sit outside
 * both and would have needed its own copy of each.
 *
 * `/home` still resolves — it redirects here — because it is baked into old
 * links, notification URLs and the mobile deep-link handler.
 */
export const metadata: Metadata = { title: { absolute: "Uniklife" } };

export default function FeedPage() {
  return <HomeScreen />;
}
