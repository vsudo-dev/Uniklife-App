"use client";

import { useEffect, useState } from "react";
import { Loader2, Plus, RefreshCw } from "lucide-react";
import { btn } from "@/components/ui/button";
import { SectionHeader } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { JoinButton } from "@/components/actions/buttons";
import { CommunityCard, CommunityRow } from "@/components/communities/community-card";
import { openComposer, useStore } from "@/lib/store";
import { refetchNow } from "@/lib/supabase/live";

export function CommunitiesScreen() {
  const communities = useStore((s) => s.communities);
  const joinedMap = useStore((s) => s.joined);
  const live = useStore((s) => s.live);
  const [refreshing, setRefreshing] = useState(false);

  // Always re-pull on mount so refresh / navigation shows Supabase communities.
  useEffect(() => {
    let active = true;
    setRefreshing(true);
    void refetchNow().finally(() => {
      if (active) setRefreshing(false);
    });
    return () => {
      active = false;
    };
  }, []);

  async function refresh() {
    setRefreshing(true);
    await refetchNow();
    setRefreshing(false);
  }

  const joined = communities.filter((c) => joinedMap[c.id] || c.joined);
  const discover = communities.filter((c) => !(joinedMap[c.id] || c.joined));

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="page-title text-xl">Communities</h1>
          <p className="page-sub">
            {communities.length === 0
              ? live
                ? "No communities yet — create one to get started."
                : "Loading communities…"
              : `${communities.length} community${communities.length === 1 ? "" : "ies"} · knowledge, networking and trade`}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button type="button" className={btn("ghost", "sm")} onClick={() => void refresh()} disabled={refreshing}>
            {refreshing ? <Loader2 className="size-3.5 animate-spin" /> : <RefreshCw className="size-3.5" />}
            Refresh
          </button>
          <button type="button" onClick={() => openComposer("community")} className={btn("community", "sm")}>
            <Plus className="size-3.5" /> Create
          </button>
        </div>
      </div>

      {refreshing && communities.length === 0 ? (
        <div className="flex items-center justify-center gap-2 py-16 text-ink-3">
          <Loader2 className="size-5 animate-spin" /> Loading communities…
        </div>
      ) : (
        <>
          <section>
            <SectionHeader title="Your communities" sub={`${joined.length} joined`} />
            {joined.length === 0 ? (
              <EmptyState
                title="No communities joined yet"
                description={
                  discover.length > 0
                    ? "Join a community below, or create your own."
                    : "Create a community to get started."
                }
                action={
                  <button type="button" onClick={() => openComposer("community")} className={btn("community", "sm")}>
                    <Plus className="size-3.5" /> Create community
                  </button>
                }
              />
            ) : (
              <div className="card divide-y divide-line">
                {joined.map((c) => (
                  <CommunityRow key={c.id} community={c} showActivity action={<JoinButton id={c.id} />} />
                ))}
              </div>
            )}
          </section>

          <section>
            <SectionHeader title="Discover" sub="Communities on the platform" />
            {discover.length === 0 ? (
              communities.length === 0 ? (
                <EmptyState
                  title="No communities yet"
                  description="Be the first to create one."
                  action={
                    <button type="button" onClick={() => openComposer("community")} className={btn("primary", "sm")}>
                      <Plus className="size-3.5" /> Create
                    </button>
                  }
                />
              ) : (
                <EmptyState title="You're in every community here 🎉" />
              )
            ) : (
              <div className="grid gap-3 sm:grid-cols-2">
                {discover.map((c) => (
                  <CommunityCard key={c.id} community={c} action={<JoinButton id={c.id} full />} />
                ))}
              </div>
            )}
          </section>
        </>
      )}
    </div>
  );
}
