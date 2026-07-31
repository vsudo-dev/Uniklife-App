"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import type { LucideIcon } from "lucide-react";
import { Bookmark, Newspaper, Sparkles, Store, Users, X } from "lucide-react";
import { OnboardingSheet } from "@/components/auth/onboarding-sheet";
import { Composer } from "@/components/feed/composer";
import { FeedFlipRail } from "@/components/feed/feed-flip-rail";
import { PersonalizedRails } from "@/components/feed/personalized-rails";
import { PostCard } from "@/components/feed/post-card";
import { SiteBanner } from "@/components/cms/site-banner";
import { EmptyState } from "@/components/ui/empty-state";
import { SegmentTabs } from "@/components/ui/tabs";
import { btn } from "@/components/ui/button";
import { ProductCard } from "@/components/market/market-cards";
import { PersonCard } from "@/components/people/person-card";
import { fetchFollowedBusinessIds } from "@/lib/business-social";
import type { Product } from "@/lib/mock";
import { needsPersonalization } from "@/lib/onboarding";
import { rankForYou, rankTrending } from "@/lib/feed-rank";
import { openComposer, useStore, type FeedPost } from "@/lib/store";
import { cn } from "@/lib/utils";

const TABS = [
  { id: "foryou", label: "For You" },
  { id: "following", label: "Following" },
  { id: "trending", label: "Trending" },
  { id: "latest", label: "Latest" },
  { id: "saved", label: "Saved" },
] as const;
type TabId = (typeof TABS)[number]["id"];

