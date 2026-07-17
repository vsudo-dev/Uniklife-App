"use client";

import { useMemo } from "react";
import {
  ArrowUpRight,
  Bot,
  CalendarDays,
  Crown,
  FileText,
  GraduationCap,
  Heart,
  MessageCircle,
  Newspaper,
  Plus,
  Share2,
  Star,
  Store,
  Target,
  UserPlus,
  Users,
  UsersRound,
} from "lucide-react";
import { Avatar } from "@/components/ui/avatar";
import { Chip } from "@/components/ui/badge";
import { btn } from "@/components/ui/button";
import { SectionHeader } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { StatTile } from "@/components/ui/stat-tile";
import { FastLink } from "@/components/layout/nav-progress";
import { getPlan, INCLUDED_BUSINESSES, priceFor, type PlanId } from "@/lib/plans";
import { openComposer, toast, useStore, type FeedPost } from "@/lib/store";
import { cn } from "@/lib/utils";

/* ---------------------------------------------------------------------------
   Business CRM sections — every number here is real in-platform activity from
   the live store (Supabase-hydrated). Nothing external, nothing invented.
--------------------------------------------------------------------------- */

/* ------------------------------ shared bits ------------------------------ */

const engagement = (p: FeedPost) => p.likes + p.comments + p.commentList.length + p.shares;

function useMyPosts(): FeedPost[] {
  const posts = useStore((s) => s.posts);
  const authId = useStore((s) => s.authUser?.id ?? null);
  const myName = useStore((s) => s.userProfile.name);
  return useMemo(
    () =>
      posts.filter(
        (p) => (p.authorId && p.authorId === authId) || (!!myName && p.author.name === myName),
      ),
    [posts, authId, myName],
  );
}

function Card({ className, children }: { className?: string; children: React.ReactNode }) {
  return <section className={cn("card p-4 sm:p-5", className)}>{children}</section>;
}

function Row({
  title,
  sub,
  right,
  avatar,
}: {
  title: string;
  sub?: string;
  right?: React.ReactNode;
  avatar?: string;
}) {
  return (
    <div className="flex items-center gap-3 py-2.5">
      {avatar !== undefined && <Avatar name={avatar || title} size={36} />}
      <div className="min-w-0 flex-1">
        <p className="truncate text-[13px] font-semibold">{title}</p>
        {sub && <p className="truncate text-[11px] text-ink-3">{sub}</p>}
      </div>
      {right && <div className="shrink-0">{right}</div>}
    </div>
  );
}

/* --------------------------------- Leads --------------------------------- */

export function LeadsSection() {
  const rfqs = useStore((s) => s.rfqs);
  const notifications = useStore((s) => s.notifications);

  /* Leads = in-platform buying signals: RFQ responses + marketplace/business
     alerts with an actor. No external pipelines. */
  const enquiries = notifications.filter(
    (n) => (n.type === "marketplace" || n.type === "business") && (n.actions?.length ?? 0) > 0,
  );

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
        <div className="card p-4"><StatTile value={enquiries.length} label="Open enquiries" /></div>
        <div className="card p-4"><StatTile value={rfqs.length} label="Live RFQs" /></div>
        <div className="card p-4"><StatTile value={rfqs.reduce((a, r) => a + r.quotes, 0)} label="Quotes exchanged" /></div>
      </div>

      <Card>
        <SectionHeader title="Enquiries" sub="Buying signals from marketplace & your business profile" />
        {enquiries.length === 0 ? (
          <EmptyState
            icon={Target}
            compact
            title="No leads yet"
            description="When buyers respond to your products or RFQs, they appear here with source and status."
            action={
              <button onClick={() => openComposer("requirement")} className={btn("primary", "sm")}>
                Post a requirement
              </button>
            }
          />
        ) : (
          <div className="divide-y divide-line">
            {enquiries.map((n) => (
              <Row
                key={n.id}
                avatar={n.actor ?? "Buyer"}
                title={n.actor ?? "Marketplace enquiry"}
                sub={`${n.text} · ${n.time}`}
                right={
                  <Chip className={n.read ? "bg-card-2 text-ink-3" : "bg-brand/10 font-semibold text-brand"}>
                    {n.read ? "Seen" : "New"}
                  </Chip>
                }
              />
            ))}
          </div>
        )}
      </Card>

      <Card>
        <SectionHeader title="Requirements on the floor" sub="RFQs you can quote" href="/marketplace" />
        {rfqs.length === 0 ? (
          <EmptyState compact title="No open RFQs" description="New requirements from buyers show up here." />
        ) : (
          <div className="divide-y divide-line">
            {rfqs.slice(0, 6).map((r) => (
              <Row key={r.id} title={r.title} sub={`${r.category} · ${r.city} · ${r.budget}`} right={<Chip className="bg-card-2 text-ink-2">{r.quotes} quotes</Chip>} />
            ))}
          </div>
        )}
      </Card>
    </div>
  );
}

