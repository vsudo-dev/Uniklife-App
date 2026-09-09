"use client";

/**
 * Resolves the business from the URL, then hands off to the settings form.
 *
 * The lookup goes through `listMyBusinesses` rather than a public fetch on
 * purpose: this page edits a business, so the only ones it should be able to
 * open are the ones the signed-in member manages. A member who follows a
 * settings link for someone else's business gets "not yours" rather than a
 * form that fails on save — RLS would refuse the write anyway, but finding out
 * at save time is a worse way to learn it.
 */

import { useEffect, useState } from "react";
import Link from "next/link";
import { Loader2 } from "@/components/ui/icons";
import { btn } from "@/components/ui/button";
import { BusinessSettings } from "@/components/business-profiles/business-settings";
import { listMyBusinesses, type MyBusiness } from "@/lib/business-profiles";
import { useStore } from "@/lib/store";

export function BusinessSettingsClient({ slug }: { slug: string }) {
  const authUser = useStore((s) => s.authUser);
  const [business, setBusiness] = useState<MyBusiness | null>(null);
  const [state, setState] = useState<"loading" | "ready" | "denied">("loading");

  useEffect(() => {
    let alive = true;
    void (async () => {
      const mine = await listMyBusinesses(authUser?.id ?? null);
      if (!alive) return;
      const match =
        mine.find((b) => b.slug === slug) ?? mine.find((b) => b.id === slug) ?? null;
      setBusiness(match);
      setState(match ? "ready" : "denied");
    })();
    return () => {
      alive = false;
    };
  }, [slug, authUser?.id]);

  if (state === "loading") {
    return (
      <div className="grid place-items-center py-16">
        <Loader2 className="size-5 animate-spin text-ink-3" />
      </div>
    );
  }

  if (state === "denied" || !business) {
    return (
      <div className="rounded-2xl border border-line bg-card-2/40 p-6 text-center">
        <p className="text-[13.5px] font-semibold text-ink">This is not one of your businesses</p>
        <p className="mt-1 text-[12.5px] text-ink-2">
          You can only edit a business you manage.
        </p>
        <Link href="/businesses" className={`${btn()} mt-4 inline-flex`}>
          Your businesses
        </Link>
      </div>
    );
  }

  return <BusinessSettings business={business} />;
}
