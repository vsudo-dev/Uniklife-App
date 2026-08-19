/* ---------------------------------------------------------------------------
   The landing page, as data.

   The homepage used to be a hand-written server component: fourteen sections of
   prose compiled into the bundle, so changing a headline meant a developer, a
   commit and a deploy. This file is the same page expressed as an ordered list
   of typed blocks, which is what lets the admin CMS reorder, hide and rewrite it
   without touching code.

   THREE RULES HOLD THIS TOGETHER.

   1. `DEFAULT_LANDING` is the page that ships. It is not sample content — it is
      the exact copy that was in `src/app/page.tsx`, moved here verbatim. If the
      database has nothing saved, or the row is unreadable, the homepage renders
      this and looks identical to the day before the builder existed. The most
      SEO-critical URL on the domain must never depend on a successful query.

   2. Blocks carry CONTENT, never styling. Colour, spacing, typography and the
      3D scroll stay owned by the design system and the `lp-*` CSS. An editor
      chooses what a section says, whether it appears and where it sits; they
      cannot make the page look broken. Where a field names an `accent` or an
      `icon`, it is choosing between slots the design system already defines,
      not inventing one.

   3. `normalizeLayout` is the only way stored JSON becomes a layout. Anything
      saved by an older build, hand-edited, or half-written is repaired against
      the defaults rather than trusted — a missing field renders the shipped
      value and an unknown block type is dropped. A landing page that throws on
      a malformed row is a blank homepage.

   This module is imported by both the server page and the client admin, so it
   stays pure data: no React, no icons, no Supabase.
--------------------------------------------------------------------------- */

/* ------------------------------- primitives ------------------------------- */

export type CtaLink = { label: string; href: string };
export type NavLink = { label: string; href: string };

/**
 * The six card accents the landing CSS defines (`lp-why-card-blue` and friends).
 * Not a colour picker — a choice between slots that are already designed.
 */
export const ACCENTS = ["blue", "green", "violet", "amber", "cyan", "rose"] as const;
export type Accent = (typeof ACCENTS)[number];

/**
 * The icons a block may use, by name.
 *
 * A closed set on purpose: the renderer maps these to `lucide-react` components,
 * and an open string would let a saved layout name an icon that does not exist —
 * which is a crash on the homepage, discovered by visitors.
 */
export const ICONS = [
  "handshake",
  "users",
  "graduation",
  "shield",
  "store",
  "smartphone",
  "building",
  "message",
  "badge",
  "calendar",
  "sparkles",
  "trending",
  "grid",
  "pin",
] as const;
export type IconName = (typeof ICONS)[number];

/**
 * The seven product sections, each with an illustration component that is real
 * UI rather than a stock graphic. The preset picks the icon, the tint and the
 * frame together, because those three are one design decision and splitting
 * them would let an editor pair the marketplace frame with the learning colour.
 */
export const FEATURE_PRESETS = [
  "directory",
  "marketplace",
  "communities",
  "unik-ai",
  "learning",
  "workspace",
  "growth",
] as const;
export type FeaturePreset = (typeof FEATURE_PRESETS)[number];

/* --------------------------------- blocks --------------------------------- */

export type LandingBlockType =
  | "hero"
  | "why"
  | "dealFlow"
  | "trustLadder"
  | "networkFlow"
  | "districts"
  | "stats"
  | "editorial"
  | "ownerNeeds"
  | "feature"
  | "supportTrio"
  | "mobile"
  | "pricingTeaser"
  | "closing"
  | "footerNav";

export type HeroContent = {
  kicker: string;
  /** Newlines break the line; `*text*` sets it in the display italic. */
  title: string;
  body: string;
  primary: CtaLink;
  secondary: CtaLink;
  navLinks: NavLink[];
  signIn: CtaLink;
  join: CtaLink;
  /** Three highlights under the buttons. Icons are fixed by position. */
  signals: string[];
  scrollCue: string;
  rail: { title: string; body: string }[];
  photoAlt: string;
  photoCaption: string;
};

export type WhyContent = {
  eyebrow: string;
  title: string;
  subhead: string;
  cards: {
    number: string;
    emoji: string;
    icon: IconName;
    accent: Accent;
    heading: string;
    body: string;
  }[];
  closing: string;
  link: CtaLink;
};

export type DealFlowContent = {
  kicker: string;
  title: string;
  body: string;
  lanes: { role: "buyer" | "supplier"; title: string; body: string; points: string[] }[];
  stages: { label: string; note: string }[];
  footnote: string;
  cta: CtaLink;
};

export type TrustLadderContent = {
  kicker: string;
  title: string;
  body: string;
  promise: string;
  levels: { number: string; label: string }[];
  proofs: { title: string; body: string }[];
};

export type NetworkFlowContent = {
  kicker: string;
  title: string;
  body: string;
  steps: { number: string; title: string; body: string }[];
  link: CtaLink;
};

/** The district marquee is a graphic and a fact at once — it has no copy. */
export type DistrictsContent = Record<string, never>;

export type StatsContent = {
  items: { value: string; label: string }[];
};

export type EditorialContent = {
  kicker: string;
  title: string;
  body: string;
  tag: string;
  metrics: { value: string; label: string }[];
  photoAlt: string;
};

export type OwnerNeedsContent = {
  overline: string;
  /** `*text*` sets the emphasised half of the display heading. */
  title: string;
  body: string;
  cards: {
    number: string;
    icon: IconName;
    accent: Accent;
    label: string;
    title: string;
    body: string;
    signal: string;
  }[];
  closing: string;
  cta: CtaLink;
};

export type FeatureContent = {
  preset: FeaturePreset;
  eyebrow: string;
  title: string;
  body: string;
  bullets: string[];
  cta: CtaLink;
  /** Flip the frame to the left on wide screens, so the page alternates. */
  mirrored: boolean;
  /** The spec sheet: bullets sell, this proves. */
  detail: { h: string; p: string }[];
};

export type SupportTrioContent = {
  overline: string;
  title: string;
  body: string;
  cards: {
    icon: IconName;
    accent: Accent;
    title: string;
    body: string;
    points: string[];
    href: string;
  }[];
};

export type MobileContent = {
  kicker: string;
  title: string;
  body: string;
  benefits: { number: string; title: string; body: string }[];
  badgesLabel: string;
  floatCommunity: string;
  floatMessageTitle: string;
  floatMessageBody: string;
  floatAi: string;
};

export type PricingTeaserContent = {
  kicker: string;
  title: string;
  body: string;
  freeNote: string;
  refundNote: string;
  deleteNote: string;
  cta: CtaLink;
};

export type ClosingContent = {
  overline: string;
  title: string;
  body: string;
  primary: CtaLink;
  secondary: CtaLink;
};

export type FooterNavContent = {
  links: NavLink[];
};

