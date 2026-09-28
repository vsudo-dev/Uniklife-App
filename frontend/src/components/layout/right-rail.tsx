"use client";

import { usePathname } from "next/navigation";
import {
  AffiliateOffersModule,
  AffiliatePartnerModule,
  AffiliatePayoutStatusModule,
  AiBriefModule,
  CommunitiesDiscoverModule,
  CommunitiesYoursModule,
  CommunityCreateModule,
  CommunityEventsModule,
  CommunityPeersModule,
  EventHostModule,
  EventsUpcomingModule,
  EventsYoursModule,
  LeaderboardTopModule,
  CommunitiesForYouModule,
  PointsGuideModule,
  StandingModule,
} from "@/components/layout/rail-modules";
import { type NavGate } from "@/lib/nav";
import { railPlanFor, type RailModuleId } from "@/lib/rail";
import { useSurfaces } from "@/lib/surfaces";
import { cn } from "@/lib/utils";
import { FastLink } from "./nav-progress";
import { CommunityChatRail } from "./rail-community-chat";

export { RAIL_HIDDEN_PREFIXES } from "@/lib/rail";

/** True on /community/<slug>, where the rail carries the chat rather than cards. */
function isCommunityChatRoute(pathname: string): boolean {
  return /^\/community\/[^/]+/.test(pathname);
}

/** Module id → component. The plan in @/lib/rail decides which ones run. */
const MODULES: Record<RailModuleId, () => React.ReactElement | null> = {
  "ai-brief": AiBriefModule,
  "community-chat": CommunityChatRail,
  "communities-for-you": CommunitiesForYouModule,
  "events-upcoming": EventsUpcomingModule,
  "communities-yours": CommunitiesYoursModule,
  "communities-discover": CommunitiesDiscoverModule,
  "community-peers": CommunityPeersModule,
  "community-events": CommunityEventsModule,
  "community-create": CommunityCreateModule,
  "events-yours": EventsYoursModule,
  "event-host": EventHostModule,
  "leaderboard-top": LeaderboardTopModule,
  standing: StandingModule,
  "points-guide": PointsGuideModule,
  "affiliate-partner": AffiliatePartnerModule,
  "affiliate-offers": AffiliateOffersModule,
  "affiliate-payouts": AffiliatePayoutStatusModule,
};

/**
 * Modules that only make sense while their section exists.
 *
 * The rail is rendered by the layout, so it outlives any one screen — without
 * this, switching Requirements off would still leave "Post a requirement"
 * sitting beside every page in the app.
 */
const MODULE_GATE: Partial<Record<RailModuleId, NavGate>> = {
  "community-chat": "communities",
  "communities-for-you": "communities",
  "communities-yours": "communities",
  "communities-discover": "communities",
  "community-peers": "communities",
  "community-events": "communities",
  "community-create": "communities",
};

/**
 * Right insights rail — a sibling of the feed inside AppContent, not a separate
 * full-height pane with a hard border.
 *
 * What it holds depends on the page: see @/lib/rail for the plan per route and
 * why. Sticky under the top bar · soft cards · LinkedIn density.
 */
export function RightRail() {
  const pathname = usePathname() || "/";
  const surfaces = useSurfaces();
  const chatRail = surfaces.communities && isCommunityChatRoute(pathname);
  const plan = railPlanFor(pathname).filter((id) => {
    const gate = MODULE_GATE[id];
    return !gate || surfaces[gate];
  });

  return (
    <aside
      className={cn(
        /* Show the insights rail from ~1120px up — not just xl. Below xl it's a
           touch narrower so the feed column stays readable on laptops (e.g. a
           1440px panel at 125% scaling = 1152 CSS px). */
        /* --topbar-h, not a copy of it. This rail only shows from 1120px up,
           which is exactly where the header is at its tall height, so a
           hardcoded 3.5rem put it a rem and a half under the bar. */
        "sticky top-[calc(var(--topbar-h)+0.75rem)] hidden shrink-0 min-[1120px]:block",
        chatRail
          /* A conversation needs room to be one: at 272px the bubbles wrap
             every few words. On a community the column is close to half the
             page, which is the proportion asked for and the one every desktop
             chat product uses. A percentage rather than a fixed width, so it
             stays half the page on a 1440 laptop and on a 27-inch display alike;
             the min keeps bubbles readable, the max stops a huge screen giving
             the conversation more room than the content it is about. */
          ? "w-[40%] min-w-[360px] max-w-[620px]"
          : "w-[272px] xl:w-[300px]",
        "max-h-[calc(100dvh-3.5rem-1.5rem)]",
      )}
      aria-label="Insights"
    >
      {/* Only the insights stack scrolls — premium overlay scrollbar, soft edge fade.
          [&>*]:shrink-0 — without it the flex column squishes each card to fit the
          max-height (the AI brief collapsed to ~48px and clipped its body); keeping
          natural heights lets the panel scroll instead.
          pb-20 clears the fixed "Grow my business" pill, which otherwise sat on top
          of the rail's footer links. */}
      {/* The chat owns its own height and scrolling, so it must NOT sit in the
          scrolling stack that fades its edges and shrinks its children — that
          is what collapsed the AI brief to 48px once. */}
      <div
        className={cn(
          chatRail
            ? "flex max-h-[calc(100dvh-3.5rem-1.5rem)] flex-col"
            : "scroll-panel scroll-panel-nav scroll-panel-fade flex max-h-[calc(100dvh-3.5rem-1.5rem)] flex-col gap-2.5 pb-20 [&>*]:shrink-0",
        )}
      >
        {plan.map((id) => {
          const Module = MODULES[id];
          return Module ? <Module key={id} /> : null;
        })}

        {/* Footer — soft legal strip, not a third column chrome.
            Hidden on the chat rail: the room already fills the column, so a
            legal strip below it would either be pushed off-screen or steal the
            height the conversation needs. */}
        {!chatRail && (
        <nav
          className="flex flex-wrap gap-x-2.5 gap-y-1 px-1 pt-1 text-[11px] text-ink-3"
          aria-label="Legal"
        >
          {[
            { href: "/settings", label: "Settings" },
          ].map((l) => (
            <FastLink
              key={l.href}
              href={l.href}
              className="transition hover:text-ink hover:underline"
            >
              {l.label}
            </FastLink>
          ))}
          <span className="w-full pt-1 text-[10px] text-ink-3">
            © {new Date().getFullYear()} Uniklife · Built for Indian business
          </span>
        </nav>
        )}
      </div>
    </aside>
  );
}
