"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { ArrowLeft, Loader2, TriangleAlert } from "@/components/ui/icons";
import { EventDetail } from "@/components/events/event-detail";
import { btn } from "@/components/ui/button";
import { eventPath, fetchEventByKey, findEventLocal } from "@/lib/events";
import type { EventItem } from "@/lib/mock";
import { useStore } from "@/lib/store";

/**
 * /event/[slug] — store-first, then Supabase by slug / id / title.
 * Keeps RSVP + attendee counts live via the global store.
 */
export function EventPageClient({ slug }: { slug: string }) {
  const key = decodeURIComponent(slug || "").trim();
  const storeEvents = useStore((s) => s.events);
  const fromStore = findEventLocal(key, storeEvents);
  const fromStoreId = fromStore?.id ?? null;

  const [remote, setRemote] = useState<EventItem | null>(null);
  const [loading, setLoading] = useState(!fromStoreId);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (fromStoreId) {
      setLoading(false);
      setError(null);
      return;
    }
    if (!key) {
      setLoading(false);
      setError("Missing event");
      return;
    }
    let active = true;
    setLoading(true);
    void fetchEventByKey(key).then(({ event, error: err }) => {
      if (!active) return;
      if (err) setError(err);
      setRemote(event);
      setLoading(false);
    });
    return () => {
      active = false;
    };
  }, [key, fromStoreId]);

  // Prefer live store row when available (fresh attendee counts / register state)
  const live =
    fromStore ||
    (remote ? findEventLocal(remote.id, storeEvents) || remote : null) ||
    remote;

  useEffect(() => {
    if (live?.title) document.title = `${live.title} · Uniklife`;
  }, [live?.title]);

  if (loading) {
    return (
      <div className="flex min-h-[50dvh] flex-col items-center justify-center gap-3 text-ink-3">
        <Loader2 className="size-7 animate-spin text-events" />
        <p className="text-sm font-medium">Opening event…</p>
      </div>
    );
  }

  if (!live) {
    return (
      <div className="mx-auto max-w-lg px-3 py-16 text-center">
        <span className="mx-auto flex size-14 items-center justify-center rounded-2xl bg-danger/10 text-danger">
          <TriangleAlert className="size-7" />
        </span>
        <h1 className="mt-4 text-lg font-extrabold">Event not found</h1>
        <p className="mt-2 text-[13px] text-ink-3">
          {error || "This event may have been removed, or the link is outdated."}
        </p>
        <div className="mt-6 flex justify-center gap-2">
          <Link href="/events" className={btn("primary", "md")}>
            <ArrowLeft className="size-4" /> All events
          </Link>
        </div>
      </div>
    );
  }

  return <EventDetail event={live} canonicalPath={eventPath(live)} />;
}