export type LandingBlock =
  | { id: string; type: "hero"; hidden?: boolean; content: HeroContent }
  | { id: string; type: "why"; hidden?: boolean; content: WhyContent }
  | { id: string; type: "dealFlow"; hidden?: boolean; content: DealFlowContent }
  | { id: string; type: "trustLadder"; hidden?: boolean; content: TrustLadderContent }
  | { id: string; type: "networkFlow"; hidden?: boolean; content: NetworkFlowContent }
  | { id: string; type: "districts"; hidden?: boolean; content: DistrictsContent }
  | { id: string; type: "stats"; hidden?: boolean; content: StatsContent }
  | { id: string; type: "editorial"; hidden?: boolean; content: EditorialContent }
  | { id: string; type: "ownerNeeds"; hidden?: boolean; content: OwnerNeedsContent }
  | { id: string; type: "feature"; hidden?: boolean; content: FeatureContent }
  | { id: string; type: "supportTrio"; hidden?: boolean; content: SupportTrioContent }
  | { id: string; type: "mobile"; hidden?: boolean; content: MobileContent }
  | { id: string; type: "pricingTeaser"; hidden?: boolean; content: PricingTeaserContent }
  | { id: string; type: "closing"; hidden?: boolean; content: ClosingContent }
  | { id: string; type: "footerNav"; hidden?: boolean; content: FooterNavContent };

export type LandingLayout = {
  version: 2;
  blocks: LandingBlock[];
};

/* ------------------------------ block catalog ----------------------------- */

/**
 * What the "Add section" palette offers, and what the builder shows per block.
 *
 * `singleton` marks the sections that only make sense once on a page — a second
 * hero or a second footer is not a layout, it is a mistake — so the palette
 * greys them out when one is already placed. Feature blocks are deliberately
 * repeatable: seven of them make up most of the page today.
 */
export const BLOCK_META: Record<
  LandingBlockType,
  { label: string; hint: string; singleton: boolean }
> = {
  hero: {
    label: "Cinematic hero",
    hint: "Full-bleed photo, headline, both calls to action and the top navigation",
    singleton: true,
  },
  why: {
    label: "Why Unikbiz",
    hint: "Six reason cards — the section that answers 'why does this exist'",
    singleton: true,
  },
  dealFlow: {
    label: "How a deal works",
    hint: "Buyer and supplier lanes with the five dated deal stages",
    singleton: true,
  },
  trustLadder: {
    label: "Trust ladder",
    hint: "Seven verification levels and the proof behind every profile",
    singleton: true,
  },
  networkFlow: {
    label: "Network flow",
    hint: "Dark band: discover → connect → collaborate, beside the live network preview",
    singleton: true,
  },
  districts: {
    label: "District marquee",
    hint: "Scrolling district names. A graphic and a fact at once — no copy to edit",
    singleton: true,
  },
  stats: {
    label: "Stat strip",
    hint: "Four short proof points in a row",
    singleton: true,
  },
  editorial: {
    label: "Editorial band",
    hint: "Photograph beside a paragraph, with three metrics underneath",
    singleton: true,
  },
  ownerNeeds: {
    label: "Owner outcomes",
    hint: "Four cards on what owners actually come for, and a closing action",
    singleton: true,
  },
  feature: {
    label: "Feature section",
    hint: "Product section with bullets, a live UI frame and a spec sheet. Add as many as you need",
    singleton: false,
  },
  supportTrio: {
    label: "Support trio",
    hint: "Three linked cards — events, messaging and verification today",
    singleton: true,
  },
  mobile: {
    label: "Mobile showcase",
    hint: "The app pitch, benefit list and store badges",
    singleton: true,
  },
  pricingTeaser: {
    label: "Plans",
    hint: "Free, Pro and Max using the live pricing catalogue",
    singleton: true,
  },
  closing: {
    label: "Closing call to action",
    hint: "The last card on the page: sign up, or see pricing",
    singleton: true,
  },
  footerNav: {
    label: "Footer links",
    hint: "Company links and the copyright line",
    singleton: true,
  },
};

export const FEATURE_PRESET_LABEL: Record<FeaturePreset, string> = {
  directory: "Directory",
  marketplace: "Marketplace",
  communities: "Communities",
  "unik-ai": "Unik AI",
  learning: "Learning",
  workspace: "Workspace",
  growth: "Analytics & standing",
};

/* ------------------------------ text helpers ------------------------------ */

/**
 * Split `*emphasised*` runs out of a heading.
 *
 * The display headings on this page set their final clause in an italic serif —
 * "What business owners *actually come for.*" — which in the old hand-written
 * page was a literal `<em>` in JSX. An editor needs a way to say that in a plain
 * text input, and the one thing that must not happen is letting them type HTML:
 * this text is rendered into the homepage, so a raw `<em>` field is a stored-XSS
 * hole. Asterisks are unambiguous, familiar from every chat app, and cannot
 * express anything but emphasis.
 *
 * Returns alternating plain/emphasised runs, so the renderer never interpolates
 * markup.
 */
export function emphasisParts(text: string): { text: string; em: boolean }[] {
  const out: { text: string; em: boolean }[] = [];
  const re = /\*([^*]+)\*/g;
  let last = 0;
  for (const m of (text || "").matchAll(re)) {
    const at = m.index ?? 0;
    if (at > last) out.push({ text: text.slice(last, at), em: false });
    out.push({ text: m[1], em: true });
    last = at + m[0].length;
  }
  if (last < (text || "").length) out.push({ text: text.slice(last), em: false });
  return out.length ? out : [{ text: text || "", em: false }];
}

/** Lines of a multi-line field, blank ones dropped. Used for hero line breaks. */
export function textLines(text: string): string[] {
  return (text || "").split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
}

/**
 * Ids only have to be unique inside one layout, and the layout is edited by one
 * admin at a time, so a counter plus the type is enough. Deliberately not
 * `crypto.randomUUID()`: this runs during render on the server too, and a fresh
 * id each render would defeat React's reconciliation on the block list.
 */
let idSeq = 0;
export function blockId(type: LandingBlockType): string {
  idSeq += 1;
  return `${type}-${idSeq}`;
}

/* -------------------------------- defaults -------------------------------- */

/**
 * The content that shipped, field by field.
 *
 * Kept as a function rather than a frozen constant because the builder hands
 * these objects to React state and mutates them; sharing one instance would let
 * an unsaved edit in the admin leak into the fallback the public page renders in
 * the same process.
 */