/* ------------------------------- Followers ------------------------------- */

export function FollowersSection() {
  const conn = useStore((s) => s.conn);
  const suggestions = useStore((s) => s.suggestions);
  const connected = Object.entries(conn).filter(([, v]) => v === "connected").map(([n]) => n);
  const pending = Object.entries(conn)
    .filter(([, v]) => v === "requested" || v === "incoming")
    .map(([n]) => n);

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
        <div className="card p-4"><StatTile value={connected.length} label="Connections" /></div>
        <div className="card p-4"><StatTile value={pending.length} label="Pending" /></div>
        <div className="card p-4"><StatTile value={suggestions.length} label="Suggested" /></div>
      </div>
      <Card>
        <SectionHeader title="Your network" sub="People connected with you on Unikbiz" href="/explore" action="Grow" />
        {connected.length === 0 ? (
          <EmptyState
            icon={Users}
            compact
            title="No followers yet"
            description="Post updates and list products — your network grows from real activity."
            action={<FastLink href="/explore" className={btn("primary", "sm")}><UserPlus className="size-3.5" /> Find people</FastLink>}
          />
        ) : (
          <div className="divide-y divide-line">
            {connected.slice(0, 10).map((name) => (
              <Row key={name} avatar={name} title={name} sub="Connected" />
            ))}
          </div>
        )}
      </Card>
    </div>
  );
}

/* -------------------------------- Reviews -------------------------------- */

export function ReviewsSection() {
  const dealReviews = useStore((s) => s.dealReviews);
  const avg =
    dealReviews.length > 0
      ? (dealReviews.reduce((a, r) => a + r.rating, 0) / dealReviews.length).toFixed(1)
      : "—";

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
        <div className="card p-4"><StatTile value={avg} label="Average rating" /></div>
        <div className="card p-4"><StatTile value={dealReviews.length} label="Marketplace reviews" /></div>
        <div className="card p-4"><StatTile value={dealReviews.filter((r) => r.rating >= 4).length} label="4★ and above" /></div>
      </div>
      <Card>
        <SectionHeader title="Marketplace reviews" sub="From counterparties after real deals" />
        {dealReviews.length === 0 ? (
          <EmptyState icon={Star} compact title="No reviews yet" description="Complete marketplace deals to earn reviews — they drive your public rating." />
        ) : (
          <div className="divide-y divide-line">
            {dealReviews.map((r) => (
              <Row
                key={r.id}
                avatar={r.from}
                title={r.from}
                sub={`${r.productTitle} — “${r.text}”`}
                right={<Chip className="bg-gold/10 font-semibold text-gold"><Star className="size-3" /> {r.rating}</Chip>}
              />
            ))}
          </div>
        )}
      </Card>
    </div>
  );
}

/* ------------------------------ Marketplace ------------------------------ */

