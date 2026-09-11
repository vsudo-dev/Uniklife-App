"use client";

import { useCallback, useEffect, useState } from "react";
import { cn } from "@/lib/utils";

/**
 * The keyboard half of the ARIA tab pattern.
 *
 * Both tab strips below declare `role="tablist"` / `role="tab"`, which promises
 * arrow-key navigation and a single Tab stop — and neither delivered it: every
 * tab was its own Tab stop and the arrows did nothing. This handler plus the
 * roving `tabIndex` on each button close that gap. Arrows move AND select
 * (the "selection follows focus" variant), which matches how every strip here
 * is used: panels are cheap to render, so a focused tab might as well be shown.
 */
function tablistKeys(
  e: React.KeyboardEvent,
  ids: readonly string[],
  current: string,
  select: (id: string) => void,
) {
  let idx = ids.indexOf(current);
  if (idx < 0) idx = 0;
  let next: number | null = null;
  if (e.key === "ArrowRight" || e.key === "ArrowDown") next = (idx + 1) % ids.length;
  else if (e.key === "ArrowLeft" || e.key === "ArrowUp") next = (idx - 1 + ids.length) % ids.length;
  else if (e.key === "Home") next = 0;
  else if (e.key === "End") next = ids.length - 1;
  if (next === null) return;
  e.preventDefault();
  select(ids[next]);
  const list = e.currentTarget.closest('[role="tablist"]');
  (list?.querySelectorAll<HTMLElement>('[role="tab"]')[next])?.focus();
}

/**
 * Keep a tab strip and the address bar in step.
 *
 * Shared by both strips below so they behave identically: the same URL means the
 * same tab whether the screen happens to use the panel-owning `Tabs` or the
 * externally-controlled `SegmentTabs`.
 *
 * Returns the writer to call when a tab is picked; reading is handled here.
 */
/**
 * Keep any tab strip and the address bar in step — including strips that do not
 * use the components below.
 *
 * Exported because several screens predate `Tabs` and own their markup:
 * profile, course detail, the learning hub, communities, business profile and
 * business settings. They keep their own rendering and call this for behaviour,
 * rather than each growing a slightly different copy of it.
 *
 * Pass the ids in the order they appear, the default (which is deliberately kept
 * OUT of the URL), and a setter. The returned function writes the URL; reading,
 * back/forward and hydration safety are handled here.
 */