export function defaultContent(type: "hero"): HeroContent;
export function defaultContent(type: "why"): WhyContent;
export function defaultContent(type: "dealFlow"): DealFlowContent;
export function defaultContent(type: "trustLadder"): TrustLadderContent;
export function defaultContent(type: "networkFlow"): NetworkFlowContent;
export function defaultContent(type: "districts"): DistrictsContent;
export function defaultContent(type: "stats"): StatsContent;
export function defaultContent(type: "editorial"): EditorialContent;
export function defaultContent(type: "ownerNeeds"): OwnerNeedsContent;
export function defaultContent(type: "feature", preset?: FeaturePreset): FeatureContent;
export function defaultContent(type: "supportTrio"): SupportTrioContent;
export function defaultContent(type: "mobile"): MobileContent;
export function defaultContent(type: "pricingTeaser"): PricingTeaserContent;
export function defaultContent(type: "closing"): ClosingContent;
export function defaultContent(type: "footerNav"): FooterNavContent;
export function defaultContent(type: LandingBlockType, preset?: FeaturePreset): unknown;
export function defaultContent(type: LandingBlockType, preset?: FeaturePreset): unknown {
  switch (type) {
    case "hero":
      return {
        kicker: "India's business operating system for MSMEs",
        title: "Post what you need.\nGet real quotes.\n*Run business better.*",
        body: "Build a verified business profile, post live requirements, compare quotations, manage leads and grow through district clubs — with Unik AI working from your own catalogue and activity.",
        primary: { label: "Start free", href: "/signup" },
        secondary: { label: "See how it works", href: "#deal-flow" },
        navLinks: [
          { label: "How it works", href: "#deal-flow" },
          { label: "Marketplace", href: "#marketplace" },
          { label: "Trust", href: "#trust" },
          { label: "Pricing", href: "/pricing" },
          { label: "About", href: "/about" },
        ],
        signIn: { label: "Sign in", href: "/login" },
        join: { label: "Start free", href: "/signup" },
        signals: [
          "Free plan, no card",
          "GST-verified profiles",
          "English · తెలుగు · हिन्दी",
        ],
        scrollCue: "See how a deal works",
        rail: [
          { title: "Post one requirement", body: "Item, quantity, city and closing date" },
          { title: "Compare real quotations", body: "Price, MOQ and lead time together" },
          { title: "Track every deal", body: "From decision through delivery" },
        ],
        photoAlt:
          "Indian MSME owners reviewing a machined component and a phone together in a modern workshop",
        photoCaption: "Built around real business work",
      } satisfies HeroContent;

    case "why":
      return {
        eyebrow: "Why we built Unikbiz",
        title: "Running a business here is lonelier than it should be.",
        subhead: "Six things we kept hearing from owners. Each one became part of the product.",
        cards: [
          {
            number: "01",
            emoji: "🤝",
            icon: "handshake",
            accent: "blue",
            heading: "Your next order shouldn't depend on who you already know.",
            body: "Most of us survive on the same four or five buyers. One of them slows down and the whole month is gone. Unikbiz puts your business in front of people posting real requirements today — with a quantity, a budget and a closing date.",
          },
          {
            number: "02",
            emoji: "🧭",
            icon: "users",
            accent: "green",
            heading: "A room full of people who understand your business.",
            body: "Not strangers. Owners from your district and your trade, who know exactly what a delayed payment does to a Friday evening. Introductions here arrive with context — the communities you share, the people you both already know.",
          },
          {
            number: "03",
            emoji: "🎓",
            icon: "graduation",
            accent: "violet",
            heading: "Nobody ever sat us down and taught us this.",
            body: "Most of us learned the business from our father, or from mistakes that cost real money. Short, practical lessons on pricing without discounting, GST, exports and hiring — made for an owner who can find twenty minutes, not twenty hours.",
          },
          {
            number: "04",
            emoji: "🛡️",
            icon: "shield",
            accent: "amber",
            heading: "You have been cheated before. So have we.",
            body: "A fake order. A cheque that bounced. A buyer who stopped answering the day after delivery. Every profile here carries GST verification, business hours, reviews and a trust score built from real behaviour — so you know who you are dealing with before you load the truck.",
          },
          {
            number: "05",
            emoji: "✨",
            icon: "store",
            accent: "cyan",
            heading: "Fifteen years of work deserves more than a WhatsApp status.",
            body: "You built something. Show it. Post the new machine, the finished order, the first export consignment — to an audience that is actually looking for what you make, not scrolling past it.",
          },
          {
            number: "06",
            emoji: "📱",
            icon: "smartphone",
            accent: "rose",
            heading: "Social media grew up without us.",
            body: "Filters, reels, dance trends — all of it built for somebody else's life. We wanted a feed where a 48-year-old fabricator in Nizamabad feels completely at home posting a photograph of a finished job. This one is ours.",
          },
        ],
        closing: "Every one of these came from a conversation, not a whiteboard.",
        link: { label: "Read why we started", href: "/about" },
      } satisfies WhyContent;

    case "dealFlow":
      return {
        kicker: "From requirement to delivery",
        title: "One post can become a real deal.",
        body: "The buyer writes the need once. Matching suppliers see it, respond with quotations and move through one shared roadmap.",
        lanes: [
          {
            role: "buyer",
            title: "If you are buying",
            body: "Post the item, quantity, city, budget and closing date. Compare responses without rebuilding the same brief in five chats.",
            points: ["Reach catalogue-matched suppliers", "Compare price, MOQ and lead time", "Accept one quotation and track delivery"],
          },
          {
            role: "supplier",
            title: "If you are supplying",
            body: "See requirements that fit your catalogue, send a structured quote and revise it while the requirement is open.",
            points: ["See why each requirement matched", "Quote or revise in a few steps", "Build reviews from completed business"],
          },
        ],
        stages: [
          { label: "Posted", note: "The requirement is live" },
          { label: "Quoted", note: "Suppliers have responded" },
          { label: "Decided", note: "A quotation is accepted" },
          { label: "Started", note: "The work is underway" },
          { label: "Completed", note: "Delivery is confirmed" },
        ],
        footnote: "Every stage carries the real date it happened. A stage that has not happened stays empty — we never fill in a plausible date.",
        cta: { label: "Post your first requirement", href: "/signup" },
      } satisfies DealFlowContent;

    case "trustLadder":
      return {
        kicker: "Trust you can inspect",
        title: "A badge is not bought. It is earned.",
        body: "Each profile climbs a visible verification ladder and carries a 0–100 trust score built from identity, business proof and behaviour.",
        promise: "A paid plan does not raise your trust score.",
        levels: [
          { number: "0", label: "Unverified" },
          { number: "1", label: "Email verified" },
          { number: "2", label: "Phone verified" },
          { number: "3", label: "Identity verified" },
          { number: "4", label: "Business verified" },
          { number: "5", label: "Premium verified" },
          { number: "6", label: "Enterprise verified" },
        ],
        proofs: [
          { title: "GST is checked", body: "GST verification is the largest single trust award: 30 points." },
          { title: "Reviews follow real work", body: "Counterparties can review after a completed deal, not from an anonymous landing page." },
          { title: "You can see the signals", body: "Business hours, certifications, report options and verification state are visible before the first call." },
        ],
      } satisfies TrustLadderContent;

    case "networkFlow":
      return {
        kicker: "Built for business relationships",
        title: "Your next opportunity starts with the right connection.",
        body: "Discover verified MSMEs by district and trade, follow what they are building, then move from a useful conversation to real collaboration.",
        steps: [
          { number: "01", title: "Discover", body: "Find the right owners, businesses and communities." },
          { number: "02", title: "Connect", body: "Follow updates and start a direct conversation." },
          { number: "03", title: "Collaborate", body: "Turn trusted relationships into real business." },
        ],
        link: { label: "Browse the business network", href: "/directory" },
      } satisfies NetworkFlowContent;

    case "districts":
      return {} satisfies DistrictsContent;

    case "stats":
      return {
        items: [
          { value: "5", label: "Dated stages in every deal" },
          { value: "7", label: "Verification levels" },
          { value: "12", label: "Content languages" },
          { value: "250", label: "Catalogue items on Max" },
        ],
      } satisfies StatsContent;

    case "editorial":
      return {
        kicker: "One network, many kinds of business",
        title: "Different trades. Shared ambition.",
        body: "Textile traders, food makers, fabricators, service firms and distributors all grow through people they can trust. Unikbiz makes those local business relationships visible, searchable and easy to continue online.",
        tag: "Made for India's MSMEs",
        metrics: [
          { value: "26", label: "AP districts" },
          { value: "33", label: "Telangana districts" },
          { value: "2", label: "languages throughout" },
        ],
        photoAlt:
          "Indian MSME owners from different trades networking at a district business community session",
      } satisfies EditorialContent;

    case "ownerNeeds":
      return {
        overline: "Built around real outcomes",
        title: "What business owners *actually come for.*",
        body: "Not vanity connections. Unikbiz is designed around the four things that make a business network worth opening every day.",
        cards: [
          {
            number: "01",
            icon: "users",
            accent: "blue",
            label: "Get found",
            title: "Show up when a buyer is looking.",
            body: "Your Directory profile puts products, proof, location and live business hours in one searchable place.",
            signal: "Delivered by the Business Directory",
          },
          {
            number: "02",
            icon: "building",
            accent: "green",
            label: "Get quotations",
            title: "Post once. Let relevant suppliers respond.",
            body: "A structured requirement reaches catalogue-matched suppliers so you can compare real quotations in one place.",
            signal: "Delivered by Requirements",
          },
          {
            number: "03",
            icon: "message",
            accent: "violet",
            label: "Keep every lead",
            title: "Stop losing enquiries inside chat history.",
            body: "The Workspace Inbox and CRM keep the buyer, enquiry, next action and deal context together.",
            signal: "Delivered by Workspace",
          },
          {
            number: "04",
            icon: "badge",
            accent: "cyan",
            label: "Know what works",
            title: "See which activity turns into attention.",
            body: "Analytics connects views, engagement, network growth and traffic sources without hiding the health of the business in one chart.",
            signal: "Delivered by Analytics",
          },
        ],
        closing:
          "**One platform, four outcomes.** Start with a useful Free profile and grow into the operating tools when the work grows.",
        cta: { label: "Start free", href: "/signup" },
      } satisfies OwnerNeedsContent;

    case "feature":
      return defaultFeature(preset ?? "directory");

    case "supportTrio":
      return {
        overline: "Always-on infrastructure",
        title: "The connection does not stop *at discovery.*",
        body: "Events, conversations and visible trust signals keep every useful introduction moving toward real business.",
        cards: [
          {
            icon: "calendar",
            accent: "amber",
            title: "Events",
            body: "Sourcing meets, networking sessions and trade gatherings — hosted by businesses and by communities.",
            points: [
              "Register in the app; the reminder finds you",
              "Hosted by a business or by a district community",
              "Attendee list, so you know who is worth meeting",
            ],
            href: "/events",
          },
          {
            icon: "message",
            accent: "violet",
            title: "Messaging",
            body: "Talk to a supplier or a buyer directly, with the objects of a deal built into the conversation.",
            points: [
              "Quotations, product cards and invites are messages, not attachments",
              "Real-time delivery and read state on web and app",
              "Agents pinned at the top, alongside people",
            ],
            href: "/explore",
          },
          {
            icon: "shield",
            accent: "green",
            title: "Security & control",
            body: "Know where your account is active, control what people can see and leave cleanly if the platform is not for you.",
            points: [
              "See active sessions with real device names",
              "Revoke a session and adjust five privacy controls",
              "Delete your account without signing in",
            ],
            href: "/delete-account",
          },
        ],
      } satisfies SupportTrioContent;

    case "mobile":
      return {
        kicker: "The network in your pocket",
        title: "Your business network. Always within reach.",
        body: "Open a product link from WhatsApp, reply to a requirement from the floor and keep useful work moving when the connection is patchy. The Android app is available today.",
        benefits: [
          { number: "01", title: "Deep links that land correctly", body: "A shared product opens the product, not a generic browser page." },
          { number: "02", title: "Voice notes and camera posting", body: "Capture work from the floor instead of rebuilding it at a desk." },
          { number: "03", title: "Ready for patchy connections", body: "Wi-Fi-only media, low-power mode and offline lessons." },
          { number: "04", title: "Push only when it matters", body: "Matching requirement, accepted quote or a security alert." },
        ],
        badgesLabel: "Get the app",
        floatCommunity: "59 district communities",
        floatMessageTitle: "New connection",
        floatMessageBody: "Ravi replied · now",
        floatAi: "Unik AI is ready",
      } satisfies MobileContent;

    case "pricingTeaser":
      return {
        kicker: "Simple plans, honest limits",
        title: "Start useful. Upgrade when the work grows.",
        body: "Free is a real starting plan, not a trial screen. Pro adds the daily deal tools. Max adds depth for teams handling more catalogue, analysis and learning.",
        freeNote: "Free forever. No credit card.",
        refundNote: "14-day refund on paid plans.",
        deleteNote: "Delete your account any time — including without signing in.",
        cta: { label: "Compare every feature", href: "/pricing" },
      } satisfies PricingTeaserContent;

    case "closing":
      return {
        overline: "Ready when you are",
        title: "Your first useful profile *costs nothing.*",
        body: "Create an account, tell us your trade and district, and start with a Free plan. No credit card. No sales call.",
        primary: { label: "Start free", href: "/signup" },
        secondary: { label: "Browse the directory", href: "/directory" },
      } satisfies ClosingContent;

    case "footerNav":
      return {
        links: [
          // About and Contact lead deliberately. Sitelinks are drawn from what
          // the homepage links to, and these two are the pages Google reads to
          // decide who the brand is.
          { label: "About", href: "/about" },
          { label: "Contact", href: "/contact" },
          { label: "FAQ", href: "/faq" },
          { label: "Terms", href: "/terms" },
          { label: "Privacy", href: "/privacy" },
          { label: "Refunds", href: "/refund" },
          { label: "Legal", href: "/legal" },
          { label: "Delete account", href: "/delete-account" },
        ],
      } satisfies FooterNavContent;
  }
}

