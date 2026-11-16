"use client";

/**
 * /membership — the member's level and how to move up.
 *
 * Levels go in order (BOSS → UBM → MSGB → SIP → VKM), each at its own price.
 * Only the next level above the member's own can be enrolled in; "Enrol · ₹X"
 * opens the online checkout at /enrol/<offer>, and the level is granted once
 * the gateway confirms the payment. The database enforces the ladder too.
 * Older offline requests (staff-confirmed) still show here as pending.
 */

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Check, Clock, Crown, Lock } from "@/components/ui/icons";
import { btn } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { JourneyIcon } from "@/components/profile/journey-rail";
import {
  cancelPurchase,
  fetchCatalog,
  myPurchases,
  type PurchaseCatalog,
  type PurchaseRequest,
  type PurchaseStatus,
} from "@/lib/purchases";
import { fetchEnrolOffers, enrolHref, type EnrolOffer } from "@/lib/enrol";
import { JOURNEY_STAGES, journeyRank, parseJourney, type JourneyKey } from "@/lib/uniklife";
import { useMemberLevelOrDefault } from "@/lib/use-member-level";
import { toast, useStore } from "@/lib/store";
import { cn } from "@/lib/utils";

const inr = (n: number) => `₹${n.toLocaleString("en-IN")}`;

const STATUS_TEXT: Record<PurchaseStatus | "awaiting_payment", { label: string; cls: string }> = {
  awaiting_payment: { label: "Awaiting payment", cls: "bg-card-2 text-ink-3" },
  pending: { label: "Enrolment pending", cls: "bg-amber-500/15 text-amber-700 dark:text-amber-400" },
  paid: { label: "Enrolment confirmed", cls: "bg-emerald-500/15 text-emerald-700 dark:text-emerald-400" },
  cancelled: { label: "Cancelled", cls: "bg-card-2 text-ink-3" },
  rejected: { label: "Not approved", cls: "bg-red-500/15 text-red-700 dark:text-red-400" },
  refunded: { label: "Refunded", cls: "bg-card-2 text-ink-3" },
};

function unlockCopy(key: JourneyKey): string {
  const code = key.toUpperCase();
  if (key === "boss") return "Where every member starts — courses, events and posts open to everyone.";
  return `Opens courses, events and posts for ${code} members, plus everything from the levels before it.`;
}

