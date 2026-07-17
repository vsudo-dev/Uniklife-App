"use client";

import Link from "next/link";
import {
  BookOpen,
  Building2,
  CalendarDays,
  ExternalLink,
  Flame,
  MessageSquare,
  Package,
  Sparkles,
  Star,
  Target,
  TrendingUp,
  Users,
} from "lucide-react";
import { Avatar } from "@/components/ui/avatar";
import { Verified, TrustScore } from "@/components/ui/badge";
import { CountUp } from "@/components/ui/count-up";
import { cn } from "@/lib/utils";
import { slugify } from "@/lib/entities";
import {
  ACHIEVEMENTS,
  fanLevel,
  nextMilestone,
  REP_WEIGHTS,
  reputationOf,
  SCOPE_LABELS,
  type Leader,
  type Scope,
} from "@/lib/leaderboard";

/**
 * Person detail drawer — stacked sections, icon-led tiles, progress craft.
 */
export function ReputationDetail({
  leader,
  rank,
  cityRank,
  industryRank,
}: {
  leader: Leader;
  rank: number;
  cityRank?: number;
  industryRank?: number;
}) {
  const reputation = reputationOf(leader.breakdown);
  const level = fanLevel(leader.fans);
  const ms = nextMilestone(leader.fans);
  const sections = leader.scopes.filter((s) => s !== "global") as Scope[];

  return (
    <div className="space-y-5">
      {/* Identity */}
      <section className="relative flex items-start gap-3.5 overflow-hidden rounded-[18px] border border-line bg-gradient-to-br from-card via-card to-brand/[0.04] p-3.5">
        <div className={cn("shrink-0 rounded-[26%] bg-gradient-to-br p-[2.5px]", level.ring)}>
          <Avatar
            name={leader.name}
            src={leader.avatarUrl}
            size={56}
            shape="squircle"
            className="ring-2 ring-card"
          />
        </div>
        <div className="min-w-0 flex-1 overflow-hidden">
          <div className="flex min-w-0 items-center gap-1.5">
            <h3 className="truncate text-[16px] font-bold tracking-tight">{leader.name}</h3>
            {leader.verified && <Verified className="shrink-0" />}
          </div>
          <p className="mt-0.5 truncate text-[13px] text-ink-2">
            {leader.role} · {leader.company}
          </p>
          <p className="truncate text-[12px] text-ink-3">
            {leader.city}
            {leader.state ? `, ${leader.state}` : ""} · {leader.industry}
          </p>
          <div className="mt-2 flex flex-wrap items-center gap-1.5">
            <span className={cn("inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-semibold", level.cls)}>
              <Flame className="size-2.5" />
              {level.name}
            </span>
            <span className="inline-flex items-center gap-1 rounded-full bg-analytics/10 px-2 py-0.5 text-[10px] font-semibold text-analytics">
              <Sparkles className="size-2.5" />
              {reputation} rep
            </span>
          </div>
          <Link
            href={`/profile/${slugify(leader.name)}`}
            className="mt-2.5 inline-flex items-center gap-1 text-[12px] font-semibold text-brand hover:underline"
          >
            View full profile <ExternalLink className="size-3 shrink-0" />
          </Link>
        </div>
      </section>

      {sections.length > 0 && (
        <Section title="Sections">
          <div className="flex flex-wrap gap-1.5">
            {sections.map((key) => {
              const s = SCOPE_LABELS[key];
              if (!s) return null;
              const Icon = s.icon;
              return (
                <span key={key} className={cn("inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[11px] font-semibold", s.cls)}>
                  <Icon className="size-3.5 shrink-0" strokeWidth={2} />
                  {s.label}
                </span>
              );
            })}
          </div>
        </Section>
      )}

      <Section title="Ranking">
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
          <RankTile label="Global" value={`#${rank}`} accent="text-brand" tint="bg-brand/10" />
          <RankTile
            label="Industry"
            value={industryRank ? `#${industryRank}` : "—"}
            accent="text-market"
            tint="bg-market/10"
          />
          <RankTile
            label="City"
            value={cityRank ? `#${cityRank}` : "—"}
            accent="text-community"
            tint="bg-community/10"
          />
          <RankTile
            label="Reputation"
            value={<CountUp value={String(reputation)} />}
            suffix="/1000"
            accent="text-analytics"
            tint="bg-analytics/10"
          />
        </div>
      </Section>

      <Section title="Activity">
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
          <Stat icon={MessageSquare} label="Posts" value={leader.posts} cls="text-brand" tint="bg-brand/10" />
          <Stat icon={Package} label="Products" value={leader.products} cls="text-market" tint="bg-market/10" />
          <Stat icon={Star} label="Reviews" value={leader.reviews} cls="text-events" tint="bg-events/10" />
          <Stat icon={Users} label="Fans" value={leader.fans} cls="text-community" tint="bg-community/10" />
        </div>
      </Section>

      <section className="overflow-hidden rounded-[18px] border border-line bg-card-2/40 p-3.5">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <p className="text-[11px] font-medium text-ink-3">Fans</p>
            <p className="mt-0.5 text-2xl font-extrabold leading-none tabular-nums tracking-tight">
              <CountUp value={String(leader.fans)} />
            </p>
          </div>
          <div className="shrink-0 text-right">
            <span className={cn("inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-semibold", level.cls)}>
              <Flame className="size-3" />
              {level.name}
            </span>
            {leader.fanTrend > 0 && (
              <p className="mt-1.5 inline-flex items-center gap-1 text-[11px] font-semibold text-success">
                <TrendingUp className="size-3.5 shrink-0" />
                +{leader.fanTrend.toLocaleString("en-IN")} / 30d
              </p>
            )}
          </div>
        </div>

        {ms.next ? (
          <div className="mt-3.5">
            <div className="mb-1.5 flex items-center justify-between gap-2 text-[11px]">
              <span className="inline-flex min-w-0 items-center gap-1 truncate text-ink-2">
                <Target className="size-3.5 shrink-0 text-brand" />
                Next: {ms.next.name}
              </span>
              <span className="shrink-0 font-semibold tabular-nums text-ink-2">
                {ms.remaining.toLocaleString("en-IN")} to go
              </span>
            </div>
            <div className="h-2 overflow-hidden rounded-full bg-card">
              <div
                className="ub-lb-progress h-full rounded-full bg-gradient-to-r from-brand to-ai"
                style={{ width: `${ms.progress}%` }}
              />
            </div>
          </div>
        ) : (
          <p className="mt-3 inline-flex items-center gap-1 text-[12px] font-semibold text-gold">
            <Sparkles className="size-3.5 shrink-0" /> Legend status
          </p>
        )}
      </section>

      <Section title="Score by area" action={<TrustScore score={leader.trust} />}>
        <div className="space-y-2.5">
          {REP_WEIGHTS.map((w, i) => {
            const value = leader.breakdown[w.key];
            return (
              <div key={w.key} className="min-w-0">
                <div className="mb-1 flex items-center justify-between gap-2 text-[12px]">
                  <span className="min-w-0 truncate text-ink-2">{w.label}</span>
                  <span className="shrink-0 font-semibold tabular-nums text-ink">{value}</span>
                </div>
                <div className="h-1.5 overflow-hidden rounded-full bg-card-2">
                  <div
                    className={cn("h-full rounded-full", w.accent)}
                    style={{
                      width: `${Math.min(100, value)}%`,
                      animationDelay: `${i * 0.04}s`,
                    }}
                  />
                </div>
              </div>
            );
          })}
        </div>
      </Section>

      <Section title="Across Unikbiz">
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
          <SurfaceCard icon={MessageSquare} title="Feed & posts" value={`${leader.posts} posts`} score={leader.breakdown.followers} href="/home" cls="text-brand" tint="bg-brand/10" />
          <SurfaceCard icon={Users} title="Community" value={`Score ${leader.breakdown.community}`} score={leader.breakdown.community} href="/communities" cls="text-community" tint="bg-community/10" />
          <SurfaceCard icon={Package} title="Marketplace" value={`${leader.products} listings`} score={leader.breakdown.marketplace} href="/marketplace" cls="text-market" tint="bg-market/10" />
          <SurfaceCard icon={Building2} title="Directory" value={leader.verified ? "Verified business" : "Listed"} score={leader.breakdown.business} href="/directory" cls="text-analytics" tint="bg-analytics/10" />
          <SurfaceCard icon={BookOpen} title="Learning" value={`Score ${leader.breakdown.learning}`} score={leader.breakdown.learning} href="/learning" cls="text-learn" tint="bg-learn/10" />
          <SurfaceCard icon={CalendarDays} title="Events" value={`Score ${leader.breakdown.events}`} score={leader.breakdown.events} href="/events" cls="text-events" tint="bg-events/10" />
        </div>
      </Section>

      {leader.achievements.length > 0 && (
        <Section title="Achievements">
          <div className="flex flex-wrap gap-1.5">
            {leader.achievements.map((key) => {
              const a = ACHIEVEMENTS[key];
              const Icon = a.icon;
              return (
                <span key={key} className={cn("inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[11px] font-semibold", a.cls)}>
                  <Icon className="size-3.5 shrink-0" strokeWidth={2} />
                  {a.label}
                </span>
              );
            })}
          </div>
        </Section>
      )}
    </div>
  );
}

