"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { ArrowLeft, Loader2, TriangleAlert } from "@/components/ui/icons";
import { BusinessProfile } from "@/components/business/business-profile";
import { btn } from "@/components/ui/button";
import { fetchBusinessByKey, findBusinessLocal } from "@/lib/businesses";
import type { Business } from "@/lib/mock";
import { useStore } from "@/lib/store";
import { trackContentView } from "@/lib/user-analytics";

/**
 * /business/[slug] — always loads the live Supabase row.
 * Local store is only a soft skeleton while the network request is in flight
 * (never mock/demo seed data).
 */
export function BusinessPageClient({ slug }: { slug: string }) {
  const key = decodeURIComponent(slug || "").trim();
  const businesses = useStore((s) => s.businesses);
  const userBusiness = useStore((s) => s.userBusiness);
  const authUser = useStore((s) => s.authUser);

  const localHint = findBusinessLocal(key, businesses, userBusiness, authUser?.id);

  const [business, setBusiness] = useState<Business | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError(null);

    void fetchBusinessByKey(key).then(({ business: remote, error: err }) => {
      if (!active) return;

      if (remote) {
        const isOwn = !!(authUser?.id && remote.ownerId === authUser.id);
        setBusiness(isOwn ? { ...remote, isOwn: true } : remote);
        setError(null);
        setLoading(false);
        return;
      }

      // Network miss: allow own unpublished/local draft only (never foreign mock rows)
      if (localHint?.isOwn || (authUser?.id && localHint?.ownerId === authUser.id)) {
        setBusiness({ ...localHint, isOwn: true });
        setError(null);
        setLoading(false);
        return;
      }

      setBusiness(null);
      setError(err || "This business is unavailable or was removed.");
      setLoading(false);
    });

    return () => {
      active = false;
    };
    // localHint intentionally not a dep — we only use it as offline fallback after fetch
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, authUser?.id]);

  useEffect(() => {
    if (business?.name) document.title = `${business.name} · Uniklife`;
  }, [business?.name]);

  useEffect(() => {
    if (!business?.id || !business.ownerId) return;
    if (!/^[0-9a-f-]{36}$/i.test(business.id)) return;
    void trackContentView({
      kind: "business",
      subjectId: business.id,
      ownerId: business.ownerId,
    });
  }, [business?.id, business?.ownerId]);

  if (loading && !business) {
    return (
      <div className="flex min-h-[50dvh] flex-col items-center justify-center gap-3 text-ink-3">
        <Loader2 className="size-7 animate-spin text-brand" />
        <p className="text-sm font-medium">Opening business…</p>
      </div>
    );
  }

  if (!business) {
    return (
      <div className="mx-auto max-w-lg px-3 py-16 text-center">
        <span className="mx-auto flex size-14 items-center justify-center rounded-2xl bg-danger/10 text-danger">
          <TriangleAlert className="size-7" />
        </span>
        <h1 className="mt-4 text-lg font-extrabold">Business not found</h1>
        <p className="mt-2 text-[13px] leading-relaxed text-ink-3">
          {error || "This link may be outdated, or the listing isn’t public yet."}
        </p>
        <div className="mt-6 flex flex-wrap justify-center gap-2">
          <Link href="/explore" className={btn("outline", "md")}>
            <ArrowLeft className="size-4" /> Explore
          </Link>
          <Link href="/directory" className={btn("primary", "md")}>
            Directory
          </Link>
        </div>
      </div>
    );
  }

  return <BusinessProfile business={business} />;
}
