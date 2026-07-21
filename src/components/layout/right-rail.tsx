"use client";

import {
  ArrowUpRight,
  CalendarDays,
  FileText,
  Sparkles,
  Users,
} from "lucide-react";
import { PersonCard } from "@/components/people/person-card";
import { EventCard } from "@/components/events/event-card";
import { useStore } from "@/lib/store";
import { cn } from "@/lib/utils";
import { FastLink } from "./nav-progress";

/** Pages that own full width — no insights rail. */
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
] as const;

/**
 * Right insights rail — designed as a sibling of the feed inside AppContent,
 * not a separate full-height pane with a hard border.
 *
 * Sticky under the top bar · soft cards · LinkedIn density.
 */
export function RightRail() {
  const events = useStore((s) => s.events);
  const rfqs = useStore((s) => s.rfqs);
  const authUser = useStore((s) => s.authUser);
  const meName = useStore((s) => s.userProfile.name);
  const suggestions = useStore((s) =>
    s.suggestions.filter((p) => {
      if (authUser?.id && p.id === authUser.id) return false;
      const n = (p.name || "").trim().toLowerCase();
      if (meName && n === meName.trim().toLowerCase()) return false;
      if (authUser?.name && n === authUser.name.trim().toLowerCase()) return false;
      return true;
    }),
  );

  return (
    <aside
      className={cn(
        /* Show the insights rail (Unik AI brief) from ~1120px up — not just xl.
           Below xl it's a touch narrower so the feed column stays readable on
           laptops (e.g. a 1440px panel at 125% scaling = 1152 CSS px). */
        "sticky top-[calc(3.5rem+0.75rem)] hidden w-[272px] shrink-0 min-[1120px]:block xl:w-[300px]",
        "max-h-[calc(100dvh-3.5rem-1.5rem)]",
      )}
      aria-label="Insights"
    >
      {/* Only the insights stack scrolls — premium overlay scrollbar, soft edge fade */}
      {/* [&>*]:shrink-0 — without it the flex column squishes each card to fit
          the max-height (the AI brief collapsed to ~48px and clipped its body);
          keeping natural heights lets the panel scroll instead. */}
      {/* pb-20 clears the fixed "Grow my business" pill, which otherwise sat on
          top of the rail's footer links. */}
      <div className="scroll-panel scroll-panel-nav scroll-panel-fade flex max-h-[calc(100dvh-3.5rem-1.5rem)] flex-col gap-3 pb-20 [&>*]:shrink-0">
        {/* AI brief — lead module */}
        <RailCard className="relative overflow-hidden border-ai/15 bg-gradient-to-br from-ai/[0.07] via-card to-brand/[0.04]">
          <div
            className="pointer-events-none absolute -top-10 -right-8 size-28 rounded-full bg-ai/10 blur-2xl"
            aria-hidden
          />
          <div className="relative">
            <div className="flex items-center gap-2">
              <span className="flex size-8 items-center justify-center rounded-xl bg-ai/12 text-ai">
                <Sparkles className="size-3.5" strokeWidth={2} />
              </span>
              <div className="min-w-0">
                <h2 className="text-[13px] font-bold tracking-tight">Unik AI</h2>
                <p className="text-[10px] font-medium text-ink-3">Daily business brief</p>
              </div>
            </div>
            <p className="mt-3 text-[12.5px] leading-relaxed text-ink-2">
              {rfqs.length > 0
                ? `${rfqs.length} open RFQ${rfqs.length === 1 ? "" : "s"} match your catalogue. Responding within an hour doubles your win rate.`
                : "Connect your catalogue and Unik AI will surface matching buyers and leads here."}
            </p>
            <FastLink
              href="/ai"
              className="mt-3 inline-flex items-center gap-1 text-[12px] font-bold text-ai transition hover:underline"
            >
              Open Unik AI <ArrowUpRight className="size-3.5" />
            </FastLink>
          </div>
        </RailCard>

        {/* Open RFQs */}
        <RailCard>
          <RailHeader
            title="Open RFQs"
            href="/marketplace"
            icon={FileText}
            iconClass="bg-market/10 text-market"
          />
          {rfqs.length > 0 ? (
            <ul className="mt-1 divide-y divide-line/70">
              {rfqs.slice(0, 3).map((r) => (
                <li key={r.id}>
                  <FastLink
                    href="/marketplace"
                    className="group flex items-start gap-2.5 rounded-xl py-2.5 transition hover:bg-card-2/80 -mx-1.5 px-1.5"
                  >
                    <span className="mt-0.5 flex size-8 shrink-0 items-center justify-center rounded-lg bg-market/10 text-market">
                      <FileText className="size-3.5" />
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-[13px] font-semibold leading-snug group-hover:text-brand">
                        {r.title}
                      </span>
                      <span className="mt-0.5 block text-[11px] text-ink-3">
                        {r.budget ? `${r.budget} · ` : ""}
                        {r.quotes} quote{r.quotes === 1 ? "" : "s"} · {r.closes}
                      </span>
                    </span>
                  </FastLink>
                </li>
              ))}
            </ul>
          ) : (
            <EmptyLine text="New trade leads will appear here." />
          )}
        </RailCard>

        {/* Events */}
        <RailCard>
          <RailHeader
            title="Upcoming events"
            href="/events"
            icon={CalendarDays}
            iconClass="bg-events/10 text-events"
          />
          {events.length > 0 ? (
            <div className="mt-1 space-y-1">
              {events.slice(0, 2).map((e) => (
                <div
                  key={e.id}
                  className="-mx-1.5 rounded-xl px-1.5 py-2 transition hover:bg-card-2/80"
                >
                  <EventCard event={e} variant="compact" />
                </div>
              ))}
            </div>
          ) : (
            <EmptyLine text="Events from your network show up here." />
          )}
        </RailCard>

        {/* Network */}
        <RailCard>
          <RailHeader
            title="People to know"
            href="/explore"
            icon={Users}
            iconClass="bg-brand/10 text-brand"
          />
          {suggestions.length > 0 ? (
            <div className="mt-1 space-y-3">
              {suggestions.slice(0, 3).map((p) => (
                <PersonCard key={p.name} person={p} variant="row" />
              ))}
            </div>
          ) : (
            <EmptyLine text="Suggested connections appear as you grow." />
          )}
        </RailCard>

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

/* ─── Rail primitives ──────────────────────────────────────────────────── */

function RailCard({
  children,
  className,
}: {
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <section
      className={cn(
        "rounded-2xl border border-line/80 bg-card p-3.5 shadow-soft",
        className,
      )}
    >
      {children}
    </section>
  );
}

function RailHeader({
  title,
  href,
  icon: Icon,
  iconClass,
}: {
  title: string;
  href: string;
  icon: typeof FileText;
  iconClass: string;
}) {
  return (
    <div className="mb-1 flex items-center justify-between gap-2">
      <div className="flex min-w-0 items-center gap-2">
        <span
          className={cn(
            "flex size-7 shrink-0 items-center justify-center rounded-lg",
            iconClass,
          )}
        >
          <Icon className="size-3.5" />
        </span>
        <h2 className="truncate text-[13px] font-bold tracking-tight">{title}</h2>
      </div>
      <FastLink
        href={href}
        className="shrink-0 rounded-lg px-1.5 py-0.5 text-[11px] font-semibold text-brand transition hover:bg-brand/10"
      >
        See all
      </FastLink>
    </div>
  );
}

function EmptyLine({ text }: { text: string }) {
  return <p className="mt-2 px-0.5 text-[12px] leading-relaxed text-ink-3">{text}</p>;
}