export function HomeScreen() {
  const posts = useStore((s) => s.posts);
  const conn = useStore((s) => s.conn);
  const products = useStore((s) => s.products);
  const profile = useStore((s) => s.userProfile);
  const authUser = useStore((s) => s.authUser);
  const searchParams = useSearchParams();
  const justOnboarded = searchParams?.get("onboarded") === "1";
  const skipPersonalize = searchParams?.get("skip_personalize") === "1";
  const welcomePaid = searchParams?.get("welcome_paid") === "1";
  /** Explicit "open personalization" intents redirected here (old /onboarding,
      OAuth return, force links) — auto-open the sheet on arrival. */
  const openIntent =
    searchParams?.get("personalize") === "1" || searchParams?.get("force") === "1";
  const [tab, setTab] = useState<TabId>("foryou");
  const [showPersonalize, setShowPersonalize] = useState(false);
  const [sheetOpen, setSheetOpen] = useState(false);
  // Re-rolled on mount (page re-enter / reload) and on tab change so For You /
  // Trending gently re-shuffle — same formula, fresh arrangement each visit.
  const [shuffleSeed, setShuffleSeed] = useState(() => Math.floor(Math.random() * 1e9));
  useEffect(() => {
    setShuffleSeed(Math.floor(Math.random() * 1e9));
  }, [tab]);

  useEffect(() => {
    if (!authUser?.id) {
      setShowPersonalize(false);
      return;
    }
    let active = true;
    void needsPersonalization(authUser.id).then((need) => {
      if (!active) return;
      setShowPersonalize(need || skipPersonalize || welcomePaid || openIntent);
      // Straight after checkout / an explicit intent, open the sheet — no extra tap.
      if ((welcomePaid || openIntent) && need) setSheetOpen(true);
    });
    return () => {
      active = false;
    };
  }, [authUser?.id, skipPersonalize, welcomePaid, openIntent]);

  // On close, re-check: if they finished, drop the prompt card too.
  function handleSheetClose() {
    setSheetOpen(false);
    if (authUser?.id) {
      void needsPersonalization(authUser.id).then((need) => setShowPersonalize(need));
    }
  }

  /**
   * Businesses I follow — the other half of the Following feed.
   *
   * Loaded once here rather than per post card: it is a single small id list, and
   * the filter below needs it synchronously.
   */
  const [followedBusinessIds, setFollowedBusinessIds] = useState<Set<string>>(
    () => new Set(),
  );
  useEffect(() => {
    let alive = true;
    void fetchFollowedBusinessIds().then((ids) => {
      if (alive) setFollowedBusinessIds(new Set(ids));
    });
    return () => {
      alive = false;
    };
  }, []);

  const connected = useMemo(
    () =>
      new Set(
        Object.entries(conn)
          .filter(([, v]) => v === "connected")
          .map(([n]) => n),
      ),
    [conn],
  );

  /**
   * The order is pinned to WHICH posts are in the feed, not to their contents.
   *
   * Both rankings score engagement, so re-ranking on every store change meant
   * reacting to a post re-sorted the feed around it: the card you just tapped
   * scored higher, jumped position, and read as having vanished. Reactions,
   * comments and saves now leave the running order alone — it settles again
   * when posts actually arrive or leave (refresh, new post, tab switch).
   */
  const postIdKey = useMemo(() => posts.map((p) => p.id).join(","), [posts]);

  const keywords = useMemo(
    () =>
      [profile.company, profile.role, profile.city, profile.headline]
        .filter(Boolean)
        .join(" ")
        .toLowerCase()
        .split(/[^a-z0-9]+/)
        .filter((w) => w.length > 3),
    [profile.company, profile.role, profile.city, profile.headline],
  );

  const byId = useMemo(() => new Map(posts.map((p) => [p.id, p])), [posts]);

  // Ranked once per post-set. `posts` is read but deliberately not a dependency:
  // it changes on every reaction, which is exactly what must not re-order.
  const forYouOrder = useMemo(
    () =>
      rankForYou(posts, { connectedNames: connected, keywords, seed: shuffleSeed }).map(
        (p) => p.id,
      ),
    // eslint-disable-next-line react-hooks/exhaustive-deps -- keyed on post-set, not post contents
    [postIdKey, connected, keywords, shuffleSeed],
  );
  const trendingOrder = useMemo(
    () => rankTrending(posts, shuffleSeed).map((p) => p.id),
    // eslint-disable-next-line react-hooks/exhaustive-deps -- keyed on post-set, not post contents
    [postIdKey, shuffleSeed],
  );

  /** Re-hydrate a frozen order with the live post objects. */
  const inOrder = (ids: string[]) =>
    ids.map((id) => byId.get(id)).filter((p): p is FeedPost => !!p);

  const forYou = inOrder(forYouOrder);

  let shown = tab === "foryou" ? forYou : posts;
  if (tab === "following") {
    /**
     * Everything you chose to follow — people you are connected to AND businesses
     * you follow.
     *
     * Business posts were impossible before: posts had no business column, so
     * following a business changed nothing here. A post published as a business is
     * matched on businessId rather than its author, so it appears because you
     * follow the company, not because you happen to know whoever pressed publish.
     */
    shown = posts.filter((p) =>
      p.businessId
        ? followedBusinessIds.has(p.businessId)
        : connected.has(p.author.name),
    );
  }
  else if (tab === "trending") shown = inOrder(trendingOrder);
  else if (tab === "saved") shown = posts.filter((p) => p.saved);

  const savedCount = posts.filter((p) => p.saved).length;

  return (
    /*
      Feed rhythm, tightened from 16px to 10px.

      The column is a stack of separate cards — showcase, composer, tabs, then
      posts — and at space-y-4 each one floated with enough air around it that a
      1080p window fitted barely two posts. Cards already carry their own border
      and shadow, so the gap only has to separate them, not frame them.
    */
    <div className="mx-auto max-w-2xl space-y-2.5">
      <OnboardingSheet open={sheetOpen} onClose={handleSheetClose} afterPayment={welcomePaid} />
      {showPersonalize ? (
        <div
          className={cn(
            "card relative overflow-hidden border-brand/20 p-4 sm:p-5",
            "bg-gradient-to-br from-brand/[0.12] via-card to-ai/[0.08]",
            "animate-[ub-ob-step-in_0.4s_var(--ease-emphasized)_both]",
          )}
        >
          {/* Soft ambient orbs — matches personalize sheet language */}
          <span
            aria-hidden
            className="pointer-events-none absolute -top-10 -right-8 size-32 rounded-full bg-brand/15 blur-2xl"
          />
          <span
            aria-hidden
            className="pointer-events-none absolute -bottom-12 left-6 size-28 rounded-full bg-ai/10 blur-2xl"
          />
          <button
            type="button"
            aria-label="Dismiss"
            className="absolute top-3 right-3 z-[1] flex size-8 items-center justify-center rounded-full text-ink-3 transition hover:bg-card-2 hover:text-ink"
            onClick={() => setShowPersonalize(false)}
          >
            <X className="size-4" />
          </button>
          <div className="relative flex items-start gap-3 pr-8">
            <span className="flex size-11 shrink-0 items-center justify-center rounded-[14px] bg-gradient-to-br from-brand to-ai text-white shadow-glow">
              <Sparkles className="size-5" />
            </span>
            <div className="min-w-0 flex-1">
              <p className="text-[11px] font-bold tracking-[0.08em] text-brand uppercase">
                {welcomePaid ? "You're subscribed" : "Personalize"}
              </p>
              <p className="mt-0.5 text-[15px] font-extrabold tracking-tight">
                {welcomePaid
                  ? "Customize Unikbiz for your business"
                  : "Personalize your business experience"}
              </p>
              <p className="mt-1.5 text-[12.5px] leading-relaxed text-ink-2">
                Role, goals, industry and interests power your feed, marketplace picks and AI.
                Progress is saved — pick up exactly where you left off.
              </p>
              {/* Mini progress teaser */}
              <div className="mt-3 flex items-center gap-2" aria-hidden>
                {["You", "Network", "Ready"].map((label, i) => (
                  <div key={label} className="flex min-w-0 flex-1 flex-col items-center gap-1">
                    <span
                      className={cn(
                        "h-[3px] w-full rounded-full",
                        i === 0
                          ? "bg-gradient-to-r from-brand to-ai shadow-[0_0_8px_color-mix(in_srgb,var(--brand)_35%,transparent)]"
                          : "bg-ink/[0.08]",
                      )}
                    />
                    <span
                      className={cn(
                        "text-[10px] font-semibold",
                        i === 0 ? "text-brand" : "text-ink-3",
                      )}
                    >
                      {label}
                    </span>
                  </div>
                ))}
              </div>
              <div className="mt-3.5 flex flex-wrap gap-2">
                <button
                  type="button"
                  className={cn(btn("primary", "sm"), "gap-1.5 shadow-glow")}
                  onClick={() => setSheetOpen(true)}
                >
                  <Sparkles className="size-3.5 opacity-90" />
                  Continue personalizing
                </button>
                <button
                  type="button"
                  className={btn("soft", "sm")}
                  onClick={() => setShowPersonalize(false)}
                >
                  Later
                </button>
              </div>
            </div>
          </div>
        </div>
      ) : null}
      <PersonalizedRails forceShow={justOnboarded} />
      <SiteBanner />
      <FeedFlipRail />
      <Composer />

      <SegmentTabs
        items={TABS.map((t) => ({
          id: t.id,
          label: t.label,
          badge: t.id === "saved" && savedCount > 0 ? savedCount : undefined,
        }))}
        value={tab}
        onChange={setTab}
      />

      {shown.length === 0 ? (
        <FeedEmpty tab={tab} />
      ) : (
        shown.map((post, i) => (
          <div key={post.id} className="space-y-2.5">
            <PostCard
              post={post}
              className="card-hover"
              style={i < 4 ? { animation: "rise 0.1s var(--ease-emphasized) both", animationDelay: `${i * 20}ms` } : undefined}
            />
            {tab === "foryou" && i === 1 && products.length > 0 && (
              <SuppliersModule products={products.slice(0, 2)} />
            )}
            {tab === "foryou" && i === 3 && <PeopleModule />}
          </div>
        ))
      )}
    </div>
  );
}