/** The seven product sections as they ship, keyed by preset. */
export function defaultFeature(preset: FeaturePreset): FeatureContent {
  switch (preset) {
    case "directory":
      return {
        preset,
        eyebrow: "Directory",
        title: "Find businesses you can check before you call",
        body: "Every profile carries the things you actually want to know before spending a phone call: GST verification status, trade category, city, catalogue and a trust score built from real activity rather than a self-description.",
        bullets: [
          "Switch between List, Map and a personalised For You view",
          "GST-verified badges, so you know who has been checked",
          "Filter by category, district and verification state",
          "Full catalogue, certifications and business hours on the profile",
          "Trust score from real platform behaviour, not a paid tier",
        ],
        cta: { label: "Browse the directory", href: "/directory" },
        mirrored: false,
        detail: [
          {
            h: "List, Map and For You",
            p: "Browse a practical list, scan logo pins on the map, or let For You rank businesses against your district, category and activity. Your own listing stays pinned first so you can check exactly what a buyer sees.",
          },
          {
            h: "Open the route where you already navigate",
            p: "A location can open in Google Maps, Apple Maps or Waze. Discovery ends with a useful next action instead of a coordinate copied into another app.",
          },
          {
            h: "GST verification",
            p: "A business submits its GSTIN and the profile carries a verified badge once it clears. Unverified profiles are not hidden — they are simply not badged, so you can tell the difference at a glance instead of assuming.",
          },
          {
            h: "Filters that match how you actually search",
            p: "Narrow by trade category, by district across Andhra Pradesh and Telangana, and by verification state. The three together answer the real question: who near me, in this trade, has been checked.",
          },
          {
            h: "Catalogue on the profile",
            p: "Products sit on the business profile with photographs, specifications and pricing where the seller has published it, so you can judge fit before opening a conversation.",
          },
          {
            h: "Trust score",
            p: "Computed from platform behaviour — profile completeness, verification, response rate, activity and reviews. It cannot be bought, and upgrading a plan does not move it.",
          },
          {
            h: "Business hours and location",
            p: "Opening hours by day, address and district, so a call at 8pm or a drive to the wrong city is avoidable.",
          },
          {
            h: "Certifications and reviews",
            p: "ISO and trade certifications listed on the profile, alongside reviews left by businesses that have actually dealt with them.",
          },
        ],
      };

    case "marketplace":
      return {
        preset,
        eyebrow: "Marketplace",
        title: "Post what you need. Compare what comes back.",
        body: "A requirement goes out with quantity, budget, delivery city and a closing date. Suppliers send structured quotations rather than a WhatsApp forward, and you compare them side by side before awarding the work.",
        bullets: [
          "Requirements reach the whole network and your district first",
          "Quotations arrive with price, lead time and terms in one shape",
          "Award one and the rest decline automatically, with a reason",
          "Edit or withdraw your own requirement while it is still open",
          "Track every deal from awarded through to delivered",
        ],
        cta: { label: "See open requirements", href: "/marketplace" },
        mirrored: true,
        detail: [
          {
            h: "Products, Suppliers and Requirements",
            p: "Three purpose-built tabs keep browsing a product, finding a supplier and answering a live need distinct. Voice search works across them when typing on the move is slower.",
          },
          {
            h: "Ask AI understands the intent",
            p: "Describe what you are trying to source in a sentence. Ask AI turns that intent into useful marketplace filters without inventing product availability.",
          },
          {
            h: "Compare beyond the price",
            p: "The comparison bar keeps unit price, MOQ and lead time together, because the cheapest unit is not the cheapest order when the minimum or delivery date does not fit.",
          },
          {
            h: "What a requirement carries",
            p: "Title and description, quantity, budget, delivery city and a closing date. The closing date matters more than it looks — it is what turns an open-ended enquiry into something suppliers will actually prioritise.",
          },
          {
            h: "Quotations arrive in one shape",
            p: "Price, lead time, terms and notes, in the same fields every time. That is what makes side-by-side comparison possible; a folder of PDFs and WhatsApp forwards is not comparable, only readable.",
          },
          {
            h: "Awarding closes the loop",
            p: "You award one quotation. The others are declined automatically with a reason, so nobody is left waiting on a reply that was never coming — which is the single most common complaint about how sourcing works today.",
          },
          {
            h: "Edit or withdraw your own requirement",
            p: "A requirement that is still open can be corrected or taken down. Withdrawn requirements stop accepting quotations immediately and disappear from the marketplace, rather than sitting there collecting replies you will never read.",
          },
          {
            h: "Revise or withdraw your own quotation",
            p: "Priced too high, or the lead time changed? Revise the quotation while the requirement is open, or withdraw it. Both sides of the deal can correct themselves.",
          },
          {
            h: "Your district first, then the network",
            p: "Requirements reach the whole platform, with businesses in your district surfaced first — local supply is usually cheaper to ship and easier to chase.",
          },
          {
            h: "Deal tracking after the award",
            p: "An awarded requirement keeps its state through to delivered, so the marketplace is a record of what you bought and from whom rather than only a place to ask.",
          },
          {
            h: "Everything manageable from the workspace",
            p: "Your requirements and your quotations are listed in one place with their current state, so nothing is only findable by scrolling back through a feed.",
          },
        ],
      };

    case "communities":
      return {
        preset,
        eyebrow: "Communities",
        title: "The people near you, not just the people online",
        body: "Communities are organised by district and by trade across Andhra Pradesh and Telangana — all 26 AP districts and all 33 in Telangana — so the businesses you meet are ones you can actually visit.",
        bullets: [
          "Every district in both states, plus trade-specific groups",
          "One official district club instead of scattered duplicate groups",
          "Group chat, discussions and community-hosted events",
          "See how many communities you share with someone before connecting",
          "Member directories with roles and businesses",
        ],
        cta: { label: "Find your district", href: "/communities" },
        mirrored: false,
        detail: [
          {
            h: "Official clubs and approval-required clubs",
            p: "Official district clubs give the area one shared home. Private or focused clubs can require approval, so open local discovery and controlled membership both have a clear place.",
          },
          {
            h: "Every district in both states",
            p: "All 26 districts of Andhra Pradesh and all 33 of Telangana have a community, whether or not anyone has joined yet. A district is not created once it is popular — it is there waiting for the first member.",
          },
          {
            h: "Trade communities alongside places",
            p: "Textiles, construction, food processing, electronics and the rest. Most businesses belong to one district and one or two trades, which is exactly the overlap that produces introductions.",
          },
          {
            h: "Group chat and discussions",
            p: "A running conversation per community, and threaded discussions for the questions that deserve to stay findable rather than scroll away.",
          },
          {
            h: "Community-hosted events",
            p: "A community can host a sourcing meet or a networking session, with registration and reminders handled in the app rather than in a spreadsheet.",
          },
          {
            h: "Shared communities on every profile",
            p: "Before you connect with someone you can see how many communities you already share. It is a small number that does a lot of work: it is the difference between a cold approach and a warm one.",
          },
          {
            h: "Member directories",
            p: "Who is in the community, what they do, and which business they belong to — browsable, so the community is a list of people and not only a chat window.",
          },
        ],
      };

    case "unik-ai":
      return {
        preset,
        eyebrow: "Unik AI",
        title: "A copilot that has actually read your business",
        body: "Unik AI answers from a live snapshot of your own account — your catalogue, your open requirements, your quotations, your network and your reply speed — so it quotes your real numbers instead of inventing plausible ones.",
        bullets: [
          "Grounded in your data; it says what is missing rather than guessing",
          "Six modules, four named agents and reference cards back to the real object",
          "Search the platform: businesses, products, RFQs, events, courses",
          "Answers in English, Telugu, or the mix you write in",
          "Named agents you can talk to, pinned in your messages",
          "Thirty days of history you can reopen, rename or delete",
        ],
        cta: { label: "See what it can do", href: "/explore" },
        mirrored: true,
        detail: [
          {
            h: "Six modules and four named agents",
            p: "Different jobs use different tools rather than one generic prompt box. Named agents stay available in messages so a useful line of work can continue over time.",
          },
          {
            h: "Reference cards open the source",
            p: "When an answer mentions a requirement, product, business, event or course, the reference card links back to that real object. Numbers are computed from account data, never generated as prose.",
          },
          {
            h: "Grounded in your own account",
            p: "Every answer is built against a live snapshot of your business — catalogue, open requirements, quotations sent and received, connections, reply speed. It quotes your real numbers because it is reading them, not estimating them.",
          },
          {
            h: "It tells you what it does not know",
            p: "Where your data is thin, it says so and points at the gap instead of filling it with something plausible. A confident wrong number about your own business is worse than no number.",
          },
          {
            h: "Search across the whole platform",
            p: "Businesses, products, open requirements, events and courses — ask in a sentence rather than working three sets of filters.",
          },
          {
            h: "English, Telugu, or the mix you write in",
            p: "Including the mix — most business conversation in these two states is neither language purely, and it answers in whatever you used.",
          },
          {
            h: "Named agents, pinned in messages",
            p: "Agents sit at the top of your message list like a contact. You open a thread, it remembers the conversation, and it types while it thinks — the same shape as talking to a person, because that is the only interface everybody already knows.",
          },
          {
            h: "Streaming answers",
            p: "Text arrives as it is generated rather than after a blank wait, on the web and in the app both.",
          },
          {
            h: "Thirty days of history",
            p: "Threads are kept for thirty days and can be reopened, renamed or deleted. Deleted means deleted, not hidden.",
          },
        ],
      };

    case "learning":
      return {
        preset,
        eyebrow: "Learning",
        title: "Courses for owners, not for students",
        body: "Practical material on generating leads, closing without discounting, building a team that runs without you, and handling exports — taught through real SME examples rather than theory.",
        bullets: [
          "Structured courses with modules, lessons and progress tracking",
          "Built around Indian SME realities: GST, exports, local sourcing",
          "Learn on the web or in the Android app, progress stays in sync",
          "Floating mini-player, offline auto-download and completion certificates",
        ],
        cta: { label: "Browse courses", href: "/learning" },
        mirrored: false,
        detail: [
          {
            h: "Keep learning while you move",
            p: "A floating mini-player keeps the lesson alive while you browse, and eligible lessons can auto-download for offline playback on unreliable connections.",
          },
          {
            h: "Completion has a record",
            p: "Certificates turn completed structured learning into something the owner can keep, share and connect to their standing on the platform.",
          },
          {
            h: "Structured, not a video dump",
            p: "Each course is built from modules and lessons in an order that assumes you will be interrupted — progress is saved per lesson, so picking it back up on a Tuesday evening does not mean finding your place again.",
          },
          {
            h: "Written for Indian SME reality",
            p: "GST, export documentation, local sourcing, working capital and family-run team structures. The material assumes the constraints you actually operate under.",
          },
          {
            h: "Progress follows you across devices",
            p: "Start a lesson on the web at the office, finish it on the phone. Progress lives on your account, not in the browser you happened to use.",
          },
          {
            h: "Learning counts toward standing",
            p: "Completing courses feeds the same reputation that community and marketplace activity does, so time spent learning is visible rather than private.",
          },
        ],
      };

    case "workspace":
      return {
        preset,
        eyebrow: "Workspace",
        title: "Your back office, without another spreadsheet",
        body: "Dashboard, catalogue, enquiries, CRM and the documents every buyer asks for live together inside each business workspace — separate from the social feed, but connected to every lead it creates.",
        bullets: [
          "Dashboard for the business you are operating now",
          "Catalogue, Inbox and CRM on the same customer trail",
          "Requirements and quotations with their live state",
          "PIN-locked Locker for the six PDFs buyers keep asking for",
        ],
        cta: { label: "See the workspace", href: "/workspace" },
        mirrored: false,
        detail: [
          { h: "Dashboard", p: "The current business, its activity and the work needing attention in one operational view." },
          {
            h: "Catalogue",
            p: "Products, photos, specifications and prices stay attached to the business that sells them, ready to share into a conversation or quotation.",
          },
          {
            h: "Inbox and CRM",
            p: "Enquiries arrive with the buyer and originating object intact. Move the relationship forward without losing the context that made them write.",
          },
          {
            h: "Requirements and quotations",
            p: "Buying and supplying activity stays listed by its real stage instead of disappearing into a chat thread after the first reply.",
          },
          {
            h: "The Locker",
            p: "Store registrations, certificates and recurring buyer documents behind a PIN that is enforced in the database, not only by a hidden screen in the browser.",
          },
        ],
      };

    case "growth":
      return {
        preset,
        eyebrow: "Analytics & standing",
        title: "Numbers on your own business, not vanity counts",
        body: "Views, engagement, network growth and where the traffic came from — over any window from today to ninety days, exportable, with a plain-language health reading rather than only a chart.",
        bullets: [
          "Windows from today to 90 days, on every metric",
          "Traffic, content, network and insights, each on its own tab",
          "Export the live numbers to CSV whenever you want them",
          "Leaderboard standing built from real activity, never purchased",
        ],
        cta: { label: "See what gets measured", href: "/analytics" },
        mirrored: true,
        detail: [
          {
            h: "Five time windows",
            p: "Today, 7, 14, 30 and 90 days. The same metric across two windows is usually more useful than any single number, which is why switching is one tap and not a settings screen.",
          },
          {
            h: "Views, split by what was viewed",
            p: "Profile views, post views, product views and business views counted separately. A spike in product views and a spike in profile views mean different things and deserve different responses.",
          },
          {
            h: "Engagement per view",
            p: "Engagement is measured against the attention each item received, not rewarded simply for accumulating more total views. That makes two posts from differently sized audiences comparable.",
          },
          {
            h: "Traffic, content, network, insights",
            p: "Four tabs beyond the overview: where people came from, which posts and products earned attention, how the network grew, and notes on what changed.",
          },
          {
            h: "CSV export",
            p: "Every live metric, exported as you see it. Your numbers should not be trapped in someone else's dashboard.",
          },
          {
            h: "Reputation from six kinds of activity",
            p: "Posts, community participation, marketplace dealing, directory presence, learning and events all feed points. Because it draws from six sources, no single activity can be farmed into a rank.",
          },
          {
            h: "Invite & earn",
            p: "Invite business owners and track signups, activations, and cash and gift rewards, with an invite leaderboard of its own. Activations, not signups, are what count — an invited account that never trades earns nothing.",
          },
          {
            h: "Cloud data only",
            p: "Nothing on this screen is seeded, sampled or demonstrative. If a number is zero it is because it is zero.",
          },
        ],
      };
  }
}

