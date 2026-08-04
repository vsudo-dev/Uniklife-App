"use client";

import { usePathname, useSearchParams } from "next/navigation";
import {
  AiBriefModule,
  CommunitiesDiscoverModule,
  CommunitiesYoursModule,
  CommunityCreateModule,
  CommunityEventsModule,
  CommunityPeersModule,
  EventHostModule,
  EventsUpcomingModule,
  EventsYoursModule,
  InviteLinkModule,
  InviteProgressModule,
  MarketPostModule,
  OpenRfqsModule,
  PeopleModule,
  PointsGuideModule,
  RfqsMineModule,
  StandingModule,
  SuppliersModule,
} from "@/components/layout/rail-modules";
import { type NavGate } from "@/lib/nav";
import { railPlanFor, type RailModuleId } from "@/lib/rail";
import { useSurfaces } from "@/lib/surfaces";
import { cn } from "@/lib/utils";
import { FastLink } from "./nav-progress";

export { RAIL_HIDDEN_PREFIXES } from "@/lib/rail";

/** Module id → component. The plan in @/lib/rail decides which ones run. */
const MODULES: Record<RailModuleId, () => React.ReactElement | null> = {
  "ai-brief": AiBriefModule,
  people: PeopleModule,
  "events-upcoming": EventsUpcomingModule,
  "open-rfqs": OpenRfqsModule,
  "communities-yours": CommunitiesYoursModule,
  "communities-discover": CommunitiesDiscoverModule,
  "community-peers": CommunityPeersModule,
  "community-events": CommunityEventsModule,
  "community-create": CommunityCreateModule,
  "events-yours": EventsYoursModule,
  "event-host": EventHostModule,
  "rfqs-mine": RfqsMineModule,
  "market-post": MarketPostModule,
  suppliers: SuppliersModule,
  standing: StandingModule,
  "points-guide": PointsGuideModule,
  "invite-link": InviteLinkModule,
  "invite-progress": InviteProgressModule,
};

/**
 * Modules that only make sense while their section exists.
 *
 * The rail is rendered by the layout, so it outlives any one screen — without
 * this, switching Requirements off would still leave "Post a requirement"
 * sitting beside every page in the app.
 */
const MODULE_GATE: Partial<Record<RailModuleId, NavGate>> = {
  "open-rfqs": "requirements",
  "rfqs-mine": "requirements",
  "market-post": "requirements",
  suppliers: "products",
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
  /* The marketplace rail follows the tab, which lives in the URL so it can be
     linked to and so the rail — rendered by the layout, not the screen — can
     see it at all. */
  const tab = useSearchParams().get("tab");
  const surfaces = useSurfaces();
  const plan = railPlanFor(pathname, tab).filter((id) => {
    const gate = MODULE_GATE[id];
    return !gate || surfaces[gate];
  });

  return (
    <aside
      className={cn(
        /* Show the insights rail from ~1120px up — not just xl. Below xl it's a
           touch narrower so the feed column stays readable on laptops (e.g. a
           1440px panel at 125% scaling = 1152 CSS px). */
        "sticky top-[calc(3.5rem+0.75rem)] hidden w-[272px] shrink-0 min-[1120px]:block xl:w-[300px]",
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
      <div className="scroll-panel scroll-panel-nav scroll-panel-fade flex max-h-[calc(100dvh-3.5rem-1.5rem)] flex-col gap-2.5 pb-20 [&>*]:shrink-0">
        {plan.map((id) => {
          const Module = MODULES[id];
          return Module ? <Module key={id} /> : null;
        })}

        {/* Footer — soft legal strip, not a third column chrome */}
        <nav
          className="flex flex-wrap gap-x-2.5 gap-y-1 px-1 pt-1 text-[11px] text-ink-3"
          aria-label="Legal"
        >
          {[
            { href: "/settings", label: "Settings" },
            { href: "/pricing", label: "Pricing" },
            { href: "/workspace", label: "Workspace" },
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
            © {new Date().getFullYear()} Unikbiz · Built for Indian business
          </span>
        </nav>
      </div>
    </aside>
  );
}