function Section({
  title,
  action,
  children,
}: {
  title: string;
  action?: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <section className="min-w-0">
      <div className="mb-2 flex items-center justify-between gap-2">
        <h4 className="text-[11px] font-bold tracking-[0.08em] text-ink-3 uppercase">{title}</h4>
        {action ? <div className="shrink-0">{action}</div> : null}
      </div>
      {children}
    </section>
  );
}

function RankTile({
  label,
  value,
  suffix,
  accent,
  tint,
}: {
  label: string;
  value: React.ReactNode;
  suffix?: string;
  accent: string;
  tint: string;
}) {
  return (
    <div className={cn("min-w-0 overflow-hidden rounded-[14px] border border-line/70 px-2 py-2.5 text-center", tint)}>
      <p className={cn("truncate text-[15px] font-extrabold leading-none tabular-nums", accent)}>
        {value}
        {suffix ? <span className="text-[10px] font-semibold text-ink-3">{suffix}</span> : null}
      </p>
      <p className="mt-1 truncate text-[10px] font-medium text-ink-3">{label}</p>
    </div>
  );
}

function Stat({
  icon: Icon,
  label,
  value,
  cls,
  tint,
}: {
  icon: typeof Users;
  label: string;
  value: number;
  cls: string;
  tint: string;
}) {
  return (
    <div className="flex min-w-0 items-center gap-2 overflow-hidden rounded-[14px] border border-line/70 bg-card px-2.5 py-2">
      <span className={cn("flex size-8 shrink-0 items-center justify-center rounded-[10px]", tint, cls)}>
        <Icon className="size-3.5" strokeWidth={2} />
      </span>
      <div className="min-w-0">
        <p className="truncate text-[10px] text-ink-3">{label}</p>
        <p className="truncate text-[13px] font-bold tabular-nums">{value.toLocaleString("en-IN")}</p>
      </div>
    </div>
  );
}

function SurfaceCard({
  icon: Icon,
  title,
  value,
  score,
  href,
  cls,
  tint,
}: {
  icon: typeof Users;
  title: string;
  value: string;
  score: number;
  href: string;
  cls: string;
  tint: string;
}) {
  return (
    <Link
      href={href}
      className="grid min-w-0 grid-cols-[2.5rem_minmax(0,1fr)_auto] items-center gap-2.5 rounded-[14px] border border-line bg-card px-2.5 py-2.5 transition hover:border-brand/25 hover:bg-card-2"
    >
      <span className={cn("flex size-9 items-center justify-center rounded-[10px]", tint, cls)}>
        <Icon className="size-3.5" strokeWidth={2} />
      </span>
      <span className="min-w-0 overflow-hidden">
        <span className="block truncate text-[12px] font-bold tracking-tight">{title}</span>
        <span className="block truncate text-[11px] text-ink-3">{value}</span>
      </span>
      <span className="shrink-0 text-[11px] font-bold tabular-nums text-ink-2">{score}</span>
    </Link>
  );
}
