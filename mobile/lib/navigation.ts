/**
 * Back navigation model.
 *
 * The bug this fixes: every back button ran
 *
 *     if (router.canGoBack()) router.back();
 *
 * which does NOTHING when there is no history. That is not a rare case — it is
 * every deep link. A shared post opened from WhatsApp, a tapped notification, an
 * Android App Link, or any cold start straight into a detail screen all begin with
 * an empty stack, so the back chevron was simply dead. The user could see it, press
 * it, get a haptic tick, and stay exactly where they were.
 *
 * The model here is history-first with a declared fallback:
 *
 *   1. If there is history, pop it. This is what "go back to where I came from"
 *      means, and expo-router already tracks it correctly — every content screen
 *      uses router.push, so Home -> Post -> Author -> Post retraces exactly. The
 *      router.navigate calls in this app all target the create TAB, which is the
 *      correct use of navigate and does not collapse the stack.
 *   2. If there is no history, go to the route's declared parent, so back still
 *      means "up one level" rather than nothing.
 *
 * Step 2 uses replace rather than push: pushing would leave the deep-linked screen
 * underneath, so a second back would drop the user right back where they started.
 */
import { router } from "expo-router";

/** Tab routes, as they appear in `usePathname()` (groups are not in the path). */
export const TAB_PATHS = ["/home", "/clubs", "/create", "/messages", "/profile"] as const;

export type TabPath = (typeof TAB_PATHS)[number];

/** Navigable href for a tab path. */
export function tabHref(tab: string): string {
  const bare = tab.startsWith("/") ? tab.slice(1) : tab;
  return `/(tabs)/${bare}`;
}

export function isTabPath(pathname: string): boolean {
  return (TAB_PATHS as readonly string[]).includes(pathname);
}

/**
 * Where "up" goes when a screen was opened cold with no history.
 *
 * Ordered — first match wins — so more specific patterns sit above their prefixes
 * (a business workspace resolves to the business list, not to /businesses/[slug]).
 *
 * These are deliberate product choices, not mechanical URL truncation: a shared
 * product's parent is the marketplace the buyer would want to browse next, and a
 * chat opened from a notification lands on Messages rather than on the feed.
 */
const PARENTS: readonly [RegExp, string][] = [
  [/^\/businesses\/[^/]+\/workspace/, "/businesses"],
  [/^\/businesses\/new/, "/businesses"],
  [/^\/businesses/, tabHref("home")],
  [/^\/business\//, "/directory"],
  [/^\/product\//, "/marketplace"],
  [/^\/rfq\//, "/marketplace"],
  [/^\/community\//, tabHref("clubs")],
  [/^\/event\//, "/events"],
  [/^\/course\//, "/learning"],
  [/^\/legal\/[^/]+/, "/legal"],
  [/^\/post\//, tabHref("home")],
  [/^\/chat\//, tabHref("messages")],
  [/^\/profile\//, tabHref("home")],
  [/^\/notifications/, tabHref("home")],
  // Search's "up" is Home: that is where Explore — and its search field — lives now.
  [/^\/search/, tabHref("home")],
  [/^\/settings/, tabHref("profile")],
  [/^\/refer/, tabHref("profile")],
  [/^\/ai/, tabHref("home")],
  // /i/<code> is a referral invite landing page; its "up" is the app itself.
  [/^\/i\//, tabHref("home")],
];

/**
 * Fallback parent for a path.
 *
 * `primaryTab` is passed in rather than read from config here, because the admin
 * can disable the home tab remotely — see MobileScreens. Falling back to a hidden
 * tab would land the user on a blank shell.
 */
export function parentOf(pathname: string | null | undefined, primaryTab = "/home"): string {
  const p = pathname || "/";
  for (const [re, to] of PARENTS) if (re.test(p)) return to;
  return tabHref(primaryTab);
}

export type BackOutcome = "history" | "fallback";

/**
 * Go back. Never a no-op.
 *
 * Returns which route it took, which the caller can use for analytics or to decide
 * whether a "you arrived here from a link" hint is still worth showing.
 */
export function goBackFrom(
  pathname: string | null | undefined,
  opts?: { fallback?: string; primaryTab?: string },
): BackOutcome {
  if (router.canGoBack()) {
    router.back();
    return "history";
  }
  const to = opts?.fallback ?? parentOf(pathname, opts?.primaryTab ?? "/home");
  // replace, not push: pushing would leave the deep-linked screen below this one,
  // so the next back would return to it and the user would be stuck in a loop.
  router.replace(to as never);
  return "fallback";
}

/**
 * Back with an explicit fallback. Callable from anywhere — no hook, no pathname.
 *
 * For the places that know exactly what "up" means and only need the empty-history
 * case covered: a bare `router.back()` on a screen reached from a notification, or
 * the "Go back" button on a not-found state, where the entity was deleted and the
 * user very likely arrived from a stale share link with no stack at all.
 */
export function backOr(fallback: string): BackOutcome {
  if (router.canGoBack()) {
    router.back();
    return "history";
  }
  router.replace(fallback as never);
  return "fallback";
}

/* `useGoBack` lives in providers/back-provider so it can resolve the primary tab
   from remote config without this module importing a provider. Everything here
   stays pure and callable outside React. */