export function useTabUrl(
  urlKey: string | undefined,
  ids: readonly string[],
  defaultId: string | undefined,
  apply: (id: string) => void,
) {
  const idsKey = ids.join(",");

  /*
    Read on mount, not in a useState initializer: these screens are
    server-rendered, and seeding state from `window` during render is the
    classic hydration mismatch.
  */
  useEffect(() => {
    if (!urlKey || typeof window === "undefined") return;
    const fromUrl = new URLSearchParams(window.location.search).get(urlKey);
    if (fromUrl && ids.includes(fromUrl)) apply(fromUrl);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [urlKey, idsKey]);

  /* Back/forward should move between tabs that were linked to. */
  useEffect(() => {
    if (!urlKey || typeof window === "undefined") return;
    const onPop = () => {
      const fromUrl = new URLSearchParams(window.location.search).get(urlKey);
      if (fromUrl && ids.includes(fromUrl)) apply(fromUrl);
      else if (!fromUrl && defaultId) apply(defaultId);
    };
    window.addEventListener("popstate", onPop);
    return () => window.removeEventListener("popstate", onPop);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [urlKey, idsKey, defaultId]);

  return useCallback(
    (id: string) => {
      if (!urlKey || typeof window === "undefined") return;
      const url = new URL(window.location.href);
      /* The default tab stays out of the URL — merely looking at a screen should
         not rewrite its address. */
      if (id === defaultId) url.searchParams.delete(urlKey);
      else url.searchParams.set(urlKey, id);
      window.history.replaceState(null, "", url.toString());
    },
    [urlKey, defaultId],
  );
}

export type TabItem = {
  id: string;
  label: string;
  badge?: number;
  content: React.ReactNode;
};

export function Tabs({
  items,
  className,
  defaultId,
  activeId,
  onChange,
  urlKey,
}: {
  items: TabItem[];
  className?: string;
  defaultId?: string;
  activeId?: string;
  onChange?: (id: string) => void;
  /**
   * Put the open tab in the address bar, e.g. `urlKey="tab"` gives
   * `/admin/learning?tab=courses`.
   *
   * Without this a tab strip is invisible to the URL: you cannot link someone to
   * the tab you are looking at, a refresh drops you back on the first one, and
   * Back walks out of the whole screen instead of to the previous tab.
   *
   * Written with `history.replaceState`, not `router.replace`, on purpose. A
   * Next navigation would re-render the route and can refetch it, which is a
   * heavy price for what is a purely client-side change of which panel shows —
   * and `useSearchParams` would drag a Suspense requirement into all 24 places
   * this component is used. replaceState also keeps Back meaning "the previous
   * screen" rather than filling history with one entry per tab click.
   */
  urlKey?: string;
}) {
  const [internalActive, setInternalActive] = useState(defaultId ?? items[0]?.id);
  const active = activeId !== undefined ? activeId : internalActive;

  const ids = items.map((t) => t.id);
  const fallback = defaultId ?? items[0]?.id;

  const apply = useCallback(
    (id: string) => {
      setInternalActive(id);
      onChange?.(id);
    },
    [onChange],
  );

  const writeUrl = useTabUrl(urlKey, ids, fallback, apply);

  const select = (id: string) => {
    apply(id);
    writeUrl(id);
  };
  return (
    <div className={className}>
      {/* Wraps to multiple rows instead of a horizontal scroll rail — so
          selecting a tab can never scroll the strip (no overflow container to
          jump) and every tab, including the active one, stays visible. */}
      <div
        role="tablist"
        className={cn(
          "-mx-1 flex flex-wrap gap-0.5 rounded-2xl bg-card-2/80 p-1",
          "touch-manipulation",
        )}
      >
        {items.map((t) => {
          const isActive = active === t.id;
          return (
            <button
              key={t.id}
              role="tab"
              type="button"
              aria-selected={isActive}
              tabIndex={isActive ? 0 : -1}
              onKeyDown={(e) => tablistKeys(e, items.map((i) => i.id), active, select)}
              onClick={() => select(t.id)}
              className={cn("seg-tab", isActive ? "seg-tab-active" : "seg-tab-idle")}
            >
              {t.label}
              {typeof t.badge === "number" && t.badge > 0 && (
                <span
                  className={cn(
                    "ml-0.5 rounded-full px-1.5 py-0.5 text-[10px] font-bold tabular-nums",
                    /* The active tab is a light `--card` pill with `--ink` text,
                       so `text-bg` rendered near-white-on-white — an invisible
                       count in a grey blob. Track the tab's own foreground. */
                    isActive ? "bg-ink/10 text-ink" : "bg-card text-ink-2",
                  )}
                >
                  {t.badge > 99 ? "99+" : t.badge}
                </span>
              )}
            </button>
          );
        })}
      </div>
      <div key={active} role="tabpanel" className="animate-fade mt-3.5 sm:mt-4">
        {items.find((t) => t.id === active)?.content}
      </div>
    </div>
  );
}

/** Standalone segment control for external state (filters, screen tabs). */
export function SegmentTabs<T extends string>({
  items,
  value,
  onChange,
  className,
  urlKey,
  defaultId,
}: {
  items: { id: T; label: string; badge?: number }[];
  value: T;
  onChange: (id: T) => void;
  className?: string;
  /** Same as `Tabs.urlKey` — see the note there. */
  urlKey?: string;
  /**
   * Which tab is "no query string". Defaults to the first item, which is right
   * whenever the strip opens on its first tab; screens whose default is another
   * one (a Received/Sent pair that opens on Sent, say) should say so, or that
   * tab would carry a redundant `?tab=` and the real default none.
   */
  defaultId?: T;
}) {
  const ids = items.map((t) => t.id);
  const fallback = defaultId ?? items[0]?.id;
  const writeUrl = useTabUrl(urlKey, ids, fallback, (id) => onChange(id as T));

  const select = (id: T) => {
    onChange(id);
    writeUrl(id);
  };

  return (
    <div
      role="tablist"
      className={cn(
        "scroll-rail -mx-1 flex gap-0.5 rounded-full bg-card-2/80 p-1",
        className,
      )}
    >
      {items.map((t) => {
        const isActive = value === t.id;
        return (
          <button
            key={t.id}
            role="tab"
            type="button"
            aria-selected={isActive}
            tabIndex={isActive ? 0 : -1}
            onKeyDown={(e) =>
              tablistKeys(e, items.map((i) => i.id), value, (id) => select(id as T))
            }
            onClick={() => select(t.id)}
            className={cn("seg-tab", isActive ? "seg-tab-active" : "seg-tab-idle")}
          >
            {t.label}
            {typeof t.badge === "number" && t.badge > 0 && (
              <span
                className={cn(
                  "ml-0.5 rounded-full px-1.5 py-0.5 text-[10px] font-bold tabular-nums",
                  isActive ? "bg-ink/10 text-ink" : "bg-card-2 text-ink-2",
                )}
              >
                {t.badge > 99 ? "99+" : t.badge}
              </span>
            )}
          </button>
        );
      })}
    </div>
  );
}
