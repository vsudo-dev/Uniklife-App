"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  StickyProfileNav,
  useHeroPassed,
  useScrollSpy,
  type ProfileSection,
} from "@/components/profile/sticky-profile-nav";
import {
  ArrowLeft,
  Building2,
  CheckCircle2,
  Clock,
  Globe,
  Loader2,
  Lock,
  Mail,
  MapPin,
  MessageSquare,
  Package,
  Phone,
  Sparkles,
  Star,
  TriangleAlert,
  Users,
} from "lucide-react";
import { Avatar } from "@/components/ui/avatar";
import { Chip, TrustBadge, TrustScore, Verified } from "@/components/ui/badge";
import { JourneyRail } from "@/components/profile/journey-rail";
import { btn } from "@/components/ui/button";
import { StatTile } from "@/components/ui/stat-tile";
import { PostCard } from "@/components/feed/post-card";
import { ProfileScreen } from "@/components/profile/profile-screen";
import { ConnectButton, ConnectionStatusBar } from "@/components/actions/buttons";
import { listProfileBusinesses, type MyBusiness } from "@/lib/business-profiles";
import { slugify } from "@/lib/entities";
import {
  buildPublicProfileSummary,
  dedupeIdentityLines,
  fetchProfileProducts,
  fetchPublicProfile,
  fetchPublicProfileNetwork,
  profilePath,
  type ProfileProduct,
  type PublicConnectionPeer,
  type PublicProfile,
} from "@/lib/profiles";
import { startChatWith, useStore, type FeedPost } from "@/lib/store";
import { trackContentView } from "@/lib/user-analytics";
import { useSurfaces } from "@/lib/surfaces";
import { cn } from "@/lib/utils";

function messageProfile(
  router: ReturnType<typeof useRouter>,
  profile: { id: string; name: string; role: string; company: string; city: string },
) {
  startChatWith(profile.name, {
    userId: profile.id,
    role: profile.role,
    company: profile.company,
    city: profile.city,
  });
  router.push("/messages");
}

function formatJoined(iso?: string): string | null {
  if (!iso) return null;
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return null;
  return d.toLocaleDateString("en-IN", { month: "short", year: "numeric" });
}

