/**
 * The "screenshots".
 *
 * Built from markup and the app's own design tokens rather than captured as
 * images, for three reasons that all matter more than they sound:
 *
 * · They follow the theme. A PNG taken in light mode sits on a dark page
 *   looking like a hole; these repaint.
 * · They stay true. A screenshot is accurate on the day it is taken and
 *   quietly wrong forever after — this is the failure mode of every marketing
 *   site with a product shot from two redesigns ago. These are made of the
 *   same tokens as the product, so a change to `--brand` reaches them.
 * · They cost nothing to load. Six full-bleed UI screenshots would be the
 *   heaviest thing on the page by an order of magnitude, and this page has to
 *   stay fast because it is the one Google measures.
 *
 * They are representations, not literal captures — deliberately simplified so
 * they read at a glance at a third of real size. All server components: no
 * client JavaScript reaches any of this.
 */

import type { LucideIcon } from "lucide-react";
import {
  BadgeCheck,
  Bell,
  Building2,
  FileText,
  Heart,
  Home,
  MapPin,
  MessageCircle,
  Search,
  Sparkles,
  Star,
  Users,
} from "lucide-react";

function Frame({
  children,
  label,
}: {
  children: React.ReactNode;
  label: string;
}) {
  return (
    <div className="lp-frame" role="img" aria-label={label}>
      <div className="lp-frame-bar" aria-hidden>
        <span className="lp-dot" />
        <span className="lp-dot" />
        <span className="lp-dot" />
        <span className="ml-2 h-4 flex-1 rounded-full bg-card" />
      </div>
      <div className="p-3 sm:p-4">{children}</div>
    </div>
  );
}

/* ── Directory ───────────────────────────────────────────────────────────── */
export function DirectoryFrame() {
  const rows = [
    { n: "ZUNAX Energy Products LLP", c: "Solar · Hyderabad", v: true, t: 86 },
    { n: "Anitha Home Foods", c: "Food processing · Karimnagar", v: true, t: 74 },
    { n: "Kiran Agri Tools", c: "Manufacturing · Warangal", v: false, t: 61 },
  ];
  return (
    <Frame label="Business directory showing verified company profiles with trust scores">
      <div className="space-y-2">
        {rows.map((r) => (
          <div key={r.n} className="flex items-center gap-2.5 rounded-xl border border-line bg-card-2/60 p-2.5">
            <span className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-brand/12 text-brand">
              <Building2 className="size-4" strokeWidth={1.9} />
            </span>
            <span className="min-w-0 flex-1">
              <span className="flex items-center gap-1">
                <span className="truncate text-[11.5px] font-bold text-ink">{r.n}</span>
                {r.v && <BadgeCheck className="size-3 shrink-0 text-brand" />}
              </span>
              <span className="block truncate text-[10px] text-ink-3">{r.c}</span>
            </span>
            <span className="shrink-0 rounded-full bg-community/12 px-2 py-0.5 text-[9.5px] font-bold text-community">
              {r.t}
            </span>
          </div>
        ))}
      </div>
    </Frame>
  );
}

/* ── Marketplace / RFQ ───────────────────────────────────────────────────── */
export function RfqFrame() {
  return (
    <Frame label="A requirement with quantity, budget and delivery city, and quotations arriving">
      <div className="rounded-xl border border-market/25 bg-market/[0.06] p-3">
        <div className="flex items-center gap-1.5">
          <FileText className="size-3.5 text-market" />
          <span className="text-[9.5px] font-extrabold tracking-[0.1em] text-market uppercase">
            Requirement
          </span>
          <span className="ml-auto rounded-full bg-community/12 px-2 py-0.5 text-[9px] font-bold text-community">
            Open
          </span>
        </div>
        <p className="mt-2 text-[12px] font-bold text-ink">Bulk uniform stitching contract</p>
        <div className="mt-2.5 grid grid-cols-3 gap-1.5">
          {[
            ["Quantity", "360 sets"],
            ["Budget", "₹6,65,000"],
            ["Deliver to", "Vijayawada"],
          ].map(([k, v]) => (
            <div key={k} className="rounded-lg border border-line bg-card p-1.5">
              <p className="text-[8.5px] tracking-wide text-ink-3 uppercase">{k}</p>
              <p className="mt-0.5 text-[10.5px] font-bold text-ink">{v}</p>
            </div>
          ))}
        </div>
      </div>
      <div className="mt-2 space-y-1.5">
        {[
          ["Quotation Q-1042", "₹6,10,000 · 12 days"],
          ["Quotation Q-1043", "₹5,94,500 · 15 days"],
        ].map(([a, b]) => (
          <div key={a} className="flex items-center gap-2 rounded-lg border border-line bg-card-2/60 p-2">
            <span className="size-6 shrink-0 rounded-md bg-market/12" />
            <span className="min-w-0 flex-1">
              <span className="block truncate text-[10.5px] font-bold text-ink">{a}</span>
              <span className="block truncate text-[9.5px] text-ink-3">{b}</span>
            </span>
          </div>
        ))}
      </div>
    </Frame>
  );
}

