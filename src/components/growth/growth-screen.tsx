"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import type { LucideIcon } from "lucide-react";
import {
  Check,
  Copy,
  Crown,
  Gift,
  IndianRupee,
  Loader2,
  Mail,
  MessageCircle,
  QrCode,
  Scale,
  Share2,
  Sparkles,
  Trophy,
  UserPlus,
  Users,
} from "lucide-react";
import { Avatar } from "@/components/ui/avatar";
import { btn } from "@/components/ui/button";
import { Tabs } from "@/components/ui/tabs";
import { ProgressRing } from "@/components/ui/progress-ring";
import {
  formatInr,
  loadMyReferralDashboard,
  type MyReferralDashboard,
  type ReferralEarning,
  type ReferralInvite,
  type ReferralLeaderRow,
} from "@/lib/referrals";
import { toast, useStore } from "@/lib/store";
import { cn } from "@/lib/utils";

const STATUS_STYLE: Record<
  ReferralInvite["status"],
  { label: string; cls: string }
> = {
  pending: { label: "Pending", cls: "bg-warning/10 text-warning" },
  signed_up: { label: "Signed up", cls: "bg-info/10 text-info" },
  activated: { label: "Activated", cls: "bg-success/10 text-success" },
  rewarded: { label: "Rewarded", cls: "bg-brand/10 text-brand" },
  rejected: { label: "Rejected", cls: "bg-danger/10 text-danger" },
};

