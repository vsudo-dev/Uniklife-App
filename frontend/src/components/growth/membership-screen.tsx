"use client";

/**
 * /membership — the member's level and how to move up.
 *
 * Levels are bought offline: the member asks here (a purchase request with the
 * price snapshotted from the active offer), our team contacts them with payment
 * details, and once staff confirm the payment the level is granted. The member
 * can never change their own level — the database refuses it — so this screen
 * only ever asks.
 */

import { useCallback, useEffect, useMemo, useState } from "react";
import { useSearchParams } from "next/navigation";
import { Check, Clock, Crown, Loader2 } from "@/components/ui/icons";
import { btn } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { JourneyIcon } from "@/components/profile/journey-rail";
import {
  cancelPurchase,
  fetchCatalog,
  myPurchases,
  requestPurchase,
  type PurchaseCatalog,
  type PurchaseRequest,
  type PurchaseStatus,
} from "@/lib/purchases";
import { JOURNEY_STAGES, journeyRank, parseJourney, type JourneyKey } from "@/lib/uniklife";
import { useMemberLevelOrDefault } from "@/lib/use-member-level";
import { toast, useStore } from "@/lib/store";
import { cn } from "@/lib/utils";

const inr = (n: number) => `₹${n.toLocaleString("en-IN")}`;

const STATUS_TEXT: Record<PurchaseStatus, { label: string; cls: string }> = {
  pending: { label: "Payment pending", cls: "bg-amber-500/15 text-amber-700 dark:text-amber-400" },
  paid: { label: "Confirmed", cls: "bg-emerald-500/15 text-emerald-700 dark:text-emerald-400" },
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
  const [justSent, setJustSent] = useState<JourneyKey | null>(null);

  const load = useCallback(async () => {
    const [cat, mine] = await Promise.all([fetchCatalog(), myPurchases()]);
    setCatalog(cat.data);
    setPurchases(mine.data);
  }, []);

  useEffect(() => {
    void load();
  }, [load, signedIn]);

  const pendingByLevel = useMemo(() => {
    const m = new Map<string, PurchaseRequest>();
    for (const p of purchases) if (p.kind === "level" && p.status === "pending" && p.level) m.set(p.level, p);
    return m;
  }, [purchases]);

  async function onBuy(level: JourneyKey) {
    if (!signedIn) {
      toast("Sign in to get a membership level", "danger");
      return;
    }
    setBusy(level);
    try {
      const res = await requestPurchase({ kind: "level", level });
      if (res.ok) {
        setJustSent(level);
        await load();
      } else toast(res.error || "Could not send your request", "danger");
    } finally {
      setBusy(null);
    }
  }

  async function onCancel(req: PurchaseRequest) {
    setBusy(req.id);
    try {
      const res = await cancelPurchase(req.id);
      if (res.ok) {
        if (justSent === req.level) setJustSent(null);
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
          Levels go BOSS → UBM → MSGB → SIP → VKM. Ask for a level below, our team will contact you
          with payment details, and you&apos;re upgraded as soon as your payment is confirmed.
        </p>
      </header>

      <div className="space-y-3">
        {JOURNEY_STAGES.map((stage) => {
          const offer = catalog?.levels.find((l) => l.level === stage.key && l.active);
          const isCurrent = stage.key === current;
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
                      {offer ? inr(offer.priceInr) : catalog ? "Not available yet" : ""}
                    </span>
                  </div>
                  <p className="mt-1 text-[12.5px] leading-relaxed text-ink-3">{unlockCopy(stage.key)}</p>

                  <div className="mt-3">
                    {isCurrent ? (
                      <span className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-500/15 px-3 py-1.5 text-[12px] font-bold text-emerald-700 dark:text-emerald-400">
                        <Check className="size-3.5" /> Your level
                      </span>
                    ) : below ? (
                      <span className="text-[12px] text-ink-3">Included in your level</span>
                    ) : pending ? (
                      <div className="space-y-2">
                        {justSent === stage.key && (
                          <p className="rounded-xl bg-card-2 px-3 py-2 text-[12.5px] text-ink-2">
                            Request sent — our team will confirm your payment. You&apos;ll be upgraded once
                            it&apos;s confirmed. Our team will contact you with payment details.
                          </p>
                        )}
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="inline-flex items-center gap-1.5 rounded-xl bg-amber-500/15 px-3 py-1.5 text-[12px] font-bold text-amber-700 dark:text-amber-400">
                            <Clock className="size-3.5" /> Payment pending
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
                    ) : offer ? (
                      <button
                        type="button"
                        disabled={busy === stage.key}
                        onClick={() => void onBuy(stage.key)}
                        className={btn("primary", "sm")}
                      >
                        {busy === stage.key && <Loader2 className="size-3.5 animate-spin" />}
                        Get {stage.code}
                      </button>
                    ) : null}
                  </div>
                </div>
              </div>
            </Card>
          );
        })}
      </div>

      <section className="space-y-2">
        <h2 className="text-[14px] font-bold text-ink">My purchases</h2>
        {purchases.length === 0 ? (
          <p className="text-[12.5px] text-ink-3">Nothing yet. Requests you make show up here.</p>
        ) : (
          <Card className="divide-y divide-line">
            {purchases.map((p) => {
              const st = STATUS_TEXT[p.status] ?? STATUS_TEXT.pending;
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