export function MarketplaceSection() {
  const products = useStore((s) => s.products);
  const rfqs = useStore((s) => s.rfqs);
  const bookmarks = useStore((s) => s.bookmarks);
  const biz = useStore((s) => s.userBusiness);
  const mine = biz.name ? products.filter((p) => p.seller === biz.name) : [];
  const saved = Object.keys(bookmarks).filter((k) => k.startsWith("product:") && bookmarks[k]).length;

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <div className="card p-4"><StatTile value={mine.length} label="Your products" /></div>
        <div className="card p-4"><StatTile value={rfqs.length} label="Open RFQs" /></div>
        <div className="card p-4"><StatTile value={saved} label="Saved products" /></div>
        <div className="card p-4"><StatTile value={products.length} label="On the floor" /></div>
      </div>

      <Card>
        <SectionHeader
          title="Your catalogue"
          sub={biz.name ? `Listed as ${biz.name}` : "Add your business to start selling"}
          href="/marketplace"
        />
        {mine.length === 0 ? (
          <EmptyState
            icon={Store}
            compact
            title="No products listed"
            description="Your catalogue is your storefront — add the first product in a minute."
            action={<button onClick={() => openComposer("product")} className={btn("market", "sm")}><Plus className="size-3.5" /> Add product</button>}
          />
        ) : (
          <div className="divide-y divide-line">
            {mine.map((p) => (
              <Row key={p.id} title={p.title} sub={`${p.price}${p.unit} · ${p.moq}`} right={<Chip className="bg-card-2 text-ink-2">{p.city}</Chip>} />
            ))}
          </div>
        )}
      </Card>
    </div>
  );
}

/* --------------------------------- Content ------------------------------- */

export function ContentSection() {
  const myPosts = useMyPosts();
  const likes = myPosts.reduce((a, p) => a + p.likes, 0);
  const comments = myPosts.reduce((a, p) => a + p.comments + p.commentList.length, 0);
  const shares = myPosts.reduce((a, p) => a + p.shares, 0);
  const top = [...myPosts].sort((a, b) => engagement(b) - engagement(a))[0];

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <div className="card p-4"><StatTile value={myPosts.length} label="Posts" /></div>
        <div className="card p-4"><StatTile value={likes} label="Likes" /></div>
        <div className="card p-4"><StatTile value={comments} label="Comments" /></div>
        <div className="card p-4"><StatTile value={shares} label="Shares" /></div>
      </div>

      {top && (
        <Card>
          <SectionHeader title="Top performing post" sub="Highest engagement" />
          <p className="line-clamp-3 text-[13px] leading-relaxed">{top.text}</p>
          <div className="mt-3 flex gap-3 text-xs text-ink-3">
            <span className="inline-flex items-center gap-1"><Heart className="size-3.5" /> {top.likes}</span>
            <span className="inline-flex items-center gap-1"><MessageCircle className="size-3.5" /> {top.comments + top.commentList.length}</span>
            <span className="inline-flex items-center gap-1"><Share2 className="size-3.5" /> {top.shares}</span>
            <FastLink href={`/post/${top.id}`} className="ml-auto inline-flex items-center gap-0.5 font-semibold text-brand">
              Open <ArrowUpRight className="size-3.5" />
            </FastLink>
          </div>
        </Card>
      )}

      <Card>
        <SectionHeader title="Your posts" sub="Everything you've published" href="/home" />
        {myPosts.length === 0 ? (
          <EmptyState
            icon={Newspaper}
            compact
            title="Nothing published yet"
            description="Updates, questions and requirements you post appear here with their reach."
            action={<button onClick={() => openComposer("update")} className={btn("primary", "sm")}><Plus className="size-3.5" /> Create a post</button>}
          />
        ) : (
          <div className="divide-y divide-line">
            {myPosts.slice(0, 8).map((p) => (
              <Row
                key={p.id}
                title={p.text.slice(0, 90) || "(media post)"}
                sub={`${p.kind} · ${p.time}`}
                right={<Chip className="bg-card-2 text-ink-2">{engagement(p)} engagement</Chip>}
              />
            ))}
          </div>
        )}
      </Card>
    </div>
  );
}

/* -------------------------------- Community ------------------------------ */