function websiteHref(raw: string): string {
  const t = raw.trim();
  if (!t) return "#";
  if (/^https?:\/\//i.test(t)) return t;
  return `https://${t}`;
}

function websiteLabel(raw: string): string {
  return raw.replace(/^https?:\/\//i, "").replace(/\/$/, "");
}

function avgBusinessRating(businesses: MyBusiness[]): {
  rating: number | null;
  reviewCount: number;
} {
  let weighted = 0;
  let reviews = 0;
  for (const b of businesses) {
    const n = b.reviewCount || 0;
    if (n > 0 && b.rating > 0) {
      weighted += b.rating * n;
      reviews += n;
    }
  }
  if (reviews === 0) {
    // Fallback: mean of rated businesses without review weights
    const rated = businesses.filter((b) => b.rating > 0);
    if (!rated.length) return { rating: null, reviewCount: 0 };
    const sum = rated.reduce((a, b) => a + b.rating, 0);
    return { rating: sum / rated.length, reviewCount: 0 };
  }
  return { rating: weighted / reviews, reviewCount: reviews };
}

/**
 * /profile/[username] — resolves:
 *  • current user (id / handle / name slug / "me") → full ProfileScreen
 *  • anyone else → live public profile + their posts
 */
export function ProfilePageClient({ username }: { username: string }) {
  const router = useRouter();
  const authUser = useStore((s) => s.authUser);
  const userProfile = useStore((s) => s.userProfile);
  const storePosts = useStore((s) => s.posts);

  const key = decodeURIComponent(username || "").trim();

  // Own profile only by current handle / uuid / me — never old name-slugs
  const isSelf = useMemo(() => {
    if (!key) return true;
    const k = key.toLowerCase().replace(/^@+/, "");
    if (k === "me" || k === "self") return true;
    if (authUser?.id && key === authUser.id) return true;
    if (userProfile?.handle && userProfile.handle.toLowerCase() === k) return true;
    return false;
  }, [key, authUser?.id, userProfile.handle]);

  // Prefer clean /profile URL for the signed-in user
  useEffect(() => {
    if (isSelf && key && key.toLowerCase() !== "me") {
      router.replace("/profile");
    }
  }, [isSelf, key, router]);

  if (isSelf) {
    return <ProfileScreen />;
  }

  return <PublicProfileView profileKey={key} storePosts={storePosts} />;
}

function PublicProfileView({
  profileKey,
  storePosts,
}: {
  profileKey: string;
  storePosts: FeedPost[];
}) {
  const router = useRouter();
  const [profile, setProfile] = useState<PublicProfile | null>(null);
  const [primaryBiz, setPrimaryBiz] = useState<MyBusiness | null>(null);
  const [allBiz, setAllBiz] = useState<MyBusiness[]>([]);
  const [connectionCount, setConnectionCount] = useState(0);
  const [peers, setPeers] = useState<PublicConnectionPeer[]>([]);
  const [products, setProducts] = useState<ProfileProduct[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const connStatus = useStore((s) => {
    if (!profile) return "none" as const;
    const byId = profile.id ? s.conn[profile.id] : undefined;
    if (byId) return byId;
    return profile.name ? (s.conn[profile.name] ?? "none") : "none";
  });
  const isConnected = connStatus === "connected";

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError(null);
    void fetchPublicProfile(profileKey).then(async ({ profile: p, error: err }) => {
      if (!active) return;
      if (err) setError(err);
      setProfile(p);
      if (p?.id) {
        // Canonical URL = current @handle (UUID links redirect)
        const keyNorm = profileKey.toLowerCase().replace(/^@+/, "");
        if (
          p.handle &&
          keyNorm !== p.handle.toLowerCase() &&
          !/^[0-9a-f-]{36}$/i.test(profileKey)
        ) {
          // Should not resolve (old slug) — treat as missing
          setProfile(null);
          setError("This profile link is outdated. Use the member’s current username.");
          setLoading(false);
          return;
        }
        if (p.handle && /^[0-9a-f-]{36}$/i.test(profileKey)) {
          router.replace(`/profile/${encodeURIComponent(p.handle)}`);
        }
        const [biz, network] = await Promise.all([
          listProfileBusinesses(p.id),
          fetchPublicProfileNetwork(p.id, { limit: 8 }),
        ]);
        if (!active) return;
        setPrimaryBiz(biz.primary);
        setAllBiz(biz.all);
        setConnectionCount(network.connectionCount);
        setPeers(network.peers);
        void trackContentView({ kind: "profile", subjectId: p.id, ownerId: p.id });
        // Second wave: the catalogue hangs off the businesses, so it can only be
        // asked for once they are known. Not awaited with the rest — the profile
        // should not wait on it to paint.
        void fetchProfileProducts(biz.all).then((list) => {
          if (active) setProducts(list);
        });
      } else {
        setPrimaryBiz(null);
        setAllBiz([]);
        setConnectionCount(0);
        setPeers([]);
        setProducts([]);
        if (!err) {
          setError("Profile not found. The username may have changed.");
        }
      }
      setLoading(false);
    });
    return () => {
      active = false;
    };
  }, [profileKey, router]);

  const posts = useMemo(() => {
    if (!profile) return [];
    return storePosts.filter(
      (p) =>
        (profile.id && p.authorId === profile.id) ||
        p.author.name === profile.name ||
        slugify(p.author.name) === slugify(profile.name),
    );
  }, [storePosts, profile]);

  /**
   * The section bar.
   *
   * `heroRef` drives the mini identity: while the hero is on screen the bar is
   * just tabs, and once it leaves the avatar and name slide in from the left,
   * so the identity reads as having collapsed up into the bar.
   *
   * Products is conditional on the server data, so the list is built from what
   * is actually on the page — a tab that scrolls to nothing is worse than a
   * missing one.
   */
  const { ref: heroRef, passed: heroPassed } = useHeroPassed();
  /* The products section goes with the platform switch, not just with an empty list. */
  const surfaces = useSurfaces();

  const sections = useMemo<ProfileSection[]>(
    () =>
      [
        { id: "about", label: "About" },
        { id: "contact", label: "Contact" },
        { id: "businesses", label: "Businesses", badge: allBiz.length || undefined },
        /* Also gone when the products section is switched off, not only when
           this member happens to have none. */
        surfaces.products && products.length
          ? { id: "products", label: "Products", badge: products.length }
          : null,
        { id: "connections", label: "Connections", badge: connectionCount || undefined },
        { id: "posts", label: "Posts", badge: posts.length || undefined },
      ].filter((x): x is ProfileSection => !!x),
    [allBiz.length, products.length, connectionCount, posts.length, surfaces.products],
  );

  const sectionIds = useMemo(() => sections.map((s) => s.id), [sections]);
  const activeSection = useScrollSpy(sectionIds, !loading && !error);

  /**
   * Scroll to a section on tap.
   *
   * `scrollIntoView` rather than a hash change, so the page does not jump
   * first and then animate. `scroll-margin-top` on the section (see globals)
   * is what stops it landing underneath the header and the bar.
   */
  const goToSection = (id: string) => {
    const el = document.getElementById(id);
    if (!el) return;
    const reduced =
      typeof window !== "undefined" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    el.scrollIntoView({ behavior: reduced ? "auto" : "smooth", block: "start" });
    /* Reflect it in the URL without a navigation, so the section is
       shareable and Back behaves. */
    if (typeof history !== "undefined") {
      history.replaceState(null, "", `#${id}`);
    }
  };

  const { rating: avgRating, reviewCount } = useMemo(
    () => avgBusinessRating(allBiz),
    [allBiz],
  );

  const summaryLines = useMemo(() => {
    if (!profile) return [];
    return buildPublicProfileSummary(profile, {
      businessCount: allBiz.length,
      avgRating,
      reviewCount,
      connectionCount,
    });
  }, [profile, allBiz.length, avgRating, reviewCount, connectionCount]);

  const joined = formatJoined(profile?.joinedAt);
  const aboutText = profile?.about?.trim() || profile?.bio?.trim() || "";

  if (loading) {
    return (
      <div className="flex min-h-[50dvh] flex-col items-center justify-center gap-3 text-ink-3">
        <Loader2 className="size-7 animate-spin text-brand" />
        <p className="text-sm font-medium">Loading profile…</p>
      </div>
    );
  }

  if (!profile) {
    return (
      <div className="mx-auto max-w-lg px-3 py-16 text-center">
        <span className="mx-auto flex size-14 items-center justify-center rounded-2xl bg-danger/10 text-danger">
          <TriangleAlert className="size-7" />
        </span>
        <h1 className="mt-4 text-lg font-extrabold">Profile not found</h1>
        <p className="mt-2 text-[13px] text-ink-3">
          {error || "This member may have changed their name, or the link is outdated."}
        </p>
        <div className="mt-6 flex flex-wrap justify-center gap-2">
          <Link href="/home" className={btn("outline", "md")}>
            <ArrowLeft className="size-4" /> Feed
          </Link>
          <Link href="/directory" className={btn("primary", "md")}>
            Directory
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-2xl space-y-4">
      <Link
        href="/home"
        className="inline-flex items-center gap-1.5 text-xs font-semibold text-ink-2 transition hover:text-ink"
      >
        <ArrowLeft className="size-4" /> Feed
      </Link>

      {/* ── Hero ─────────────────────────────────────────────────────────── */}
      <div ref={heroRef} className="card overflow-hidden">
        <div
          className={cn(
            "relative h-28 bg-gradient-to-br from-brand/30 via-ai/20 to-events/25 sm:h-36",
          )}
        >
          {profile.coverUrl ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={profile.coverUrl}
              alt=""
              className="absolute inset-0 size-full object-cover"
            />
          ) : null}
        </div>
        <div className="p-4 sm:p-5">
          <div className="flex flex-wrap items-end justify-between gap-3">
            <Avatar
              name={profile.name}
              src={profile.avatarUrl}
              size={80}
              className="-mt-12 ring-4 ring-card"
            />
            <div className="flex flex-wrap gap-2">
              <ConnectButton name={profile.name} profileId={profile.id} />
              <button
                type="button"
                className={btn("soft", "sm")}
                onClick={() => messageProfile(router, profile)}
              >
                <MessageSquare className="size-3.5" /> Message
              </button>
            </div>
          </div>

          <ConnectionStatusBar
            name={profile.name}
            profileId={profile.id}
            className="mt-3"
          />

          <h1 className="mt-3 flex flex-wrap items-center gap-2 text-xl font-extrabold tracking-tight">
            {profile.name}
            {profile.verified && <Verified className="size-5" />}
            {profile.trust != null && profile.trust > 0 && (
              <TrustScore score={profile.trust} />
            )}
            {profile.trustLevel != null && profile.trustLevel > 0 && (
              <TrustBadge level={profile.trustLevel} />
            )}
          </h1>

          {/* Role/company and the headline are usually the same sentence — the
              headline is auto-composed from those fields at onboarding. Keep
              whichever says more, and only show a second line when it genuinely
              adds something. */}
          {(() => {
            const composed = [profile.role || "Unikbiz member", profile.company]
              .filter(Boolean)
              .join(" · ");
            const [lead, extra] = dedupeIdentityLines([composed, profile.headline]);
            return (
              <>
                <p className="text-sm text-ink-2">{lead}</p>
                {extra ? (
                  <p className="mt-1.5 text-[13px] font-medium leading-snug text-ink">{extra}</p>
                ) : null}
              </>
            );
          })()}

          {primaryBiz ? (
            <p className="mt-1.5 flex flex-wrap items-center gap-1.5 text-[13px] font-bold text-ink">
              <Building2 className="size-3.5 shrink-0 text-brand" />
              <Link
                href={`/business/${encodeURIComponent(primaryBiz.slug)}`}
                className="min-w-0 truncate hover:text-brand"
              >
                {primaryBiz.name}
              </Link>
              <Chip className="bg-brand/10 font-semibold text-brand">
                <Star className="size-3 fill-brand" /> Primary
              </Chip>
              {primaryBiz.verified && <Verified className="size-3.5" />}
            </p>
          ) : null}

          <div className="mt-2 flex flex-wrap gap-2 text-[12px] text-ink-3">
            {profile.city ? (
              <span className="inline-flex items-center gap-1">
                <MapPin className="size-3.5" /> {profile.city}
              </span>
            ) : null}
            {profile.industry ? (
              <span className="inline-flex items-center gap-1">
                <Building2 className="size-3.5" /> {profile.industry}
              </span>
            ) : null}
            {joined ? (
              <span className="inline-flex items-center gap-1">
                <Clock className="size-3.5" /> Joined {joined}
              </span>
            ) : null}
            {profile.responseTime ? (
              <span className="inline-flex items-center gap-1">
                <Clock className="size-3.5" /> {profile.responseTime} response
              </span>
            ) : null}
            <Chip className="bg-card-2 font-semibold text-ink-2">@{profile.handle}</Chip>
            {profile.availableForWork ? (
              <Chip className="bg-success/10 font-semibold text-success">
                <CheckCircle2 className="size-3" /> Available for work
              </Chip>
            ) : null}
          </div>
        </div>
      </div>

      {/* Section bar — pinned under the app header from here down. */}
      <StickyProfileNav
        sections={sections}
        activeId={activeSection}
        onSelect={goToSection}
        name={profile.name}
        avatarUrl={profile.avatarUrl}
        subtitle={profile.headline || profile.company || undefined}
        showIdentity={heroPassed}
      />

      {/* ── Stats ────────────────────────────────────────────────────────── */}
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        <div className="card p-3.5">
          <StatTile
            value={connectionCount.toLocaleString("en-IN")}
            label="Connections"
          />
        </div>
        <div className="card p-3.5">
          <StatTile
            value={
              avgRating != null ? (
                <span className="inline-flex items-center gap-1">
                  {avgRating.toFixed(1)}
                  <Star className="size-3.5 fill-gold text-gold" />
                </span>
              ) : (
                "—"
              )
            }
            label={reviewCount > 0 ? `${reviewCount} reviews` : "Rating"}
          />
        </div>
        <div className="card p-3.5">
          <StatTile value={allBiz.length} label="Businesses" />
        </div>
        <div className="card p-3.5">
          <StatTile
            value={profile.trust != null && profile.trust > 0 ? profile.trust : "—"}
            label="Trust score"
          />
        </div>
      </div>

      {/* ── Uniklife journey ─────────────────────────────────────────────── */}
      <JourneyRail journey={profile.uniklifeJourney} enrolled={profile.uniklifeEnrolled} />

      {/* ── Profile summary ──────────────────────────────────────────────── */}
      {summaryLines.length > 0 && (
        <section className="card border-ai/15 bg-gradient-to-br from-ai/[0.07] via-card to-brand/[0.04] p-4">
          <div className="flex items-center gap-2">
            <span className="flex size-8 items-center justify-center rounded-xl bg-ai/12 text-ai">
              <Sparkles className="size-3.5" />
            </span>
            <h2 className="text-[13px] font-bold">Profile summary</h2>
          </div>
          <ul className="mt-3 space-y-2">
            {summaryLines.map((line, i) => (
              <li
                key={i}
                className="flex gap-2 text-[13px] leading-relaxed text-ink-2"
              >
                <span className="mt-2 size-1 shrink-0 rounded-full bg-ai/70" />
                {line}
              </li>
            ))}
          </ul>
        </section>
      )}

      {/* ── About + skills ───────────────────────────────────────────────── */}
      <section id="about" className="ub-profile-section card overflow-hidden">
        <div className="border-b border-line/70 px-4 py-3">
          <h2 className="text-[13px] font-bold tracking-tight">About</h2>
        </div>
        <div className="px-4 py-3.5">
          {aboutText ? (
            <p className="whitespace-pre-wrap text-[14px] leading-relaxed text-ink-2">
              {aboutText}
            </p>
          ) : (
            <p className="text-[13px] text-ink-3">
              {profile.name} hasn&apos;t written an about section yet.
            </p>
          )}
          {(profile.skills?.length ?? 0) > 0 && (
            <div className="mt-3.5 border-t border-line/60 pt-3.5">
              <p className="mb-2 text-[11px] font-semibold tracking-wide text-ink-3 uppercase">
                Skills & interests
              </p>
              <div className="flex flex-wrap gap-1.5">
                {(profile.skills ?? []).map((sk) => (
                  <Chip key={sk} className="bg-card-2 font-semibold text-ink-2">
                    {sk}
                  </Chip>
                ))}
              </div>
            </div>
          )}
          {(profile.languages?.length ?? 0) > 0 && (
            <div className="mt-3.5 border-t border-line/60 pt-3.5">
              <p className="mb-2 text-[11px] font-semibold tracking-wide text-ink-3 uppercase">
                Languages
              </p>
              <div className="flex flex-wrap gap-1.5">
                {(profile.languages ?? []).map((lang) => (
                  <Chip key={lang} className="bg-card-2 font-semibold text-ink-2">
                    {lang}
                  </Chip>
                ))}
              </div>
            </div>
          )}
          {(profile.lookingFor?.length ?? 0) > 0 && (
            <div className="mt-3.5 border-t border-line/60 pt-3.5">
              <p className="mb-2 text-[11px] font-semibold tracking-wide text-ink-3 uppercase">
                Looking for
              </p>
              <div className="flex flex-wrap gap-1.5">
                {(profile.lookingFor ?? []).map((g) => (
                  <Chip key={g} className="bg-brand/10 font-semibold text-brand">
                    {g}
                  </Chip>
                ))}
              </div>
            </div>
          )}
        </div>
      </section>

      {/* ── Contact (connected only) ─────────────────────────────────────── */}
      <section id="contact" className="ub-profile-section card overflow-hidden">
        <div className="flex items-center justify-between gap-2 border-b border-line/70 px-4 py-3">
          <h2 className="text-[13px] font-bold tracking-tight">Contact</h2>
          {!isConnected && (
            <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-ink-3">
              <Lock className="size-3" /> Connect to view
            </span>
          )}
        </div>
        {isConnected ? (
          <div className="grid gap-0 sm:grid-cols-3">
            {(
              [
                {
                  id: "phone",
                  icon: Phone,
                  label: profile.phone,
                  href: profile.phone
                    ? `tel:${profile.phone.replace(/\s+/g, "")}`
                    : undefined,
                },
                {
                  id: "email",
                  icon: Mail,
                  label: profile.email,
                  href: profile.email ? `mailto:${profile.email}` : undefined,
                },
                {
                  id: "website",
                  icon: Globe,
                  label: profile.website ? websiteLabel(profile.website) : "",
                  href: profile.website ? websiteHref(profile.website) : undefined,
                  external: true,
                },
              ] as const
            ).map((r, i) => {
              const Icon = r.icon;
              const filled = !!r.label?.trim();
              const inner = (
                <>
                  <span
                    className={cn(
                      "flex size-9 shrink-0 items-center justify-center rounded-xl",
                      filled ? "bg-brand/10 text-brand" : "bg-card-2 text-ink-3",
                    )}
                  >
                    <Icon className="size-4" />
                  </span>
                  <div className="min-w-0">
                    <p className="text-[10px] font-semibold tracking-wide text-ink-3 uppercase">
                      {r.id}
                    </p>
                    <p
                      className={cn(
                        "truncate text-[13px] font-semibold",
                        filled ? "text-ink" : "text-ink-3",
                      )}
                    >
                      {filled ? r.label : "Not shared"}
                    </p>
                  </div>
                </>
              );
              const cls = cn(
                "flex min-w-0 items-center gap-3 px-4 py-3.5",
                i > 0 && "border-t border-line/60 sm:border-t-0 sm:border-l",
                filled && r.href && "transition hover:bg-card-2/50",
              );
              if (filled && r.href) {
                return (
                  <a
                    key={r.id}
                    href={r.href}
                    className={cls}
                    {...("external" in r && r.external
                      ? { target: "_blank", rel: "noopener noreferrer" }
                      : {})}
                  >
                    {inner}
                  </a>
                );
              }
              return (
                <div key={r.id} className={cls}>
                  {inner}
                </div>
              );
            })}
          </div>
        ) : (
          <div className="flex flex-col items-start gap-3 px-4 py-5 sm:flex-row sm:items-center sm:justify-between">
            <p className="text-[13px] leading-relaxed text-ink-3">
              Phone, email and website are visible only after you connect with{" "}
              {profile.name}.
            </p>
            <ConnectButton name={profile.name} profileId={profile.id} />
          </div>
        )}
      </section>

      {/* ── Businesses ───────────────────────────────────────────────────── */}
      <section id="businesses" className="ub-profile-section card overflow-hidden">
        <div className="border-b border-line/70 px-4 py-3">
          <h2 className="text-[13px] font-bold tracking-tight">Businesses</h2>
          <p className="text-[11px] text-ink-3">
            {allBiz.length === 0
              ? `No public businesses listed yet`
              : `${allBiz.length} business${allBiz.length === 1 ? "" : "es"} on Unikbiz`}
          </p>
        </div>
        {allBiz.length === 0 ? (
          <div className="px-4 py-6 text-center text-[13px] text-ink-3">
            {profile.company ? (
              <p className="font-semibold text-ink-2">{profile.company}</p>
            ) : (
              <p>No business profiles published yet.</p>
            )}
          </div>
        ) : (
          <div className="divide-y divide-line/70">
            {allBiz.map((b) => {
              const isPrimary = primaryBiz?.id === b.id;
              return (
                <Link
                  key={b.id}
                  href={`/business/${encodeURIComponent(b.slug || b.id)}`}
                  className="flex items-start gap-3 px-4 py-3.5 transition hover:bg-card-2/50 active:bg-card-2"
                >
                  <Avatar
                    name={b.name}
                    src={b.logoUrl || undefined}
                    size={48}
                    shape="squircle"
                  />
                  <div className="min-w-0 flex-1">
                    <p className="flex flex-wrap items-center gap-1.5 text-[13px] font-bold">
                      <span className="truncate">{b.name}</span>
                      {isPrimary && (
                        <Chip className="bg-brand/10 font-semibold text-brand">
                          <Star className="size-3 fill-brand" /> Primary
                        </Chip>
                      )}
                      {b.verified && <Verified className="size-3.5" />}
                    </p>
                    <p className="mt-0.5 truncate text-[12px] text-ink-3">
                      {[b.industry || b.category, b.city].filter(Boolean).join(" · ") ||
                        "Business"}
                    </p>
                    {b.blurb ? (
                      <p className="mt-1 line-clamp-2 text-[12px] leading-snug text-ink-2">
                        {b.blurb}
                      </p>
                    ) : null}
                    <div className="mt-2 flex flex-wrap gap-2 text-[11px] font-semibold text-ink-3">
                      {b.rating > 0 ? (
                        <span className="inline-flex items-center gap-0.5 text-gold">
                          <Star className="size-3 fill-gold" />
                          {b.rating.toFixed(1)}
                          {b.reviewCount > 0 ? ` (${b.reviewCount})` : ""}
                        </span>
                      ) : (
                        <span>No ratings yet</span>
                      )}
                      {b.gst && (
                        <Chip className="bg-brand/10 font-semibold text-brand">GST</Chip>
                      )}
                      {b.msme && (
                        <Chip className="bg-card-2 font-semibold text-ink-2">MSME</Chip>
                      )}
                    </div>
                  </div>
                </Link>
              );
            })}
          </div>
        )}
      </section>

      {/* ── Products ─────────────────────────────────────────────────────── */}
      {surfaces.products && products.length > 0 && (
        <section id="products" className="ub-profile-section card overflow-hidden">
          <div className="flex items-center justify-between gap-2 border-b border-line/70 px-4 py-3">
            <div>
              <h2 className="text-[13px] font-bold tracking-tight">Products</h2>
              <p className="text-[11px] text-ink-3">
                {products.length} live listing{products.length === 1 ? "" : "s"} in the
                marketplace
              </p>
            </div>
            <span className="flex size-9 items-center justify-center rounded-xl bg-market/10 text-market">
              <Package className="size-4" />
            </span>
          </div>
          <div className="grid grid-cols-2 gap-px bg-line/70 sm:grid-cols-3">
            {products.map((p) => (
              <Link
                key={p.id}
                href={`/product/${encodeURIComponent(p.slug)}`}
                className="group bg-card p-3 transition hover:bg-card-2/50 active:bg-card-2"
              >
                <div className="relative aspect-square overflow-hidden rounded-xl bg-card-2">
                  {p.imageUrl ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={p.imageUrl}
                      alt={p.title}
                      loading="lazy"
                      className="size-full object-cover transition group-hover:scale-[1.03]"
                    />
                  ) : (
                    <span className="flex size-full items-center justify-center text-ink-3">
                      <Package className="size-6" />
                    </span>
                  )}
                </div>
                <p className="mt-2 line-clamp-2 text-[12px] font-bold leading-snug">
                  {p.title}
                </p>
                <p className="mt-0.5 text-[12px] font-bold text-market">{p.price}</p>
                {(p.unit || p.moq) && (
                  <p className="mt-0.5 truncate text-[11px] text-ink-3">
                    {[p.unit && `per ${p.unit}`, p.moq && `MOQ ${p.moq}`]
                      .filter(Boolean)
                      .join(" · ")}
                  </p>
                )}
              </Link>
            ))}
          </div>
        </section>
      )}

      {/* ── Network / connections ────────────────────────────────────────── */}
      <section id="connections" className="ub-profile-section card overflow-hidden">
        <div className="flex items-center justify-between gap-2 border-b border-line/70 px-4 py-3">
          <div>
            <h2 className="text-[13px] font-bold tracking-tight">Connections</h2>
            <p className="text-[11px] text-ink-3">
              {connectionCount === 0
                ? "No public connections yet"
                : `${connectionCount.toLocaleString("en-IN")} connection${connectionCount === 1 ? "" : "s"}`}
            </p>
          </div>
          <span className="flex size-9 items-center justify-center rounded-xl bg-brand/10 text-brand">
            <Users className="size-4" />
          </span>
        </div>
        {peers.length === 0 ? (
          <div className="px-4 py-6 text-center text-[13px] text-ink-3">
            When {profile.name} builds their network, people will show up here.
          </div>
        ) : (
          <div className="grid gap-0 sm:grid-cols-2">
            {peers.map((peer, i) => (
              <Link
                key={peer.id}
                href={profilePath({ id: peer.id, handle: peer.handle, name: peer.name })}
                className={cn(
                  "flex items-center gap-3 px-4 py-3 transition hover:bg-card-2/50",
                  i > 0 && "border-t border-line/60 sm:border-t-0",
                  i % 2 === 1 && "sm:border-l sm:border-line/60",
                  i >= 2 && "border-t border-line/60",
                )}
              >
                <Avatar
                  name={peer.name}
                  src={peer.avatarUrl}
                  size={40}
                />
                <div className="min-w-0">
                  <p className="flex items-center gap-1 truncate text-[13px] font-bold">
                    <span className="truncate">{peer.name}</span>
                    {peer.verified && <Verified className="size-3.5 shrink-0" />}
                  </p>
                  <p className="truncate text-[11px] text-ink-3">
                    {[peer.role, peer.company || peer.city].filter(Boolean).join(" · ") ||
                      "Member"}
                  </p>
                </div>
              </Link>
            ))}
          </div>
        )}
      </section>

      {/* ── Posts ────────────────────────────────────────────────────────── */}
      <div id="posts" className="ub-profile-section space-y-3">
        <h2 className="px-1 text-sm font-bold">
          Posts
          {posts.length > 0 ? (
            <span className="ml-1.5 text-[12px] font-semibold text-ink-3">
              ({posts.length})
            </span>
          ) : null}
        </h2>
        {posts.length === 0 ? (
          <div className="card p-8 text-center text-[13px] text-ink-3">
            No posts from {profile.name} in your feed yet.
          </div>
        ) : (
          posts.map((p) => <PostCard key={p.id} post={p} />)
        )}
      </div>
    </div>
  );
}
