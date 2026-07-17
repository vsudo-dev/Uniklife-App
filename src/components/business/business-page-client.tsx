"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { ArrowLeft, Loader2, TriangleAlert } from "lucide-react";
import { BusinessProfile } from "@/components/business/business-profile";
import { btn } from "@/components/ui/button";
import { fetchBusinessByKey, findBusinessLocal } from "@/lib/businesses";
import type { Business } from "@/lib/mock";
import { useStore } from "@/lib/store";
import { trackContentView } from "@/lib/user-analytics";

/**
 * /business/[slug] — resolves real businesses (and your own) like profile pages.
 * Store first, then Supabase by id / slug / name.
 */
export function BusinessPageClient({ slug }: { slug: string }) {
  const key = decodeURIComponent(slug || "").trim();
  const businesses = useStore((s) => s.businesses);
  const userBusiness = useStore((s) => s.userBusiness);
  const authUser = useStore((s) => s.authUser);

  const fromStore = findBusinessLocal(key, businesses, userBusiness, authUser?.id);

  const [remote, setRemote] = useState<Business | null>(null);
  const [loading, setLoading] = useState(!fromStore);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (fromStore) {
      setLoading(false);
      setError(null);
      return;
    }
    let active = true;
    setLoading(true);
    void fetchBusinessByKey(key).then(({ business, error: err }) => {
      if (!active) return;
      if (err) setError(err);
      else if (!business) setError("This business is unavailable or was removed.");
      else {
        const isOwn = !!(authUser?.id && business.ownerId === authUser.id);
        setRemote(isOwn ? { ...business, isOwn: true } : business);
      }
      setLoading(false);
    });
    return () => {
      active = false;
    };
  }, [key, fromStore, authUser?.id]);

  const business = fromStore ?? remote;

  useEffect(() => {
    if (business?.name) document.title = `${business.name} · Unikbiz`;
  }, [business?.name]);

  useEffect(() => {
    if (!business?.id || !business.ownerId) return;
    void trackContentView({
      kind: "business",
      subjectId: business.id,
      ownerId: business.ownerId,
    });
  }, [business?.id, business?.ownerId]);

  if (loading) {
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
          <Link href="/directory" className={btn("outline", "md")}>
            <ArrowLeft className="size-4" /> Directory
          </Link>
          <Link href="/profile" className={btn("primary", "md")}>
            Your business
          </Link>
        </div>
      </div>
    );
  }

  return <BusinessProfile business={business} />;
}