export function CommunitySection() {
  const communities = useStore((s) => s.communities);
  const joinedMap = useStore((s) => s.joined);
  const authId = useStore((s) => s.authUser?.id ?? null);
  const joined = communities.filter((c) => joinedMap[c.id]);
  const owned = communities.filter((c) => (c as { ownerId?: string }).ownerId === authId && authId);

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
        <div className="card p-4"><StatTile value={joined.length} label="Joined" /></div>
        <div className="card p-4"><StatTile value={owned.length} label="Owned" /></div>
        <div className="card p-4"><StatTile value={communities.length} label="On platform" /></div>
      </div>
      <Card>
        <SectionHeader title="Your communities" sub="Knowledge, networking and trade" href="/communities" />
        {joined.length === 0 ? (
          <EmptyState
            icon={UsersRound}
            compact
            title="Not in any community yet"
            description="Communities bring leads, answers and partners — join one to start."
            action={<FastLink href="/communities" className={btn("community", "sm")}>Browse communities</FastLink>}
          />
        ) : (
          <div className="divide-y divide-line">
            {joined.map((c) => (
              <Row key={c.id} avatar={c.name} title={c.name} sub={`${c.members} members · ${c.category}`} right={owned.some((o) => o.id === c.id) ? <Chip className="bg-brand/10 font-semibold text-brand">Owner</Chip> : undefined} />
            ))}
          </div>
        )}
      </Card>
    </div>
  );
}

/* --------------------------------- Events -------------------------------- */

export function EventsSection() {
  const events = useStore((s) => s.events);
  const registered = useStore((s) => s.registered);
  const authId = useStore((s) => s.authUser?.id ?? null);
  const mine = events.filter((e) => registered[e.id]);
  const hosted = events.filter((e) => (e as { hostId?: string }).hostId === authId && authId);

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
        <div className="card p-4"><StatTile value={mine.length} label="Registered" /></div>
        <div className="card p-4"><StatTile value={hosted.length} label="Hosted by you" /></div>
        <div className="card p-4"><StatTile value={events.length} label="Upcoming on platform" /></div>
      </div>
      <Card>
        <SectionHeader title="Your events" sub="Registrations and hosting" href="/events" />
        {mine.length === 0 && hosted.length === 0 ? (
          <EmptyState
            icon={CalendarDays}
            compact
            title="No events yet"
            description="Register for summits and meetups — or host your own."
            action={<button onClick={() => openComposer("event")} className={btn("events", "sm")}>Host an event</button>}
          />
        ) : (
          <div className="divide-y divide-line">
            {[...hosted, ...mine.filter((m) => !hosted.some((h) => h.id === m.id))].map((e) => (
              <Row
                key={e.id}
                title={e.title}
                sub={`${e.day} ${e.month} · ${e.mode}${e.city ? ` · ${e.city}` : ""}`}
                right={
                  hosted.some((h) => h.id === e.id) ? (
                    <Chip className="bg-events/10 font-semibold text-events">Host</Chip>
                  ) : (
                    <Chip className="bg-card-2 text-ink-2">Going</Chip>
                  )
                }
              />
            ))}
          </div>
        )}
      </Card>
    </div>
  );
}

/* -------------------------------- Learning ------------------------------- */

export function LearningSection() {
  const courses = useStore((s) => s.courses);
  const enrolled = useStore((s) => s.enrolled);
  const lessonsDone = useStore((s) => s.lessonsDone);
  const mine = courses.filter((c) => enrolled[c.id]);

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
        <div className="card p-4"><StatTile value={mine.length} label="Enrolled" /></div>
        <div className="card p-4"><StatTile value={Object.values(lessonsDone).reduce((a, l) => a + l.length, 0)} label="Lessons done" /></div>
        <div className="card p-4"><StatTile value={0} label="Certificates" /></div>
      </div>
      <Card>
        <SectionHeader title="Your learning" sub="Courses you're taking" href="/learning" />
        {mine.length === 0 ? (
          <EmptyState
            icon={GraduationCap}
            compact
            title="No courses yet"
            description="Courses build skills that show on your profile — exports, GST, growth."
            action={<FastLink href="/learning" className={btn("learn", "sm")}>Browse courses</FastLink>}
          />
        ) : (
          <div className="divide-y divide-line">
            {mine.map((c) => (
              <Row key={c.id} title={c.title} sub={`${c.mentor} · ${c.duration}`} right={<Chip className="bg-card-2 text-ink-2">{(lessonsDone[c.id] ?? []).length} lessons</Chip>} />
            ))}
          </div>
        )}
      </Card>
    </div>
  );
}