export function GrowthScreen() {
  const authUser = useStore((s) => s.authUser);
  const profile = useStore((s) => s.userProfile);
  const [data, setData] = useState<MyReferralDashboard | null>(null);
  const [loading, setLoading] = useState(true);
  const [copied, setCopied] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    const dash = await loadMyReferralDashboard(
      authUser?.id,
      profile.name || authUser?.name,
    );
    setData(dash);
    setLoading(false);
  }, [authUser?.id, authUser?.name, profile.name]);

  useEffect(() => {
    void load();
  }, [load]);

  const settings = data?.settings;
  const stats = data?.stats;

  async function copyLink() {
    if (!data?.shareUrl) return;
    try {
      await navigator.clipboard.writeText(data.shareUrl);
      setCopied(true);
      toast("Invite link copied", "success");
      window.setTimeout(() => setCopied(false), 1600);
    } catch {
      toast("Could not copy — select the link manually", "danger");
    }
  }

  function shareChannel(channel: "whatsapp" | "email" | "linkedin" | "native") {
    if (!data) return;
    const text = `${settings?.heroTitle || "Join me on Unikbiz"}\n${data.shareUrl}`;
    if (channel === "whatsapp") {
      window.open(`https://wa.me/?text=${encodeURIComponent(text)}`, "_blank", "noopener,noreferrer");
      return;
    }
    if (channel === "email") {
      window.location.href = `mailto:?subject=${encodeURIComponent("You're invited to Unikbiz")}&body=${encodeURIComponent(text)}`;
      return;
    }
    if (channel === "linkedin") {
      window.open(
        `https://www.linkedin.com/sharing/share-offsite/?url=${encodeURIComponent(data.shareUrl)}`,
        "_blank",
        "noopener,noreferrer",
      );
      return;
    }
    if (channel === "native" && navigator.share) {
      void navigator.share({ title: "Unikbiz invite", text: settings?.heroSubtitle, url: data.shareUrl });
    } else {
      void copyLink();
    }
  }

  if (loading && !data) {
    return (
      <div className="flex min-h-[40vh] items-center justify-center gap-2 text-ink-3">
        <Loader2 className="size-5 animate-spin" /> Loading invite program…
      </div>
    );
  }

  if (!authUser) {
    return (
      <div className="card mx-auto max-w-lg space-y-3 p-6 text-center">
        <Gift className="mx-auto size-10 text-events" />
        <h1 className="text-lg font-extrabold">Invite & earn</h1>
        <p className="text-[13px] text-ink-3">
          Sign in to get your personal invite link, track referrals, and claim cash & gifts.
        </p>
        <Link href="/login?next=/refer" className={cn(btn("primary", "md"), "inline-flex")}>
          Sign in to continue
        </Link>
      </div>
    );
  }

  const d = data!;

  return (
    <div className="mx-auto max-w-5xl space-y-4 sm:space-y-5">
      <header className="space-y-1">
        <h1 className="page-title text-xl sm:text-2xl">Invite & earn</h1>
        <p className="page-sub max-w-2xl text-[12px] sm:text-[13px]">
          {settings?.heroSubtitle}
        </p>
      </header>

      {/* Hero card */}
      <section className="card overflow-hidden">
        <div className="relative bg-gradient-to-br from-events/15 via-brand/8 to-gold/10 px-4 py-5 sm:px-6 sm:py-6">
          <div className="pointer-events-none absolute -right-8 -top-8 size-40 rounded-full bg-events/10 blur-3xl" />
          <div className="relative flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
            <div className="min-w-0 flex-1 space-y-2">
              <p className="inline-flex items-center gap-1.5 rounded-full bg-card/80 px-2.5 py-1 text-[11px] font-bold text-events shadow-soft">
                <Gift className="size-3.5" /> Referral program
              </p>
              <h2 className="text-lg font-extrabold tracking-tight sm:text-xl">
                {settings?.heroTitle}
              </h2>
              <div className="flex flex-wrap gap-2 text-[12px]">
                <RewardChip
                  icon={IndianRupee}
                  label={`${formatInr(settings?.perSignupInr ?? 0)} on signup`}
                />
                <RewardChip
                  icon={Sparkles}
                  label={`${formatInr(settings?.perActivatedInr ?? 0)} on activate`}
                />
                <RewardChip icon={Crown} label={settings?.inviteeBonusLabel || "Invitee bonus"} />
              </div>
            </div>
            <div className="w-full shrink-0 space-y-2 lg:max-w-sm">
              <p className="text-[11px] font-bold tracking-wide text-ink-3 uppercase">Your invite link</p>
              <div className="flex gap-2">
                <div className="min-w-0 flex-1 rounded-xl border border-line bg-card px-3 py-2.5">
                  <p className="truncate font-mono text-[12px] font-semibold sm:text-[13px]">
                    {d.shareUrl}
                  </p>
                  <p className="mt-0.5 text-[10px] font-bold text-ink-3">
                    Code · <span className="text-brand">{d.code}</span>
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => void copyLink()}
                  className={cn(btn("primary", "md"), "shrink-0 self-stretch px-3")}
                >
                  {copied ? <Check className="size-4" /> : <Copy className="size-4" />}
                </button>
              </div>
              <div className="flex flex-wrap gap-1.5">
                {(
                  [
                    { id: "whatsapp" as const, icon: MessageCircle, label: "WhatsApp" },
                    { id: "email" as const, icon: Mail, label: "Email" },
                    { id: "linkedin" as const, icon: Users, label: "LinkedIn" },
                    { id: "native" as const, icon: Share2, label: "More" },
                  ] as const
                ).map((c) => {
                  const Icon = c.icon;
                  return (
                    <button
                      key={c.id}
                      type="button"
                      onClick={() => shareChannel(c.id)}
                      className={cn(btn("soft", "sm"), "min-h-9")}
                    >
                      <Icon className="size-3.5" /> {c.label}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        </div>

        {/* Offer strip */}
        <div className="grid gap-px border-t border-line bg-line sm:grid-cols-3">
          <OfferCell
            title="They get"
            value={settings?.inviteeBonusLabel || "Welcome bonus"}
            hint="When they join with your link"
          />
          <OfferCell
            title="You earn on signup"
            value={formatInr(settings?.perSignupInr ?? 0)}
            hint="Pending until verified"
          />
          <OfferCell
            title="You earn on activation"
            value={formatInr(settings?.perActivatedInr ?? 0)}
            hint={settings?.defaultGiftLabel || "Plus gifts"}
          />
        </div>
      </section>

      {/* KPIs */}
      <div className="grid grid-cols-2 gap-2 sm:gap-3 lg:grid-cols-4">
        <KpiCard label="Invited" value={String(stats?.invited ?? 0)} icon={UserPlus} tone="text-brand" />
        <KpiCard label="Signed up" value={String(stats?.signedUp ?? 0)} icon={Users} tone="text-community" />
        <KpiCard
          label="Cash earned"
          value={formatInr(stats?.earnedInr ?? 0)}
          icon={IndianRupee}
          tone="text-gold"
        />
        <KpiCard
          label="Leaderboard"
          value={stats?.rank ? `#${stats.rank}` : "—"}
          icon={Trophy}
          tone="text-events"
        />
      </div>

      {(stats?.pendingInr ?? 0) > 0 && (
        <p className="rounded-xl border border-warning/25 bg-warning/5 px-3 py-2 text-[12px] text-warning">
          {formatInr(stats!.pendingInr)} pending approval · shows after admin verifies activations.
        </p>
      )}

      <Tabs
        items={[
          {
            id: "leaderboard",
            label: "Leaderboard",
            content: <LeaderboardTab rows={d.leaderboard} youRank={stats?.rank ?? null} />,
          },
          {
            id: "activity",
            label: "Your referrals",
            content: <ActivityTab invites={d.invites} />,
          },
          {
            id: "earnings",
            label: "Earnings",
            content: (
              <EarningsTab
                earnings={d.earnings}
                gifts={stats?.gifts ?? []}
                earnedInr={stats?.earnedInr ?? 0}
                pendingInr={stats?.pendingInr ?? 0}
              />
            ),
          },
          {
            id: "milestones",
            label: "Challenges",
            content: (
              <MilestonesTab
                milestones={d.milestones}
                activated={stats?.activated ?? 0}
              />
            ),
          },
        ]}
      />

      <footer className="flex flex-wrap items-center justify-center gap-3 pb-4 text-[11px] text-ink-3">
        <Link
          href={settings?.termsPath || "/content/legal/referral-terms"}
          className="inline-flex items-center gap-1 font-semibold hover:text-brand"
        >
          <Scale className="size-3" /> Terms & conditions
        </Link>
        <span aria-hidden>·</span>
        <Link
          href={settings?.privacyPath || "/content/legal/privacy"}
          className="font-semibold hover:text-brand"
        >
          Privacy
        </Link>
        <span aria-hidden>·</span>
        <span>Rewards subject to program rules</span>
      </footer>
    </div>
  );
}

function RewardChip({
  icon: Icon,
  label,
}: {
  icon: LucideIcon;
  label: string;
}) {
  return (
    <span className="inline-flex items-center gap-1 rounded-full border border-line/80 bg-card/90 px-2.5 py-1 font-semibold text-ink-2 shadow-soft">
      <Icon className="size-3 text-events" />
      {label}
    </span>
  );
}

function OfferCell({
  title,
  value,
  hint,
}: {
  title: string;
  value: string;
  hint: string;
}) {
  return (
    <div className="bg-card px-4 py-3.5">
      <p className="text-[10px] font-bold tracking-wide text-ink-3 uppercase">{title}</p>
      <p className="mt-1 text-[15px] font-extrabold tracking-tight">{value}</p>
      <p className="mt-0.5 text-[11px] text-ink-3">{hint}</p>
    </div>
  );
}

function KpiCard({
  label,
  value,
  icon: Icon,
  tone,
}: {
  label: string;
  value: string;
  icon: LucideIcon;
  tone: string;
}) {
  return (
    <div className="card flex items-center gap-3 p-3 sm:p-3.5">
      <span className={cn("flex size-9 shrink-0 items-center justify-center rounded-xl bg-card-2", tone)}>
        <Icon className="size-4" />
      </span>
      <div className="min-w-0">
        <p className="truncate text-[15px] font-extrabold leading-none tabular-nums sm:text-base">
          {value}
        </p>
        <p className="mt-1 text-[11px] text-ink-3">{label}</p>
      </div>
    </div>
  );
}

function LeaderboardTab({
  rows,
  youRank,
}: {
  rows: ReferralLeaderRow[];
  youRank: number | null;
}) {
  if (!rows.length) {
    return (
      <EmptyBox
        title="Leaderboard is warming up"
        body="Be the first to invite activated businesses — your name will rise here."
      />
    );
  }
  const podium = rows.slice(0, 3);
  const rest = rows.slice(3);

  return (
    <div className="space-y-4">
      {youRank && (
        <p className="text-[12px] text-ink-3">
          You are currently <strong className="text-ink">#{youRank}</strong> on the invite leaderboard.
        </p>
      )}

      {/* Artistic podium */}
      <div className="grid grid-cols-3 items-end gap-2 sm:gap-3">
        {[podium[1], podium[0], podium[2]].map((r, visualIdx) => {
          if (!r) return <div key={visualIdx} />;
          const place = r.rank;
          const tall = place === 1 ? "min-h-[9.5rem] sm:min-h-[11rem]" : place === 2 ? "min-h-[8rem] sm:min-h-[9.5rem]" : "min-h-[7rem] sm:min-h-[8.5rem]";
          const ring =
            place === 1
              ? "ring-2 ring-gold/50"
              : place === 2
                ? "ring-2 ring-ink-3/25"
                : "ring-2 ring-market/30";
          return (
            <div
              key={r.userId}
              className={cn(
                "card flex flex-col items-center justify-end gap-2 p-3 text-center",
                tall,
                ring,
                r.isYou && "bg-brand/5",
              )}
            >
              <span
                className={cn(
                  "flex size-7 items-center justify-center rounded-full text-[11px] font-black",
                  place === 1 && "bg-gold text-white",
                  place === 2 && "bg-ink-2 text-white",
                  place === 3 && "bg-market text-white",
                )}
              >
                {place}
              </span>
              <Avatar name={r.name} size={place === 1 ? 52 : 40} />
              <div className="min-w-0 w-full">
                <p className="truncate text-[12px] font-bold sm:text-[13px]">
                  {r.isYou ? "You" : r.name}
                </p>
                <p className="text-[10px] text-ink-3 sm:text-[11px]">
                  {r.activated} activated · {formatInr(r.earnedInr)}
                </p>
              </div>
            </div>
          );
        })}
      </div>

      <div className="card divide-y divide-line overflow-hidden">
        {(rest.length ? rest : rows).map((r) => (
          <div
            key={r.userId}
            className={cn(
              "flex items-center gap-3 px-3 py-2.5 sm:px-4",
              r.isYou && "bg-brand/5",
            )}
          >
            <span className="w-6 text-center text-[12px] font-black tabular-nums text-ink-3">
              {r.rank}
            </span>
            <Avatar name={r.name} size={34} />
            <div className="min-w-0 flex-1">
              <p className="truncate text-[13px] font-bold">
                {r.isYou ? "You" : r.name}
              </p>
              <p className="text-[11px] text-ink-3">
                {r.signedUp} signed · {r.activated} activated
              </p>
            </div>
            <div className="text-right">
              <p className="text-[13px] font-extrabold tabular-nums">{formatInr(r.earnedInr)}</p>
              <p className="text-[10px] text-ink-3">earned</p>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

function ActivityTab({ invites }: { invites: ReferralInvite[] }) {
  if (!invites.length) {
    return (
      <EmptyBox
        title="No referrals yet"
        body="Copy your invite link and share it. Signed-up members will appear here with status."
      />
    );
  }
  return (
    <div className="card divide-y divide-line overflow-hidden">
      {invites.map((i) => {
        const st = STATUS_STYLE[i.status] || STATUS_STYLE.pending;
        const name = i.inviteeName || i.inviteeEmail || "Invitee";
        return (
          <div key={i.id} className="flex items-center gap-3 px-3 py-3 sm:px-4">
            <Avatar name={name} size={36} />
            <div className="min-w-0 flex-1">
              <p className="truncate text-[13px] font-bold">{name}</p>
              <p className="text-[11px] text-ink-3">
                {i.signedUpAt
                  ? `Joined ${relTime(i.signedUpAt)}`
                  : `Invited ${relTime(i.createdAt)}`}
                {i.activatedAt ? ` · Activated ${relTime(i.activatedAt)}` : ""}
              </p>
            </div>
            <div className="text-right">
              <span className={cn("inline-flex rounded-full px-2 py-0.5 text-[10px] font-bold", st.cls)}>
                {st.label}
              </span>
              <p className="mt-1 text-[11px] font-semibold tabular-nums text-ink-2">
                {formatInr(i.rewardInr)}
                {i.giftLabel ? ` · ${i.giftLabel}` : ""}
              </p>
            </div>
          </div>
        );
      })}
    </div>
  );
}

function EarningsTab({
  earnings,
  gifts,
  earnedInr,
  pendingInr,
}: {
  earnings: ReferralEarning[];
  gifts: string[];
  earnedInr: number;
  pendingInr: number;
}) {
  return (
    <div className="space-y-4">
      <div className="grid gap-2 sm:grid-cols-3">
        <div className="card p-4">
          <p className="text-[11px] font-bold text-ink-3 uppercase">Total earned</p>
          <p className="mt-1 text-xl font-extrabold tabular-nums text-gold">{formatInr(earnedInr)}</p>
        </div>
        <div className="card p-4">
          <p className="text-[11px] font-bold text-ink-3 uppercase">Pending</p>
          <p className="mt-1 text-xl font-extrabold tabular-nums">{formatInr(pendingInr)}</p>
        </div>
        <div className="card p-4">
          <p className="text-[11px] font-bold text-ink-3 uppercase">Gifts unlocked</p>
          <p className="mt-1 text-xl font-extrabold tabular-nums">{gifts.length}</p>
        </div>
      </div>

      {gifts.length > 0 && (
        <div>
          <h3 className="mb-2 text-[13px] font-bold">Gifts you earned</h3>
          <div className="flex flex-wrap gap-2">
            {gifts.map((g) => (
              <span
                key={g}
                className="inline-flex items-center gap-1.5 rounded-full bg-events/10 px-3 py-1.5 text-[12px] font-semibold text-events"
              >
                <Gift className="size-3.5" /> {g}
              </span>
            ))}
          </div>
        </div>
      )}

      {!earnings.length ? (
        <EmptyBox
          title="No earnings ledger yet"
          body="When your invites sign up and activate, cash and gift line items appear here."
        />
      ) : (
        <div className="card divide-y divide-line overflow-hidden">
          {earnings.map((e) => (
            <div key={e.id} className="flex items-start gap-3 px-3 py-3 sm:px-4">
              <span className="mt-0.5 flex size-9 shrink-0 items-center justify-center rounded-xl bg-card-2 text-gold">
                {e.amountInr > 0 ? <IndianRupee className="size-4" /> : <Gift className="size-4 text-events" />}
              </span>
              <div className="min-w-0 flex-1">
                <p className="text-[13px] font-bold">{e.description || e.kind}</p>
                <p className="text-[11px] text-ink-3">
                  {e.kind} · {relTime(e.createdAt)} · {e.status}
                </p>
                {e.giftLabel && (
                  <p className="mt-0.5 text-[11px] font-semibold text-events">{e.giftLabel}</p>
                )}
              </div>
              <p className="text-[13px] font-extrabold tabular-nums">
                {e.amountInr > 0 ? formatInr(e.amountInr) : "—"}
              </p>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

function MilestonesTab({
  milestones,
  activated,
}: {
  milestones: MyReferralDashboard["milestones"];
  activated: number;
}) {
  if (!milestones.length) {
    return <EmptyBox title="No challenges configured" body="Admins can add milestones in Invite & Earn settings." />;
  }
  return (
    <div className="grid gap-3 sm:grid-cols-3">
      {milestones.map((m) => {
        const pct = Math.min(100, Math.round((activated / m.requiredActivated) * 100));
        const done = activated >= m.requiredActivated;
        return (
          <div key={m.id} className={cn("card p-4", done && "ring-2 ring-success/30")}>
            <div className="flex items-center justify-between gap-2">
              <ProgressRing value={pct} size={52} stroke={5}>
                <Trophy className={cn("size-4", done ? "text-success" : "text-gold")} />
              </ProgressRing>
              <span className="text-[11px] font-bold tabular-nums text-ink-3">
                {Math.min(activated, m.requiredActivated)}/{m.requiredActivated}
              </span>
            </div>
            <p className="mt-3 text-[13px] font-bold">{m.title}</p>
            <p className="mt-0.5 text-[12px] text-ink-2">{m.rewardLabel}</p>
            {(m.giftLabel || m.rewardInr > 0) && (
              <p className="mt-2 text-[11px] font-semibold text-events">
                {m.rewardInr > 0 ? formatInr(m.rewardInr) : ""}
                {m.rewardInr > 0 && m.giftLabel ? " · " : ""}
                {m.giftLabel || ""}
              </p>
            )}
            <div className="mt-3 h-1.5 overflow-hidden rounded-full bg-card-2">
              <div
                className={cn("h-full rounded-full transition-all", done ? "bg-success" : "bg-gold")}
                style={{ width: `${pct}%` }}
              />
            </div>
            <p className="mt-2 text-[11px] font-semibold text-ink-3">
              {done ? "Unlocked" : "Keep inviting activated businesses"}
            </p>
          </div>
        );
      })}
    </div>
  );
}

function EmptyBox({ title, body }: { title: string; body: string }) {
  return (
    <div className="card px-4 py-10 text-center">
      <QrCode className="mx-auto size-8 text-ink-3" />
      <p className="mt-3 text-[14px] font-bold">{title}</p>
      <p className="mx-auto mt-1 max-w-sm text-[12px] text-ink-3">{body}</p>
    </div>
  );
}

function relTime(iso: string): string {
  const t = new Date(iso).getTime();
  if (Number.isNaN(t)) return "recently";
  const mins = Math.max(0, Math.floor((Date.now() - t) / 60000));
  if (mins < 1) return "just now";
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs}h ago`;
  const d = Math.floor(hrs / 24);
  if (d < 14) return `${d}d ago`;
  return new Date(iso).toLocaleDateString("en-IN", { day: "numeric", month: "short" });
}