/* ── Communities ─────────────────────────────────────────────────────────── */
export function CommunitiesFrame() {
  const rows = [
    ["Hyderabad", "Telangana · 2 members"],
    ["Alluri Sitharama Raju", "Andhra Pradesh · 1 member"],
    ["Anakapalli", "Andhra Pradesh · 1 member"],
    ["Karimnagar", "Telangana · 4 members"],
  ];
  return (
    <Frame label="District communities across Telangana and Andhra Pradesh">
      <div className="grid grid-cols-2 gap-1.5">
        {rows.map(([n, s]) => (
          <div key={n} className="rounded-xl border border-line bg-card-2/60 p-2.5">
            <div className="flex items-center gap-1.5">
              <span className="flex size-6 items-center justify-center rounded-lg bg-community/12 text-[9px] font-black text-community">
                {n.slice(0, 2).toUpperCase()}
              </span>
              <MapPin className="size-3 text-ink-3" />
            </div>
            <p className="mt-1.5 truncate text-[10.5px] font-bold text-ink">{n}</p>
            <p className="truncate text-[9px] text-ink-3">{s}</p>
          </div>
        ))}
      </div>
    </Frame>
  );
}

/* ── Unik AI ─────────────────────────────────────────────────────────────── */
export function AiFrame() {
  return (
    <Frame label="Unik AI answering a question using the member's own business data">
      <div className="space-y-2">
        <div className="ml-auto w-fit max-w-[80%] rounded-2xl rounded-br-md bg-brand px-3 py-2 text-[10.5px] leading-snug font-medium text-white">
          Which products should I push this quarter?
        </div>
        <div className="flex items-start gap-2">
          <span className="mt-0.5 flex size-6 shrink-0 items-center justify-center rounded-full bg-ai/12 text-ai">
            <Sparkles className="size-3" />
          </span>
          <div className="min-w-0 rounded-2xl rounded-tl-md border border-line bg-card-2/70 px-3 py-2">
            <p className="text-[10.5px] leading-relaxed text-ink-2">
              Your 3 open RFQs are all in packaging, and your median reply time
              is 12 min — faster than most. Push the corrugated range first.
            </p>
            <div className="mt-1.5 flex flex-wrap gap-1">
              {["Your catalogue", "3 open RFQs", "Reply time"].map((c) => (
                <span key={c} className="rounded-full bg-ai/10 px-1.5 py-0.5 text-[8.5px] font-bold text-ai">
                  {c}
                </span>
              ))}
            </div>
          </div>
        </div>
      </div>
    </Frame>
  );
}

/* ── Learning ────────────────────────────────────────────────────────────── */
export function LearningFrame() {
  return (
    <Frame label="Courses on sales, marketing and exports with progress tracking">
      <div className="space-y-2">
        {[
          ["Ultimate Business Mastery", 72],
          ["Exports & documentation", 40],
          ["Selling without discounting", 15],
        ].map(([t, p]) => (
          <div key={t as string} className="rounded-xl border border-line bg-card-2/60 p-2.5">
            <div className="flex items-center gap-2">
              <span className="size-7 shrink-0 rounded-lg bg-learn/12" />
              <p className="min-w-0 flex-1 truncate text-[10.5px] font-bold text-ink">{t}</p>
              <span className="text-[9.5px] font-bold text-ink-3">{p}%</span>
            </div>
            <div className="mt-1.5 h-1 overflow-hidden rounded-full bg-line">
              <div className="h-full rounded-full bg-learn" style={{ width: `${p}%` }} />
            </div>
          </div>
        ))}
      </div>
    </Frame>
  );
}

/* ── Workspace ───────────────────────────────────────────────────────────────
   The six real groups, in the real order, with the real item counts. This one
   is close to a literal capture because the whole point of the section is that
   the app has a single index — showing it any other way would undersell it. */