/** A new block, ready to drop into the list. */
export function newBlock(type: LandingBlockType, preset?: FeaturePreset): LandingBlock {
  return {
    id: blockId(type),
    type,
    content: defaultContent(type, preset),
  } as LandingBlock;
}

/** The page exactly as it shipped, in order. */
export function defaultLanding(): LandingLayout {
  const features: FeaturePreset[] = [
    "marketplace",
    "directory",
    "workspace",
    "communities",
    "unik-ai",
    "learning",
    "growth",
  ];
  return {
    version: 2,
    blocks: [
      newBlock("hero"),
      newBlock("why"),
      newBlock("dealFlow"),
      newBlock("trustLadder"),
      newBlock("districts"),
      newBlock("stats"),
      newBlock("editorial"),
      newBlock("ownerNeeds"),
      ...features.map((p) => newBlock("feature", p)),
      newBlock("supportTrio"),
      newBlock("mobile"),
      newBlock("pricingTeaser"),
      newBlock("closing"),
      newBlock("footerNav"),
    ],
  };
}

/* ------------------------------ normalisation ----------------------------- */

const str = (v: unknown, fb: string): string => (typeof v === "string" ? v : fb);
const bool = (v: unknown, fb: boolean): boolean => (typeof v === "boolean" ? v : fb);
const rec = (v: unknown): Record<string, unknown> =>
  v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : {};