function FeedEmpty({ tab }: { tab: TabId }) {
  if (tab === "saved") {
    return (
      <EmptyState
        icon={Bookmark}
        title="No saved posts yet"
        description="Bookmark posts to build a collection you can come back to."
      />
    );
  }
  if (tab === "following") {
    return (
      <EmptyState
        icon={Users}
        title="Nothing from your network yet"
        description="Connect with more businesses and people to fill this feed."
        action={
          <Link href="/explore" className={btn("primary", "sm")}>
            Find people to connect
          </Link>
        }
      />
    );
  }
  return (
    <EmptyState
      icon={Newspaper}
      title="Your feed is ready"
      description="Share a win, post a requirement, or explore the network — your business OS starts here."
      action={
        <div className="flex flex-wrap justify-center gap-2">
          <button type="button" onClick={() => openComposer("update")} className={btn("primary", "sm")}>
            Create a post
          </button>
          <Link href="/explore" className={btn("outline", "sm")}>
            Explore network
          </Link>
        </div>
      }
    />
  );
}

function RecoModule({
  title,
  sub,
  href,
  icon: Icon,
  children,
}: {
  title: string;
  sub: string;
  href: string;
  icon: LucideIcon;
  children: React.ReactNode;
}) {
  return (
    <section className="card p-4">
      <div className="mb-3 flex items-center justify-between gap-3">
        <div className="flex min-w-0 items-center gap-2.5">
          <span className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-card-2 text-ink-3">
            <Icon className="size-4" />
          </span>
          <div className="min-w-0">
            <h3 className="text-[13px] leading-none font-bold">{title}</h3>
            <p className="mt-0.5 text-[11px] text-ink-3">{sub}</p>
          </div>
        </div>
        <Link
          href={href}
          className="shrink-0 text-[11px] font-semibold text-brand transition hover:underline"
        >
          See all
        </Link>
      </div>
      {children}
    </section>
  );
}

function SuppliersModule({ products }: { products: Product[] }) {
  return (
    <RecoModule title="Suppliers for you" sub="Verified and responsive" href="/marketplace" icon={Store}>
      <div className="grid grid-cols-2 gap-3">
        {products.map((p) => (
          <ProductCard key={p.id} product={p} />
        ))}
      </div>
    </RecoModule>
  );
}

function PeopleModule() {
  const suggestions = useStore((s) => s.suggestions);
  if (suggestions.length === 0) return null;
  return (
    <RecoModule title="People to know" sub="Grow your trusted network" href="/explore" icon={Users}>
      <div className="space-y-3">
        {suggestions.slice(0, 3).map((p) => (
          <PersonCard key={p.name} person={p} variant="row" />
        ))}
      </div>
    </RecoModule>
  );
}
