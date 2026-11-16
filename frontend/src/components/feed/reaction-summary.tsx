"use client";

import { useEffect, useMemo, useState } from "react";
import {
  Heart,
  HeartFilled,
  Lightbulb,
  PartyPopper,
  Sparkles,
  ThumbsUp,
  ThumbsUpFilled,
  type LucideIcon,
} from "@/components/ui/icons";
import { Avatar } from "@/components/ui/avatar";
import { Modal } from "@/components/ui/modal";
import {
  loadReactionsForPost,
  REACTION_LABELS,
  REACTION_ORDER,
  topReactions,
  totalFromCounts,
  type Reactor,
} from "@/lib/reactions";
import type { FeedPost, Reaction } from "@/lib/store";
import { useStore } from "@/lib/store";
import { cn } from "@/lib/utils";

/** Shared by reaction picker + summary — keep shapes stable. */
export const REACTION_UI: {
  id: Reaction;
  label: string;
  icon: LucideIcon;
  cls: string;
  /** Solid variant shown when this reaction is active (fill-* classes do nothing on these svgs). */
  activeIcon?: LucideIcon;
  chip: string;
  soft: string;
}[] = [
  {
    id: "like",
    label: "Like",
    icon: ThumbsUp,
    cls: "text-brand",
    activeIcon: ThumbsUpFilled,
    chip: "bg-brand text-white",
    soft: "bg-brand/12 text-brand",
  },
  {
    id: "celebrate",
    label: "Celebrate",
    icon: PartyPopper,
    cls: "text-gold",
    chip: "bg-gold text-white",
    soft: "bg-gold/14 text-gold",
  },
  {
    id: "support",
    label: "Support",
    icon: Heart,
    cls: "text-events",
    activeIcon: HeartFilled,
    chip: "bg-events text-white",
    soft: "bg-events/12 text-events",
  },
  {
    id: "insightful",
    label: "Insightful",
    icon: Lightbulb,
    cls: "text-analytics",
    chip: "bg-analytics text-white",
    soft: "bg-analytics/12 text-analytics",
  },
  {
    id: "interested",
    label: "Interested",
    icon: Sparkles,
    cls: "text-learn",
    chip: "bg-learn text-white",
    soft: "bg-learn/12 text-learn",
  },
];

function meta(id: Reaction) {
  return REACTION_UI.find((r) => r.id === id) ?? REACTION_UI[0];
}

function formatCount(n: number): string {
  if (!Number.isFinite(n) || n < 0) return "0";
  if (n < 1000) return String(n);
  if (n < 10_000) return `${(n / 1000).toFixed(1).replace(/\.0$/, "")}K`;
  if (n < 1_000_000) return `${Math.round(n / 1000)}K`;
  return `${(n / 1_000_000).toFixed(1).replace(/\.0$/, "")}M`;
}

/**
 * Compact reaction summary on a post (stacked icons + count).
 * Opens the who-reacted sheet.
 */
export function ReactionSummary({
  post,
  className,
}: {
  post: FeedPost;
  className?: string;
}) {
  const [open, setOpen] = useState(false);
  const total = Math.max(post.likes || 0, totalFromCounts(post.reactionCounts));
  const tops = topReactions(post.reactionCounts, 3);
  const icons = tops.length ? tops : total > 0 ? (["like"] as Reaction[]) : [];

  if (total <= 0) return null;

  return (
    <>
      <button
        type="button"
        onClick={(e) => {
          e.preventDefault();
          e.stopPropagation();
          setOpen(true);
        }}
        className={cn(
          "inline-flex items-center gap-1.5 rounded-full py-0.5 pr-1 pl-0.5",
          "text-[12px] leading-none tabular-nums text-ink-3",
          "transition-colors hover:text-ink active:opacity-80",
          className,
        )}
        aria-label={`${total} reactions. See who reacted.`}
      >
        <span className="flex items-center" aria-hidden>
          {icons.map((id, i) => {
            const m = meta(id);
            const Icon = m.icon;
            return (
              <span
                key={id}
                className={cn(
                  "relative flex size-[15px] items-center justify-center rounded-full",
                  "ring-[1.5px] ring-card",
                  m.chip,
                  i > 0 && "-ml-1",
                )}
                style={{ zIndex: icons.length - i }}
              >
                <Icon className="size-[8px]" strokeWidth={2.75} />
              </span>
            );
          })}
        </span>
        <span className="font-semibold tracking-tight">{formatCount(total)}</span>
      </button>

      <ReactionDetailsModal open={open} onClose={() => setOpen(false)} post={post} />
    </>
  );
}