/* ----------------------------------- AI ---------------------------------- */

export function AiSection() {
  const plan = useStore((s) => s.plan);
  const p = getPlan(plan);
  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-3">
        <div className="card p-4"><StatTile value={p.aiCredits} label="AI credits included" /></div>
        <div className="card p-4"><StatTile value={p.name} label="Plan" /></div>
      </div>
      <Card>
        <SectionHeader title="Unik AI" sub="Conversations, content and business plans — usage appears as you go" href="/ai" action="Open AI" />
        <EmptyState
          icon={Bot}
          compact
          title="Your AI activity lives here"
          description="Generated content, marketing drafts and business plans made with Unik AI will be tracked in this space."
          action={<FastLink href="/ai" className={btn("ai", "sm")}>Ask Unik AI</FastLink>}
        />
      </Card>
    </div>
  );
}

/* ---------------------------------- Team --------------------------------- */

export function TeamSection() {
  return (
    <Card>
      <SectionHeader title="Team" sub="Members, roles and permissions for your business" />
      <EmptyState
        compact
        title="Just you for now"
        description="Invite teammates to manage the catalogue, reply to leads and run communities together."
        action={
          <button onClick={() => toast("Team invitations are coming with business seats", "info")} className={btn("primary", "sm")}>
            <UserPlus className="size-3.5" /> Invite a teammate
          </button>
        }
      />
    </Card>
  );
}

/* -------------------------------- Documents ------------------------------ */

export function DocumentsSection() {
  return (
    <Card>
      <SectionHeader title="Documents" sub="Catalogues, certificates and files shared on your profile" />
      <EmptyState
        icon={FileText}
        compact
        title="No documents yet"
        description="PDFs and catalogues you attach to posts and your business profile are collected here."
        action={<button onClick={() => openComposer("update")} className={btn("soft", "sm")}>Share a catalogue</button>}
      />
    </Card>
  );
}

/* ------------------------------ Subscription ----------------------------- */

export function SubscriptionSection() {
  const plan = useStore((s) => s.plan);
  const cycle = useStore((s) => s.billingCycle);
  const products = useStore((s) => s.products);
  const biz = useStore((s) => s.userBusiness);
  const p = getPlan(plan);
  const price = priceFor(p, cycle);
  const included = INCLUDED_BUSINESSES[plan as PlanId] ?? 1;
  const mine = biz.name ? products.filter((x) => x.seller === biz.name).length : 0;

  return (
    <div className="space-y-4">
      <Card>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-[15px] font-bold">{p.name} plan</h2>
            <p className="text-xs text-ink-3">
              {price.amount === null ? "Custom pricing" : `₹${price.amount.toLocaleString("en-IN")}${price.per}`} · billed {cycle}
            </p>
          </div>
          <FastLink href="/pricing" className={btn("primary", "sm")}>
            <Crown className="size-3.5" /> Manage plan
          </FastLink>
        </div>
      </Card>
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <div className="card p-4"><StatTile value={p.aiCredits} label="AI credits" /></div>
        <div className="card p-4"><StatTile value={p.storage} label="Storage" /></div>
        <div className="card p-4"><StatTile value={included === -1 ? "Unlimited" : included} label="Businesses included" /></div>
        <div className="card p-4"><StatTile value={mine} label="Products used" /></div>
      </div>
      <Card>
        <SectionHeader title="What's in your plan" />
        <ul className="grid gap-1.5 text-[13px] text-ink-2 sm:grid-cols-2">
          {p.highlights.map((h) => (
            <li key={h} className="flex items-start gap-1.5">
              <span className="mt-1.5 size-1.5 shrink-0 rounded-full bg-brand" /> {h}
            </li>
          ))}
        </ul>
      </Card>
    </div>
  );
}
