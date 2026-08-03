/**
 * What the right rail shows, per page.
 *
 * The rail used to render one fixed stack everywhere it appeared: the same AI
 * brief, open RFQs, events and people whether you were reading the feed or
 * standing on the leaderboard. On a page about communities, a card about
 * requirements is just furniture — it pushes the useful thing below the fold
 * and teaches people to ignore the column.
 *
 * So the rail is now a plan per route: an ordered list of module ids, resolved
 * from the pathname. Adding a page's rail means adding a line here and a module
 * component — no edits to the rail itself.
 *
 * Two rules the plans follow:
 *   1. Lead with the member's own state on that page ("your communities", "your
 *      requirements", "your standing"). Context beats discovery when someone
 *      has already navigated somewhere specific.
 *   2. Then one way forward — join, host, post, invite — and only then
 *      discovery. Never more than four modules; the rail is a sidebar, not a
 *      second feed.
 */

export type RailModuleId =
  // shared
  | "ai-brief"
  | "people"
  | "events-upcoming"
  | "open-rfqs"
  // communities
  | "communities-yours"
  | "communities-discover"
  | "community-peers"
  | "community-events"
  | "community-create"
  // events
  | "events-yours"
  | "event-host"
  // marketplace
  | "rfqs-mine"
  | "market-post"
  | "suppliers"
  // leaderboard
  | "standing"
  | "points-guide"
  // refer
  | "invite-link"
  | "invite-progress";

/** Pages that own their full width — no rail at all. */
export const RAIL_HIDDEN_PREFIXES = [
  "/messages",
  "/pricing",
  "/analytics",
  "/directory",
  "/settings",
  "/ai",
  "/businesses",
  "/learning",
  "/course",
  "/product",
  "/rfq",
] as const;

/** Longest-prefix wins, so "/events/create" can differ from "/events" later. */
const PLANS: { prefix: string; modules: RailModuleId[] }[] = [
  {
    /* Peers sit above the create CTA: on a page full of communities, the people
       already inside them are the better next step, and "3 mutual communities"
       is a reason you can act on. Events here are community events only — a
       general event listing belongs on /events. */
    prefix: "/communities",
    modules: [
      "communities-yours",
      "communities-discover",
      "community-peers",
      "community-events",
      "community-create",
    ],
  },
  {
    prefix: "/community",
    modules: ["community-peers", "communities-yours", "community-events", "communities-discover"],
  },
  {
    prefix: "/events",
    modules: ["events-yours", "events-upcoming", "event-host", "people"],
  },
  {
    prefix: "/marketplace",
    modules: ["rfqs-mine", "market-post", "open-rfqs", "suppliers"],
  },
  {
    prefix: "/leaderboard",
    modules: ["standing", "points-guide", "people"],
  },
  {
    prefix: "/refer",
    modules: ["invite-link", "invite-progress", "people"],
  },
  {
    prefix: "/explore",
    modules: ["communities-discover", "people", "events-upcoming", "open-rfqs"],
  },
];

/** The feed's rail — also the fallback for any page without its own plan. */
const DEFAULT_PLAN: RailModuleId[] = ["ai-brief", "open-rfqs", "events-upcoming", "people"];

/**
 * The marketplace rail depends on which tab you are on, not just the route.
 *
 * One plan for all three tabs meant "Post a requirement" and "Requirements
 * near you" sat beside you while you browsed products — an action belonging to
 * a different job, competing for attention with the one you came for. The
 * rail should answer the question the tab is asking.
 *
 * Products and Suppliers are browsing: show who is worth knowing and what is
 * open, with your own requirements available because they are yours. The
 * Requirements tab is the only place the post-a-requirement prompt belongs,
 * where it is the point rather than an interruption.
 */
const MARKETPLACE_TAB_PLANS: Record<string, RailModuleId[]> = {
  products: ["suppliers", "people", "events-upcoming"],
  suppliers: ["suppliers", "people", "open-rfqs"],
  rfqs: ["market-post", "rfqs-mine", "open-rfqs", "suppliers"],
};

export function railPlanFor(pathname: string, tab?: string | null): RailModuleId[] {
  const path = pathname || "/";

  if (path === "/marketplace" || path.startsWith("/marketplace/")) {
    return MARKETPLACE_TAB_PLANS[tab || "products"] ?? MARKETPLACE_TAB_PLANS.products;
  }

  let best: { prefix: string; modules: RailModuleId[] } | null = null;
  for (const plan of PLANS) {
    if (path === plan.prefix || path.startsWith(`${plan.prefix}/`)) {
      if (!best || plan.prefix.length > best.prefix.length) best = plan;
    }
  }
  return best?.modules ?? DEFAULT_PLAN;
}