/**
 * Who reacted — mobile-first bottom sheet.
 * Modern social pattern: hero icons, filter chips, clean people list.
 * Reloads people from Supabase when the list is empty but counts exist.
 */
export function ReactionDetailsModal({
  open,
  onClose,
  post,
}: {
  open: boolean;
  onClose: () => void;
  post: FeedPost;
}) {
  const authId = useStore((s) => s.authUser?.id ?? null);
  const [tab, setTab] = useState<"all" | Reaction>("all");
  const [people, setPeople] = useState<Reactor[]>([]);
  const [counts, setCounts] = useState(post.reactionCounts);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const total = Math.max(post.likes || 0, totalFromCounts(counts));

  /* Open: seed from post, then refresh from cloud for accurate names */
  useEffect(() => {
    if (!open) return;

    setTab("all");
    setError(null);
    setPeople(post.reactors ?? []);
    setCounts(post.reactionCounts);

    const postId = post.id;
    const isUuid = /^[0-9a-f-]{36}$/i.test(postId);
    if (!isUuid) return;

    let cancelled = false;
    setLoading(true);
    void loadReactionsForPost(postId, authId)
      .then((r) => {
        if (cancelled) return;
        setPeople(r.reactors);
        setCounts(r.counts);
        setLoading(false);
      })
      .catch(() => {
        if (cancelled) return;
        setError("Couldn’t load reactions");
        setLoading(false);
      });

    return () => {
      cancelled = true;
    };
    // Only re-run when sheet opens or post identity / session changes
    // eslint-disable-next-line react-hooks/exhaustive-deps -- intentional open snapshot
  }, [open, post.id, authId]);

  const tabs = useMemo(() => {
    const list: { id: "all" | Reaction; label: string; count: number; icon?: LucideIcon }[] = [
      { id: "all", label: "All", count: total },
    ];
    for (const id of REACTION_ORDER) {
      const n = counts?.[id] || 0;
      if (n > 0) {
        const m = meta(id);
        list.push({ id, label: REACTION_LABELS[id], count: n, icon: m.icon });
      }
    }
    return list;
  }, [counts, total]);

  const filtered =
    tab === "all" ? people : people.filter((r) => r.reaction === tab);

  const topIcons = topReactions(counts, 3);

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Reactions"
      sub={
        total === 0
          ? "No one has reacted yet"
          : total === 1
            ? "1 person reacted"
            : `${formatCount(total)} people reacted`
      }
      size="sm"
      className="sm:max-w-[22rem]"
    >
      {/* Hero strip — stacked reaction types */}
      {total > 0 && (
        <div className="mb-4 flex items-center gap-3 rounded-2xl bg-gradient-to-br from-brand/[0.07] via-card-2/60 to-ai/[0.06] px-3.5 py-3">
          <div className="flex items-center">
            {(topIcons.length ? topIcons : (["like"] as Reaction[])).map((id, i) => {
              const m = meta(id);
              const Icon = m.icon;
              return (
                <span
                  key={id}
                  className={cn(
                    "flex size-9 items-center justify-center rounded-full shadow-soft ring-2 ring-card",
                    m.chip,
                    i > 0 && "-ml-2",
                  )}
                  style={{ zIndex: 5 - i }}
                >
                  <Icon className="size-4" strokeWidth={2.4} />
                </span>
              );
            })}
          </div>
          <div className="min-w-0 flex-1">
            <p className="text-[15px] font-extrabold tracking-tight tabular-nums text-ink">
              {formatCount(total)}
            </p>
            <p className="text-[11px] font-medium text-ink-3">
              {topIcons.length > 1
                ? topIcons.map((id) => REACTION_LABELS[id]).join(" · ")
                : "Across this post"}
            </p>
          </div>
        </div>
      )}

      {/* Filter chips */}
      {tabs.length > 1 && (
        <div className="-mx-1 mb-3 flex gap-1.5 overflow-x-auto px-1 pb-0.5 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
          {tabs.map((t) => {
            const active = tab === t.id;
            const m = t.id !== "all" ? meta(t.id) : null;
            const Icon = t.icon;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => setTab(t.id)}
                className={cn(
                  "inline-flex h-8 shrink-0 items-center gap-1.5 rounded-full px-3",
                  "text-[12px] font-semibold transition-colors",
                  active
                    ? m
                      ? cn(m.soft, "ring-1 ring-current/15")
                      : "bg-ink text-card"
                    : "bg-card-2 text-ink-2 hover:text-ink",
                )}
              >
                {Icon && (
                  <Icon
                    className={cn("size-3.5", active && m ? m.cls : undefined)}
                    strokeWidth={2.4}
                  />
                )}
                <span>{t.label}</span>
                <span className="tabular-nums opacity-80">{formatCount(t.count)}</span>
              </button>
            );
          })}
        </div>
      )}

      {/* People list */}
      <div className="max-h-[min(52dvh,22rem)] overflow-y-auto overscroll-contain -mx-1 px-1">
        {loading && people.length === 0 ? (
          <div className="space-y-2 py-2">
            {Array.from({ length: 4 }).map((_, i) => (
              <div key={i} className="flex items-center gap-3 px-1 py-2">
                <span className="size-11 animate-pulse rounded-full bg-card-2" />
                <div className="min-w-0 flex-1 space-y-1.5">
                  <span className="block h-3 w-28 animate-pulse rounded bg-card-2" />
                  <span className="block h-2.5 w-20 animate-pulse rounded bg-card-2" />
                </div>
              </div>
            ))}
          </div>
        ) : error && people.length === 0 ? (
          <p className="py-10 text-center text-[13px] text-danger">{error}</p>
        ) : filtered.length === 0 ? (
          <div className="flex flex-col items-center py-10 text-center">
            <span className="flex size-12 items-center justify-center rounded-2xl bg-card-2 text-ink-3">
              <ThumbsUp className="size-5 opacity-60" />
            </span>
            <p className="mt-3 text-[13px] font-semibold text-ink">
              {total > 0 ? "Names will appear shortly" : "No reactions yet"}
            </p>
            <p className="mt-1 max-w-[14rem] text-[11px] leading-relaxed text-ink-3">
              {total > 0
                ? "Counts are live — people list is refreshing."
                : "React on this post and you’ll show up here."}
            </p>
          </div>
        ) : (
          <ul className="divide-y divide-line/70">
            {filtered.map((r) => {
              const m = meta(r.reaction);
              const Icon = m.icon;
              const sub = [r.role, r.company].filter(Boolean).join(" · ");
              return (
                <li key={`${r.userId}-${r.reaction}`}>
                  <div className="flex items-center gap-3 px-1 py-2.5">
                    <div className="relative shrink-0">
                      <Avatar name={r.name || "Member"} src={r.avatarUrl} size={44} />
                      <span
                        className={cn(
                          "absolute -right-0.5 -bottom-0.5 flex size-4 items-center justify-center",
                          "rounded-full ring-2 ring-card",
                          m.chip,
                        )}
                        aria-hidden
                      >
                        <Icon className="size-[9px]" strokeWidth={2.75} />
                      </span>
                    </div>

                    <div className="min-w-0 flex-1">
                      <p className="truncate text-[13.5px] font-semibold tracking-tight text-ink">
                        {r.name || "Member"}
                      </p>
                      <p className="mt-0.5 truncate text-[11px] text-ink-3">
                        {sub || m.label}
                      </p>
                    </div>

                    <span
                      className={cn(
                        "flex size-8 shrink-0 items-center justify-center rounded-full",
                        m.soft,
                      )}
                      title={m.label}
                      aria-label={m.label}
                    >
                      <Icon className={cn("size-3.5", m.cls)} strokeWidth={2.4} />
                    </span>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </Modal>
  );
}