/** Strings only, blanks dropped. Falls back whole rather than to a partial list. */
function strList(v: unknown, fb: string[]): string[] {
  if (!Array.isArray(v)) return fb;
  const out = v.filter((x): x is string => typeof x === "string").map((s) => s.trim()).filter(Boolean);
  return out;
}

/**
 * Map a saved array of objects through a per-item repair, falling back to the
 * shipped list when the saved value is not an array at all.
 *
 * An EMPTY saved array is honoured — "I deleted every bullet" is a legitimate
 * edit and must not silently resurrect the defaults. Only a missing or
 * malformed value falls back.
 */
function itemList<T>(v: unknown, fb: T[], repair: (raw: Record<string, unknown>, i: number) => T): T[] {
  if (!Array.isArray(v)) return fb;
  return v.map((raw, i) => repair(rec(raw), i));
}

const oneOf = <T extends string>(v: unknown, allowed: readonly T[], fb: T): T =>
  typeof v === "string" && (allowed as readonly string[]).includes(v) ? (v as T) : fb;

function link(v: unknown, fb: CtaLink): CtaLink {
  const o = rec(v);
  return { label: str(o.label, fb.label), href: str(o.href, fb.href) };
}

function linkList(v: unknown, fb: NavLink[]): NavLink[] {
  return itemList(v, fb, (o, i) => ({
    label: str(o.label, fb[i]?.label ?? ""),
    href: str(o.href, fb[i]?.href ?? "/"),
  })).filter((l) => l.label && l.href);
}

