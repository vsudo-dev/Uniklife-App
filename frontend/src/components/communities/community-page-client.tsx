"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { ArrowLeft, Loader2 } from "@/components/ui/icons";
import { CommunityProfile } from "@/components/communities/community-profile";
import { communityPathSlug, slugify } from "@/lib/entities";
import type { Community } from "@/lib/mock";
import { supabase } from "@/lib/supabase/client";
import { useStore } from "@/lib/store";

function mapRow(r: Record<string, unknown>): Community {
  const s = (v: unknown, fb = "") => (typeof v === "string" ? v : fb);
  const n = (v: unknown) => (typeof v === "number" ? v : Number(v ?? 0) || 0);
  const rowSlug = s(r.slug) || s(r.id);
  return {
    id: s(r.id) || rowSlug,
    slug: rowSlug,
    name: s(r.name),
    members: String(n(r.member_count) || 1),
    category: s(r.category, "Community"),
    activity: s(r.activity) || undefined,
    grad: "from-community/30 to-msg/20",
    type: s(r.type, "Industry"),
    blurb: s(r.blurb),
    trust: n(r.trust_score) || undefined,
    location: s(r.location) || undefined,
    membership: "Public",
    avatarUrl: s(r.avatar_url) || undefined,
    coverUrl: s(r.cover_url) || undefined,
    ownerId: s(r.owner_id) || undefined,
  };
}

/**
 * Client community page — prefers live store data, falls back to Supabase fetch.
 * Never injects mock seed communities.
 */
export function CommunityPageClient({
  slug,
  initial,
}: {
  slug: string;
  initial: Community | null;
}) {
  const storeCommunities = useStore((s) => s.communities);
  const [remote, setRemote] = useState<Community | null>(initial);
  const [loading, setLoading] = useState(!initial);

  const fromStore = useMemo(() => {
    return (
      storeCommunities.find((c) => communityPathSlug(c) === slug) ||
      storeCommunities.find((c) => c.slug === slug) ||
      storeCommunities.find((c) => c.id === slug) ||
      storeCommunities.find((c) => (c.slug || "").startsWith(`${slug}-`)) ||
      storeCommunities.find((c) => slugify(c.name) === slug) ||
      null
    );
  }, [storeCommunities, slug]);

  useEffect(() => {
    if (initial) {
      setRemote(initial);
      setLoading(false);
    }
  }, [initial]);

  useEffect(() => {
    // Prefer freshest store row over stale server props when both exist.
    if (fromStore) {
      setRemote((prev) => {
        if (!prev) return fromStore;
        // Merge store over remote for photos / blurb
        return {
          ...prev,
          ...fromStore,
          avatarUrl: fromStore.avatarUrl ?? prev.avatarUrl,
          coverUrl: fromStore.coverUrl ?? prev.coverUrl,
          blurb: fromStore.blurb || prev.blurb,
          members: fromStore.members || prev.members,
        };
      });
      setLoading(false);
    }
  }, [fromStore]);

  useEffect(() => {
    if (initial || fromStore) return;
    let active = true;
    (async () => {
      if (!supabase) {
        if (active) setLoading(false);
        return;
      }
      const safe = slug.replace(/[^a-z0-9_-]/gi, "").slice(0, 120);
      let { data } = await supabase.from("communities").select("*").eq("slug", safe).maybeSingle();
      if (!data && /^[0-9a-f-]{36}$/i.test(safe)) {
        const byId = await supabase.from("communities").select("*").eq("id", safe).maybeSingle();
        data = byId.data;
      }
      if (!data) {
        const soft = await supabase.from("communities").select("*").ilike("slug", `${safe}%`).limit(8);
        data =
          soft.data?.find((r) => String((r as { slug?: string }).slug) === safe) ??
          soft.data?.find((r) => String((r as { slug?: string }).slug || "").startsWith(`${safe}-`)) ??
          null;
      }
      if (!active) return;
      if (data) setRemote(mapRow(data as Record<string, unknown>));
      setLoading(false);
    })();
    return () => {
      active = false;
    };
  }, [slug, initial, fromStore]);

  const community = fromStore
    ? {
        ...(remote ?? fromStore),
        ...fromStore,
        avatarUrl: fromStore.avatarUrl ?? remote?.avatarUrl,
        coverUrl: fromStore.coverUrl ?? remote?.coverUrl,
      }
    : remote;

  if (loading && !community) {
    return (
      <div className="flex items-center justify-center gap-2 py-24 text-ink-3">
        <Loader2 className="size-5 animate-spin" /> Loading community…
      </div>
    );
  }

  if (!community) {
    return (
      <div className="mx-auto max-w-lg space-y-4 py-16 text-center">
        <p className="text-lg font-extrabold">Community not found</p>
        <p className="text-[13px] text-ink-3">
          This community may have been removed, or the link is outdated.
        </p>
        <Link
          href="/communities"
          className="inline-flex items-center gap-1 text-[13px] font-semibold text-brand"
        >
          <ArrowLeft className="size-4" /> Back to communities
        </Link>
      </div>
    );
  }

  return <CommunityProfile community={community} />;
}
