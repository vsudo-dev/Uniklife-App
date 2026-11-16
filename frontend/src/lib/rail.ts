/**
 * What the right rail shows, per page.
 *
 * The rail used to render one fixed stack everywhere it appeared: the same AI
 * brief, events and people whether you were reading the feed or standing on
 * the leaderboard. On a page about communities, a card about events you have
 * already seen is just furniture — it pushes the useful thing below the fold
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
  /* Was "people" — a list of strangers with no reason attached. Communities the
     member relates to, plus the channels and groups they are already in, is
     both something of theirs and something to act on. */
  | "communities-for-you"
  | "events-upcoming"
  // communities
  /* On a community page the rail IS the chat — see the note on the plan below. */
  | "community-chat"
  | "communities-yours"
  | "communities-discover"
  | "community-peers"
  | "community-events"
  | "community-create"
  // events
  | "events-yours"
  | "event-host"
  // leaderboard
  | "leaderboard-top"
  | "standing"
  | "points-guide"
  // refer & affiliates
  | "affiliate-partner"
  | "affiliate-offers"
  | "affiliate-payouts";

/** Pages that own their full width — no rail at all. */
export const RAIL_HIDDEN_PREFIXES = [
  "/messages",
  /* The channel list is a rail of its own, sitting beside a conversation. A
     second rail of unrelated cards on the right leaves the thread squeezed into
     a column between two sidebars — and the cards it would show (communities to
     discover, upcoming events) are exactly the kind of thing you are not doing
     while reading a channel. */
  "/channels",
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
    /* One module, and it is the conversation.
       A community page previously offered four discovery cards beside content
       you were already looking at — peers, your communities, its events, more
       communities to join — which is a lot of "somewhere else" next to the
       place you chose to be. The room takes the column instead, and the page's
       own tabs keep events and people. */
    prefix: "/community",
    modules: ["community-chat"],
  },
  {
    prefix: "/events",
    modules: ["events-yours", "events-upcoming", "event-host", "communities-for-you"],
  },
  {
    prefix: "/leaderboard",
    modules: ["standing", "points-guide", "communities-for-you"],
  },
  {
    prefix: "/refer",
    /* All three read one shared snapshot of the programme (see
       @/lib/use-affiliate-home) — three cards here is three sections of the
       same answer, not three round trips. */
    modules: ["affiliate-partner", "affiliate-offers", "affiliate-payouts"],
  },
  {
    prefix: "/explore",
    /* One communities card, not two: "communities-for-you" already leads with
       discovery when the member has no rooms of their own. */
    modules: ["communities-for-you", "events-upcoming"],
  },
  {
    /* The feed, and only the feed.

       "/", because the feed moved to the root when the marketing homepage
       was removed. Matching is exact-or-child — path === prefix, or
       prefix + "/" — and longest-prefix wins, so a one-character prefix
       cannot swallow every other page: "//" matches nothing, and "/explore"
       still beats it on length.

       It stays a plan of its own rather than an edit to DEFAULT_PLAN because
       DEFAULT_PLAN is also the fallback for every page without one — /profile,
       /notifications, /growth — and those keep the AI brief. */
    prefix: "/",
    modules: ["leaderboard-top", "events-upcoming", "communities-for-you"],
  },
];

/** The feed's rail — also the fallback for any page without its own plan. */
const DEFAULT_PLAN: RailModuleId[] = ["ai-brief", "events-upcoming", "communities-for-you"];

export function railPlanFor(pathname: string): RailModuleId[] {
  const path = pathname || "/";

  let best: { prefix: string; modules: RailModuleId[] } | null = null;
  for (const plan of PLANS) {
    if (path === plan.prefix || path.startsWith(`${plan.prefix}/`)) {
      if (!best || plan.prefix.length > best.prefix.length) best = plan;
    }
  }
  return best?.modules ?? DEFAULT_PLAN;
}