export function WorkspaceFrame() {
  return (
    <Frame label="The workspace index: Connect, Deal, Learn, Grow, Rewards and Account">
      <div className="grid grid-cols-2 gap-2">
        {[
          ["Connect", "Communities · Events", "bg-community/12 text-community"],
          ["Deal", "Profile · Marketplace · Directory", "bg-market/12 text-market"],
          ["Learn", "Courses", "bg-learn/12 text-learn"],
          ["Grow", "Analytics · Unik AI", "bg-ai/12 text-ai"],
          ["Rewards", "Leaderboard · Invite & earn", "bg-events/12 text-events"],
          ["Account", "Billing · Security · Language", "bg-brand/12 text-brand"],
        ].map(([t, items, tint]) => (
          <div key={t} className="rounded-xl border border-line bg-card-2/60 p-2.5">
            <span className={`inline-flex rounded-md px-1.5 py-0.5 text-[9px] font-extrabold tracking-[0.08em] uppercase ${tint}`}>
              {t}
            </span>
            <p className="mt-1.5 text-[9.5px] leading-snug text-ink-3">{items}</p>
          </div>
        ))}
      </div>
    </Frame>
  );
}

/* ── Growth ──────────────────────────────────────────────────────────────────
   A bar series and a rank, because that is what the two screens actually are.
   The bars are hand-set rather than random: they rise, which is the shape a
   business owner is looking for when they open this screen. */
export function GrowthFrame() {
  const bars = [34, 41, 38, 52, 47, 63, 71];
  return (
    <Frame label="Analytics with a 7-day view, and your rank on the leaderboard">
      <div className="rounded-xl border border-line bg-card-2/60 p-2.5">
        <div className="flex items-center justify-between">
          <p className="text-[10px] font-bold text-ink">Profile views</p>
          <span className="rounded-md bg-community/12 px-1.5 py-0.5 text-[9px] font-extrabold text-community">
            7D · +38%
          </span>
        </div>
        <div className="mt-2 flex h-16 items-end gap-1.5" aria-hidden>
          {bars.map((h, i) => (
            <span
              key={i}
              className="flex-1 rounded-t-[3px] bg-brand/70"
              style={{ height: `${h}%` }}
            />
          ))}
        </div>
      </div>
      <div className="mt-2 flex items-center gap-2 rounded-xl border border-line bg-card-2/60 p-2.5">
        <span className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-events/12 text-[11px] font-extrabold text-events">
          #7
        </span>
        <div className="min-w-0 flex-1">
          <p className="text-[10px] font-bold text-ink">District leaderboard</p>
          <p className="mt-0.5 text-[9px] text-ink-3">Up 4 places this week · 1,840 pts</p>
        </div>
        <Star className="size-3.5 shrink-0 text-events" strokeWidth={2.2} />
      </div>
    </Frame>
  );
}

/* ── Mobile ──────────────────────────────────────────────────────────────── */
export function MobileFrame() {
  return (
    <div
      className="lp-phone-shell"
      role="img"
      aria-label="The Unikbiz mobile app showing an MSME social feed"
    >
      <span className="lp-phone-notch" aria-hidden />
      <div className="lp-phone-screen">
        <header className="lp-phone-header">
          <span className="lp-phone-logo">U</span>
          <strong>Unik<span>biz</span></strong>
          <Search />
          <Bell />
        </header>

        <div className="lp-phone-stories">
          {[
            ["You", "Y", "blue"],
            ["Textiles", "AT", "violet"],
            ["Foods", "TF", "green"],
            ["Fab", "RK", "cyan"],
          ].map(([label, initials, tone]) => (
            <span key={label}>
              <i className={`lp-phone-story lp-phone-story-${tone}`}>{initials}</i>
              <small>{label}</small>
            </span>
          ))}
        </div>

        <article className="lp-phone-post">
          <header>
            <span className="lp-phone-biz-avatar">TF</span>
            <span><strong>Tanuja Foods</strong><small>Food processing · Guntur</small></span>
            <BadgeCheck />
          </header>
          <p>New retail partners joined us through the Guntur business community.</p>
          <div className="lp-phone-post-media">
            <span><Users /> District community</span>
            <strong>Local connections.<br />Real business.</strong>
          </div>
          <footer><span><Heart /> 128</span><span><MessageCircle /> 24</span><span>Connect</span></footer>
        </article>

        <div className="lp-phone-community">
          <span><Users /></span>
          <span><strong>Hyderabad MSME Circle</strong><small>38 new posts today</small></span>
          <span>Join</span>
        </div>

        <nav className="lp-phone-nav" aria-hidden>
          <span className="is-active"><Home /><small>Home</small></span>
          <span><Users /><small>Network</small></span>
          <span><MessageCircle /><small>Messages</small></span>
          <span><Sparkles /><small>Unik AI</small></span>
        </nav>
      </div>
    </div>
  );
}