/** Repair one block's content against the defaults for its type. */
function normalizeContent(type: LandingBlockType, raw: unknown): LandingBlock["content"] {
  const o = rec(raw);

  switch (type) {
    case "hero": {
      const d = defaultContent("hero");
      return {
        kicker: str(o.kicker, d.kicker),
        title: str(o.title, d.title),
        body: str(o.body, d.body),
        primary: link(o.primary, d.primary),
        secondary: link(o.secondary, d.secondary),
        navLinks: linkList(o.navLinks, d.navLinks),
        signIn: link(o.signIn, d.signIn),
        join: link(o.join, d.join),
        signals: strList(o.signals, d.signals),
        scrollCue: str(o.scrollCue, d.scrollCue),
        rail: itemList(o.rail, d.rail, (r, i) => ({
          title: str(r.title, d.rail[i]?.title ?? ""),
          body: str(r.body, d.rail[i]?.body ?? ""),
        })),
        photoAlt: str(o.photoAlt, d.photoAlt),
        photoCaption: str(o.photoCaption, d.photoCaption),
      };
    }

    case "why": {
      const d = defaultContent("why");
      return {
        eyebrow: str(o.eyebrow, d.eyebrow),
        title: str(o.title, d.title),
        subhead: str(o.subhead, d.subhead),
        cards: itemList(o.cards, d.cards, (c, i) => ({
          number: str(c.number, d.cards[i]?.number ?? String(i + 1).padStart(2, "0")),
          emoji: str(c.emoji, d.cards[i]?.emoji ?? "✨"),
          icon: oneOf(c.icon, ICONS, d.cards[i]?.icon ?? "sparkles"),
          accent: oneOf(c.accent, ACCENTS, d.cards[i]?.accent ?? ACCENTS[i % ACCENTS.length]),
          heading: str(c.heading, d.cards[i]?.heading ?? ""),
          body: str(c.body, d.cards[i]?.body ?? ""),
        })),
        closing: str(o.closing, d.closing),
        link: link(o.link, d.link),
      };
    }

    case "dealFlow": {
      const d = defaultContent("dealFlow");
      return {
        kicker: str(o.kicker, d.kicker),
        title: str(o.title, d.title),
        body: str(o.body, d.body),
        lanes: itemList(o.lanes, d.lanes, (lane, i) => ({
          role: oneOf(lane.role, ["buyer", "supplier"] as const, d.lanes[i]?.role ?? "buyer"),
          title: str(lane.title, d.lanes[i]?.title ?? ""),
          body: str(lane.body, d.lanes[i]?.body ?? ""),
          points: strList(lane.points, d.lanes[i]?.points ?? []),
        })),
        stages: itemList(o.stages, d.stages, (stage, i) => ({
          label: str(stage.label, d.stages[i]?.label ?? ""),
          note: str(stage.note, d.stages[i]?.note ?? ""),
        })),
        footnote: str(o.footnote, d.footnote),
        cta: link(o.cta, d.cta),
      };
    }

    case "trustLadder": {
      const d = defaultContent("trustLadder");
      return {
        kicker: str(o.kicker, d.kicker),
        title: str(o.title, d.title),
        body: str(o.body, d.body),
        promise: str(o.promise, d.promise),
        levels: itemList(o.levels, d.levels, (level, i) => ({
          number: str(level.number, d.levels[i]?.number ?? String(i)),
          label: str(level.label, d.levels[i]?.label ?? ""),
        })),
        proofs: itemList(o.proofs, d.proofs, (proof, i) => ({
          title: str(proof.title, d.proofs[i]?.title ?? ""),
          body: str(proof.body, d.proofs[i]?.body ?? ""),
        })),
      };
    }

    case "networkFlow": {
      const d = defaultContent("networkFlow");
      return {
        kicker: str(o.kicker, d.kicker),
        title: str(o.title, d.title),
        body: str(o.body, d.body),
        steps: itemList(o.steps, d.steps, (s, i) => ({
          number: str(s.number, d.steps[i]?.number ?? String(i + 1).padStart(2, "0")),
          title: str(s.title, d.steps[i]?.title ?? ""),
          body: str(s.body, d.steps[i]?.body ?? ""),
        })),
        link: link(o.link, d.link),
      };
    }

    case "districts":
      return {};

    case "stats": {
      const d = defaultContent("stats");
      return {
        items: itemList(o.items, d.items, (s, i) => ({
          value: str(s.value, d.items[i]?.value ?? ""),
          label: str(s.label, d.items[i]?.label ?? ""),
        })),
      };
    }

    case "editorial": {
      const d = defaultContent("editorial");
      return {
        kicker: str(o.kicker, d.kicker),
        title: str(o.title, d.title),
        body: str(o.body, d.body),
        tag: str(o.tag, d.tag),
        metrics: itemList(o.metrics, d.metrics, (m, i) => ({
          value: str(m.value, d.metrics[i]?.value ?? ""),
          label: str(m.label, d.metrics[i]?.label ?? ""),
        })),
        photoAlt: str(o.photoAlt, d.photoAlt),
      };
    }

    case "ownerNeeds": {
      const d = defaultContent("ownerNeeds");
      return {
        overline: str(o.overline, d.overline),
        title: str(o.title, d.title),
        body: str(o.body, d.body),
        cards: itemList(o.cards, d.cards, (c, i) => ({
          number: str(c.number, d.cards[i]?.number ?? String(i + 1).padStart(2, "0")),
          icon: oneOf(c.icon, ICONS, d.cards[i]?.icon ?? "sparkles"),
          accent: oneOf(c.accent, ACCENTS, d.cards[i]?.accent ?? ACCENTS[i % ACCENTS.length]),
          label: str(c.label, d.cards[i]?.label ?? ""),
          title: str(c.title, d.cards[i]?.title ?? ""),
          body: str(c.body, d.cards[i]?.body ?? ""),
          signal: str(c.signal, d.cards[i]?.signal ?? ""),
        })),
        closing: str(o.closing, d.closing),
        cta: link(o.cta, d.cta),
      };
    }

    case "feature": {
      // The preset is resolved FIRST: it decides which shipped section this
      // block's fields fall back to. Reading it after the fields would fall back
      // to the directory copy for every section.
      const preset = oneOf(o.preset, FEATURE_PRESETS, "directory");
      const d = defaultFeature(preset);
      return {
        preset,
        eyebrow: str(o.eyebrow, d.eyebrow),
        title: str(o.title, d.title),
        body: str(o.body, d.body),
        bullets: strList(o.bullets, d.bullets),
        cta: link(o.cta, d.cta),
        mirrored: bool(o.mirrored, d.mirrored),
        detail: itemList(o.detail, d.detail, (x, i) => ({
          h: str(x.h, d.detail[i]?.h ?? ""),
          p: str(x.p, d.detail[i]?.p ?? ""),
        })),
      };
    }

    case "supportTrio": {
      const d = defaultContent("supportTrio");
      return {
        overline: str(o.overline, d.overline),
        title: str(o.title, d.title),
        body: str(o.body, d.body),
        cards: itemList(o.cards, d.cards, (c, i) => ({
          icon: oneOf(c.icon, ICONS, d.cards[i]?.icon ?? "sparkles"),
          accent: oneOf(c.accent, ACCENTS, d.cards[i]?.accent ?? ACCENTS[i % ACCENTS.length]),
          title: str(c.title, d.cards[i]?.title ?? ""),
          body: str(c.body, d.cards[i]?.body ?? ""),
          points: strList(c.points, d.cards[i]?.points ?? []),
          href: str(c.href, d.cards[i]?.href ?? "/"),
        })),
      };
    }

    case "mobile": {
      const d = defaultContent("mobile");
      return {
        kicker: str(o.kicker, d.kicker),
        title: str(o.title, d.title),
        body: str(o.body, d.body),
        benefits: itemList(o.benefits, d.benefits, (b, i) => ({
          number: str(b.number, d.benefits[i]?.number ?? String(i + 1).padStart(2, "0")),
          title: str(b.title, d.benefits[i]?.title ?? ""),
          body: str(b.body, d.benefits[i]?.body ?? ""),
        })),
        badgesLabel: str(o.badgesLabel, d.badgesLabel),
        floatCommunity: str(o.floatCommunity, d.floatCommunity),
        floatMessageTitle: str(o.floatMessageTitle, d.floatMessageTitle),
        floatMessageBody: str(o.floatMessageBody, d.floatMessageBody),
        floatAi: str(o.floatAi, d.floatAi),
      };
    }

    case "pricingTeaser": {
      const d = defaultContent("pricingTeaser");
      return {
        kicker: str(o.kicker, d.kicker),
        title: str(o.title, d.title),
        body: str(o.body, d.body),
        freeNote: str(o.freeNote, d.freeNote),
        refundNote: str(o.refundNote, d.refundNote),
        deleteNote: str(o.deleteNote, d.deleteNote),
        cta: link(o.cta, d.cta),
      };
    }

    case "closing": {
      const d = defaultContent("closing");
      return {
        overline: str(o.overline, d.overline),
        title: str(o.title, d.title),
        body: str(o.body, d.body),
        primary: link(o.primary, d.primary),
        secondary: link(o.secondary, d.secondary),
      };
    }

    case "footerNav": {
      const d = defaultContent("footerNav");
      return { links: linkList(o.links, d.links) };
    }
  }
}

