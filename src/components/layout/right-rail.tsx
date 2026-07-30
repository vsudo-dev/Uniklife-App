"use client";

import { useMemo } from "react";
import { ArrowUpRight, Sparkles } from "lucide-react";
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
  const myBusinessId = useStore((s) => s.userBusiness.id);
  const myCategory = useStore((s) => s.userBusiness.category);
  const products = useStore((s) => s.products);
  const suggestions = useStore((s) =>
    s.suggestions.filter((p) => {
      if (authUser?.id && p.id === authUser.id) return false;
      const n = (p.name || "").trim().toLowerCase();
      if (meName && n === meName.trim().toLowerCase()) return false;
      if (authUser?.name && n === authUser.name.trim().toLowerCase()) return false;
      return true;
    }),
  );

  /**
   * The brief states what is true right now, or says there is nothing yet.
   *
   * It used to read "N open RFQs match your catalogue" off the count of ALL
   * open RFQs — matched against nothing — and finish with an invented
   * statistic about hourly replies doubling win rates. A member with an empty
   * catalogue was told buyers were waiting for them. Matching is now actually
   * performed against their own product titles and business category, and when
   * there is no match the card says what to do instead of inventing demand.
   */
  const brief = useMemo(() => {
    const myTitles = products
      .filter((p) => myBusinessId && p.businessId === myBusinessId)
      .map((p) => p.title.toLowerCase());
    const terms = [...myTitles, myCategory?.toLowerCase() ?? ""]
      .join(" ")
      .split(/[^a-z0-9]+/)
      .filter((w) => w.length > 3);

    if (!terms.length) {
      return "Add your products and business category — Unik AI then matches live buyer requirements to what you actually sell.";
    }

    const matches = rfqs.filter((r) => {
      const hay = `${r.title} ${r.category ?? ""}`.toLowerCase();
      return terms.some((t) => hay.includes(t));
    });

    if (!matches.length) {
      return rfqs.length
        ? `No open requirement matches your catalogue yet — ${rfqs.length} other${rfqs.length === 1 ? " is" : "s are"} live in the marketplace.`
        : "No open requirements in the marketplace right now. Unik AI will surface them here as buyers post.";
    }
    return `${matches.length} open requirement${matches.length === 1 ? "" : "s"} match your catalogue — "${matches[0].title.slice(0, 60)}" is the closest fit.`;
  }, [products, myBusinessId, myCategory, rfqs]);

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
            <p className="mt-3 text-[12.5px] leading-relaxed text-ink-2">{brief}</p>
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
          <RailHeader title="Open RFQs" href="/marketplace" />
          {rfqs.length > 0 ? (
            <ul className="-mx-2 flex flex-col">
              {rfqs.slice(0, 3).map((r) => (
                <li key={r.id}>
                  <FastLink
                    href="/marketplace"
                    className="group block rounded-xl px-2 py-2 transition hover:bg-card-2/70"
                  >
                    {/* line-clamp needs display:-webkit-box — do NOT add `block`,
                        which overrides it and lets the full text render. */}
                    <span className="line-clamp-2 text-[13px] font-semibold leading-snug text-ink group-hover:text-brand">
                      {r.title}
                    </span>
                    <span className="mt-1 block text-[11.5px] text-ink-3">
                      {r.budget ? `${r.budget} · ` : ""}
                      {r.quotes} quote{r.quotes === 1 ? "" : "s"} · {r.closes}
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
          <RailHeader title="Upcoming events" href="/events" />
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
          <RailHeader title="People to know" href="/explore" />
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
        /* X/Twitter card: generous radius, single hairline border, roomy pad */
        "rounded-2xl border border-line bg-card p-4 shadow-soft",
        className,
      )}
    >
      {children}
    </section>
  );
}

function RailHeader({ title, href }: { title: string; href: string }) {
  return (
    <div className="mb-1.5 flex items-center justify-between gap-2">
      {/* Big, bold section title — no colored icon chip (X style) */}
      <h2 className="truncate text-[17px] font-extrabold tracking-tight text-ink">
        {title}
      </h2>
      <FastLink
        href={href}
        className="shrink-0 rounded-full px-2 py-0.5 text-[12px] font-semibold text-brand transition hover:bg-brand/10"
      >
        See all
      </FastLink>
    </div>
  );
}

function EmptyLine({ text }: { text: string }) {
  return <p className="mt-2 px-0.5 text-[12px] leading-relaxed text-ink-3">{text}</p>;
}