export function MembershipScreen() {
  const current = useMemberLevelOrDefault();
  const signedIn = useStore((s) => !!s.authUser);
  const params = useSearchParams();
  const focus = parseJourney(params?.get("level"));

  const [catalog, setCatalog] = useState<PurchaseCatalog | null>(null);
  const [purchases, setPurchases] = useState<PurchaseRequest[]>([]);
  const [busy, setBusy] = useState<string | null>(null);
  const [offers, setOffers] = useState<EnrolOffer[]>([]);

  const load = useCallback(async () => {
    const [cat, mine, live] = await Promise.all([fetchCatalog(), myPurchases(), fetchEnrolOffers()]);
    setCatalog(cat.data);
    setPurchases(mine.data);
    setOffers(live);
  }, []);

  /* Coming back from checkout in another tab: re-read level and enrolments. */
  useEffect(() => {
    const onFocus = () => void load();
    window.addEventListener("focus", onFocus);
    return () => window.removeEventListener("focus", onFocus);
  }, [load]);

  useEffect(() => {
    void load();
  }, [load, signedIn]);

  const pendingByLevel = useMemo(() => {
    const m = new Map<string, PurchaseRequest>();
    for (const p of purchases) if (p.kind === "level" && p.status === "pending" && p.level) m.set(p.level, p);
    return m;
  }, [purchases]);

  async function onCancel(req: PurchaseRequest) {
    setBusy(req.id);
    try {
      const res = await cancelPurchase(req.id);
      if (res.ok) {
        toast("Request cancelled", "info");
        await load();
      } else toast(res.error || "Could not cancel", "danger");
    } finally {
      setBusy(null);
    }
  }

  const currentStage = JOURNEY_STAGES.find((s) => s.key === current) ?? JOURNEY_STAGES[0];
  const titleFor = (id: string | null, level: string | null) =>
    level
      ? `${level.toUpperCase()} membership`
      : catalog?.courses.find((c) => c.courseId === id)?.title || "Course";

  return (
    <div className="mx-auto w-full max-w-3xl space-y-5 px-4 py-6">
      <header className="space-y-2">
        <h1 className="flex items-center gap-2 text-xl font-black tracking-tight text-ink">
          <Crown className="size-5 text-brand" /> Membership
        </h1>
        <div className="flex flex-wrap items-center gap-2 text-[13px] text-ink-2">
          Your level
          <span
            className="inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-[11px] font-bold tracking-wider text-white"
            style={{ backgroundColor: currentStage.color }}
          >
            <JourneyIcon journey={currentStage.key} size={13} />
            {currentStage.code}
          </span>
        </div>
        <p className="text-[12.5px] leading-relaxed text-ink-3">
          Levels go in order: BOSS → UBM → MSGB → SIP → VKM. You can enrol in the next level above
          yours, each at its own price, and you&apos;re upgraded as soon as your payment is confirmed.
        </p>
      </header>

      <div className="space-y-3">
        {JOURNEY_STAGES.map((stage) => {
          const offer = catalog?.levels.find((l) => l.level === stage.key && l.active);
          const live = offers.find((o) => o.kind === "membership" && o.level === stage.key);
          const price = live?.priceInr ?? offer?.priceInr;
          const isCurrent = stage.key === current;
          const isNext = journeyRank(stage.key) === journeyRank(current) + 1;
          const prev = JOURNEY_STAGES[JOURNEY_STAGES.findIndex((x) => x.key === stage.key) - 1];
          const below = journeyRank(stage.key) < journeyRank(current);
          const pending = pendingByLevel.get(stage.key);
          return (
            <Card
              key={stage.key}
              className={cn("p-4", focus === stage.key && "ring-2 ring-brand/50")}
            >
              <div className="flex items-start gap-3">
                <span
                  className="flex size-10 shrink-0 items-center justify-center rounded-xl text-white"
                  style={{ backgroundColor: stage.color }}
                >
                  <JourneyIcon journey={stage.key} size={18} />
                </span>
                <div className="min-w-0 flex-1">
                  <div className="flex items-baseline justify-between gap-2">
                    <h2 className="text-[15px] font-black tracking-wider" style={{ color: stage.color }}>
                      {stage.code}
                    </h2>
                    <span className="text-[13px] font-bold tabular-nums text-ink-2">
                      {price ? inr(price) : catalog ? "Not available yet" : ""}
                    </span>
                  </div>
                  <p className="mt-1 text-[12.5px] leading-relaxed text-ink-3">{unlockCopy(stage.key)}</p>

                  <div className="mt-3">
                    {isCurrent ? (
                      <span className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-500/15 px-3 py-1.5 text-[12px] font-bold text-emerald-700 dark:text-emerald-400">
                        <Check className="size-3.5" /> Your level
                      </span>
                    ) : below ? (
                      <span className="inline-flex items-center gap-1.5 text-[12px] font-semibold text-emerald-700 dark:text-emerald-400">
                        <Check className="size-3.5" /> Completed · included in your level
                      </span>
                    ) : pending ? (
                      <div className="space-y-2">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="inline-flex items-center gap-1.5 rounded-xl bg-amber-500/15 px-3 py-1.5 text-[12px] font-bold text-amber-700 dark:text-amber-400">
                            <Clock className="size-3.5" /> Enrolment pending
                          </span>
                          <button
                            type="button"
                            disabled={busy === pending.id}
                            onClick={() => void onCancel(pending)}
                            className={btn("outline", "sm")}
                          >
                            Cancel
                          </button>
                        </div>
                      </div>
                    ) : !isNext ? (
                      <span className="inline-flex items-center gap-1.5 text-[12px] text-ink-3">
                        <Lock className="size-3.5" /> Unlocks after {prev?.code ?? "the level before"}
                      </span>
                    ) : live && signedIn ? (
                      <Link href={enrolHref(live.slug)} className={btn("primary", "sm")}>
                        Enrol · {inr(live.priceInr)}
                      </Link>
                    ) : live ? (
                      <Link
                        href={`/login?next=${encodeURIComponent(enrolHref(live.slug))}`}
                        className={btn("primary", "sm")}
                      >
                        Sign in to enrol · {inr(live.priceInr)}
                      </Link>
                    ) : null}
                  </div>
                </div>
              </div>
            </Card>
          );
        })}
      </div>

      <section className="space-y-2">
        <h2 className="text-[14px] font-bold text-ink">My enrolments</h2>
        {purchases.length === 0 ? (
          <p className="text-[12.5px] text-ink-3">Nothing yet. Your enrolments show up here.</p>
        ) : (
          <Card className="divide-y divide-line">
            {purchases.map((p) => {
              const st = STATUS_TEXT[p.status as keyof typeof STATUS_TEXT] ?? STATUS_TEXT.pending;
              return (
                <div key={p.id} className="flex items-center justify-between gap-3 px-4 py-3">
                  <div className="min-w-0">
                    <p className="truncate text-[13px] font-semibold text-ink">{titleFor(p.courseId, p.level)}</p>
                    <p className="text-[11.5px] text-ink-3">
                      {inr(p.priceInr)} ·{" "}
                      {p.createdAt ? new Date(p.createdAt).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" }) : ""}
                      {p.paymentMethod ? ` · paid by ${p.paymentMethod.toUpperCase()}` : ""}
                    </p>
                  </div>
                  <div className="flex shrink-0 items-center gap-2">
                    <span className={cn("rounded-full px-2.5 py-0.5 text-[11px] font-bold", st.cls)}>{st.label}</span>
                    {p.status === "pending" && (
                      <button
                        type="button"
                        disabled={busy === p.id}
                        onClick={() => void onCancel(p)}
                        className="text-[11.5px] font-semibold text-ink-3 hover:text-ink"
                      >
                        Cancel
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </Card>
        )}
      </section>
    </div>
  );
}