const isBlockType = (v: unknown): v is LandingBlockType =>
  typeof v === "string" && v in BLOCK_META;

/**
 * Turn whatever is in the database into a layout that renders.
 *
 * Anything unrecognised is dropped rather than repaired into a guess: a block
 * type this build does not know about belongs to a newer deploy, and inventing
 * content for it would publish text nobody wrote. An empty or unusable payload
 * returns the shipped page, which is the whole safety net.
 */
export function normalizeLayout(raw: unknown): LandingLayout {
  const o = rec(raw);
  const list = Array.isArray(o.blocks) ? o.blocks : null;
  if (!list) return defaultLanding();

  const blocks: LandingBlock[] = [];
  for (const entry of list) {
    const b = rec(entry);
    if (!isBlockType(b.type)) continue;
    blocks.push({
      id: str(b.id, blockId(b.type)),
      type: b.type,
      hidden: bool(b.hidden, false),
      content: normalizeContent(b.type, b.content),
    } as LandingBlock);
  }

  if (!blocks.length) return defaultLanding();

  /* Version 2 adds the three conversion blocks and reframes the shipped hero.
     Published v1 layouts stay valid: custom blocks and ordering survive, while
     the new mechanism/proof/pricing sections are inserted only when absent.
     The hero rewrite is applied only to the exact v1 shipped headline, so an
     editor's genuinely custom campaign is never silently overwritten. */
  if (o.version === 1) {
    const migrated = [...blocks];
    const hero = migrated.find((b) => b.type === "hero");
    if (hero?.type === "hero" && hero.content.title === "Meet the people.\nBuild the trust.\n*Grow business together.*") {
      hero.content = defaultContent("hero");
    }

    const insertAfter = (after: LandingBlockType, block: LandingBlock) => {
      if (migrated.some((b) => b.type === block.type)) return;
      const at = migrated.findIndex((b) => b.type === after);
      migrated.splice(at < 0 ? migrated.length : at + 1, 0, block);
    };
    insertAfter("why", newBlock("dealFlow"));
    insertAfter("dealFlow", newBlock("trustLadder"));
    if (!migrated.some((b) => b.type === "pricingTeaser")) {
      const closing = migrated.findIndex((b) => b.type === "closing");
      migrated.splice(closing < 0 ? migrated.length : closing, 0, newBlock("pricingTeaser"));
    }
    return { version: 2, blocks: migrated };
  }

  return { version: 2, blocks };
}

/** Blocks the page actually renders, in order. */
export function visibleBlocks(layout: LandingLayout): LandingBlock[] {
  return layout.blocks.filter((b) => !b.hidden);
}

/* -------------------------------- layout ---------------------------------- */

/**
 * The block types that paint edge to edge and set their own width. Everything
 * else belongs in the 72rem column.
 *
 * A property of each block type, not a boundary in the page — see `blockRuns`.
 */
export const FULL_BLEED_TYPES = new Set<LandingBlockType>([
  "hero",
  "why",
  "networkFlow",
  "districts",
]);

/**
 * Group blocks into consecutive runs that share a width treatment, IN ORDER.
 *
 * THE ORDER IN THE BUILDER IS THE ORDER ON THE PAGE. That sounds too obvious to
 * need a function, and the first version of the renderer got it wrong: it
 * filtered the list into full-bleed blocks and centred blocks and rendered the
 * two groups one after the other. On the shipped layout — four full-bleed
 * sections, then the rest — the output was identical, so it looked correct. The
 * moment an editor dragged the stat strip above the district marquee, the
 * builder showed the new order, the preview agreed with the page, and the page
 * rendered the old order anyway. A reorder that is accepted, saved, published
 * and then silently discarded is the worst failure this feature could have:
 * nothing reports it, and the editor concludes the drag did not register.
 *
 * Runs keep both properties at once. Every block renders where it sits, and
 * each stretch of centred blocks gets one column wrapper rather than one per
 * section.
 */
export function blockRuns(blocks: LandingBlock[]): { bleed: boolean; items: LandingBlock[] }[] {
  const out: { bleed: boolean; items: LandingBlock[] }[] = [];
  for (const b of blocks) {
    const bleed = FULL_BLEED_TYPES.has(b.type);
    const last = out[out.length - 1];
    if (last && last.bleed === bleed) last.items.push(b);
    else out.push({ bleed, items: [b] });
  }
  return out;
}
