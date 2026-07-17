/* ---------------------------------------------------------------------------
   Mock data layer — Indian-first, business-first (per the V3 spec).
   Replace with the real API layer in Phase 2.
--------------------------------------------------------------------------- */

export type Person = {
  name: string;
  role: string;
  company: string;
  city: string;
  verified?: boolean;
  trust?: number;
  mutuals?: number;
  /** Public profile photo URL (profiles.avatar_url). */
  avatarUrl?: string;
};

export const me: Person = {
  name: "Venu Kalyan",
  role: "Founder & CEO",
  company: "Unik Ventures",
  city: "Hyderabad",
  verified: true,
  trust: 92,
};

export const people = {
  priya: { name: "Priya Sharma", role: "Founder", company: "Meraki Textiles", city: "Surat", verified: true, trust: 94 },
  arjun: { name: "Arjun Mehta", role: "Director", company: "Mehta Precision Works", city: "Rajkot", verified: true, trust: 91 },
  kavya: { name: "Kavya Reddy", role: "CEO", company: "GreenLeaf Organics", city: "Coimbatore", verified: true, trust: 89 },
  rohan: { name: "Rohan Kulkarni", role: "Co-founder", company: "LogiSwift Freight", city: "Pune", trust: 84, mutuals: 23 },
  ananya: { name: "Ananya Iyer", role: "Principal Mentor", company: "ScaleUp Studio", city: "Bengaluru", verified: true, trust: 96 },
  vikram: { name: "Vikram Singh", role: "Managing Director", company: "Singh Packaging Industries", city: "Ludhiana", verified: true, trust: 88, mutuals: 12 },
  neha: { name: "Neha Gupta", role: "Founder", company: "Craftora Home Decor", city: "Jaipur", trust: 82, mutuals: 8 },
  sandeep: { name: "Sandeep Verma", role: "Head of Sourcing", company: "UrbanKart Retail", city: "Indore", verified: true, trust: 90 },
} satisfies Record<string, Person>;

/* ------------------------------- Feed ----------------------------------- */

/** A single uploaded or remote media asset on a post. */
export type PostMediaItem = {
  id: string;
  kind: "image" | "video" | "gif" | "doc";
  url: string;
  label?: string;
  thumb?: string;
};

export type PostAttachment =
  | { type: "media"; label: string; grad: string; items?: PostMediaItem[] }
  | {
      type: "rfq";
      qty: string;
      budget: string;
      city: string;
      responses: number;
      /** Cloud rfqs.id when linked */
      rfqId?: string;
      category?: string;
      closes?: string;
    };

export type Post = {
  id: string;
  author: Person;
  time: string;
  kind: "update" | "question" | "requirement" | "achievement" | "poll";
  text: string;
  attachment?: PostAttachment;
  likes: number;
  comments: number;
  shares: number;
};

export const posts: Post[] = [
  {
    id: "p1",
    author: people.sandeep,
    time: "35m",
    kind: "requirement",
    text: "Looking for GOTS-certified organic cotton fabric suppliers for our new D2C apparel line. We need a consistent 5,000 m/month with lab test reports. Surat / Coimbatore mills preferred.",
    attachment: { type: "rfq", qty: "5,000 m / month", budget: "₹11–12L / month", city: "Indore", responses: 14 },
    likes: 86,
    comments: 31,
    shares: 12,
  },
  {
    id: "p2",
    author: people.priya,
    time: "2h",
    kind: "achievement",
    text: "Meraki Textiles crossed 200 export shipments this quarter 🚀 Grateful to every partner in this network — 40% of our new buyers this year came through Unikbiz connections.",
    likes: 512,
    comments: 64,
    shares: 41,
  },
  {
    id: "p3",
    author: people.arjun,
    time: "5h",
    kind: "update",
    text: "We just commissioned two 5-axis machines for precision brass and SS components — tolerances down to 5 microns. DM for the capability deck; happy to host factory visits in Rajkot.",
    attachment: { type: "media", label: "Factory tour — new 5-axis CNC line, Rajkot", grad: "from-sky-500/30 via-indigo-500/25 to-purple-500/30" },
    likes: 238,
    comments: 45,
    shares: 19,
  },
  {
    id: "p4",
    author: people.kavya,
    time: "8h",
    kind: "question",
    text: "Founders exporting food products to the EU — which certification did you prioritise first, India Organic (NPOP) or EU Organic? Budget is tight and consultants quote wildly different numbers.",
    likes: 74,
    comments: 52,
    shares: 6,
  },
  {
    id: "p5",
    author: people.ananya,
    time: "1d",
    kind: "update",
    text: "Applications are open for ScaleUp Studio's Founder Growth Circle — a 6-week peer cohort on building repeatable sales systems for MSMEs. 25 seats, mentor-led, Bengaluru + online.",
    likes: 190,
    comments: 28,
    shares: 33,
  },
];

export const myPosts: Post[] = [
  {
    id: "mp1",
    author: me,
    time: "3d",
    kind: "achievement",
    text: "Unik Ventures closed its first ₹50L quarter 🎉 60 verified supplier partners onboarded in 8 weeks — textiles, packaging and electronics. Trust-first sourcing works.",
    likes: 342,
    comments: 57,
    shares: 22,
  },
  {
    id: "mp2",
    author: me,
    time: "1w",
    kind: "update",
    text: "We're building our supplier network on Unikbiz. If you manufacture sustainable packaging in South India, send me your catalogue — evaluating partners for FY27.",
    likes: 128,
    comments: 34,
    shares: 9,
  },
];

export const stories: Person[] = [
  people.priya,
  people.arjun,
  people.kavya,
  people.vikram,
  people.neha,
  people.rohan,
];

/* ---------------------------- Marketplace ------------------------------- */

export type ProductIcon = "cog" | "shirt" | "box" | "leaf" | "lamp" | "zap";

export type Product = {
  id: string;
  title: string;
  price: string;
  unit: string;
  moq: string;
  seller: string;
  city: string;
  rating: number;
  response: string;
  grad: string;
  icon: ProductIcon;
};

export const products: Product[] = [
  { id: "pr1", title: "Brass CNC turned components", price: "₹18", unit: "/pc", moq: "MOQ 5,000", seller: "Mehta Precision Works", city: "Rajkot", rating: 4.8, response: "~1 hr", grad: "from-amber-500/25 to-orange-600/25", icon: "cog" },
  { id: "pr2", title: "Organic cotton fabric (GOTS)", price: "₹240", unit: "/metre", moq: "MOQ 500", seller: "Meraki Textiles", city: "Surat", rating: 4.9, response: "~30 min", grad: "from-emerald-500/25 to-teal-500/25", icon: "shirt" },
  { id: "pr3", title: "Corrugated packaging boxes", price: "₹12", unit: "/pc", moq: "MOQ 10,000", seller: "Singh Packaging Industries", city: "Ludhiana", rating: 4.6, response: "~2 hrs", grad: "from-sky-500/25 to-indigo-500/25", icon: "box" },
  { id: "pr4", title: "Cold-pressed coconut oil", price: "₹320", unit: "/litre", moq: "MOQ 200", seller: "GreenLeaf Organics", city: "Coimbatore", rating: 4.7, response: "~1 hr", grad: "from-green-500/25 to-emerald-600/25", icon: "leaf" },
  { id: "pr5", title: "Handcrafted ceramic decor set", price: "₹1,450", unit: "/set", moq: "MOQ 50", seller: "Craftora Home Decor", city: "Jaipur", rating: 4.9, response: "~45 min", grad: "from-pink-500/25 to-rose-500/25", icon: "lamp" },
  { id: "pr6", title: "LED high-bay lights, 150W", price: "₹2,899", unit: "/pc", moq: "MOQ 100", seller: "Photon Electricals", city: "Ahmedabad", rating: 4.5, response: "~3 hrs", grad: "from-violet-500/25 to-fuchsia-500/25", icon: "zap" },
];

export type Business = {
  id: string;
  name: string;
  category: string;
  city: string;
  rating: number;
  reviews: number;
  response: string;
  years: number;
  gst: boolean;
  exporter?: boolean;
  blurb: string;
  lat: number;
  lng: number;
  /** Supabase row id / owner when live */
  ownerId?: string;
  slug?: string;
  logoUrl?: string;
  /** Highlight “your” card in the directory */
  isOwn?: boolean;
  address?: string;
  hours?: import("./business-hours").BusinessHours;
  phone?: string;
  email?: string;
  website?: string;
  verified?: boolean;
  trustScore?: number;
};

export const businesses: Business[] = [
  { id: "b1", name: "Meraki Textiles", category: "Textiles & Apparel", city: "Surat", rating: 4.9, reviews: 212, response: "~30 min", years: 9, gst: true, exporter: true, lat: 21.1702, lng: 72.8311, blurb: "GOTS-certified organic cotton mill supplying D2C apparel brands across 14 countries." },
  { id: "b2", name: "Mehta Precision Works", category: "Precision Engineering", city: "Rajkot", rating: 4.8, reviews: 168, response: "~1 hr", years: 14, gst: true, exporter: true, lat: 22.3039, lng: 70.8022, blurb: "CNC turning & 5-axis machining for brass, SS and aluminium components to 5-micron tolerance." },
  { id: "b3", name: "Singh Packaging Industries", category: "Packaging", city: "Ludhiana", rating: 4.6, reviews: 140, response: "~2 hrs", years: 18, gst: true, lat: 30.9010, lng: 75.8573, blurb: "Corrugated boxes, laminates and custom retail packaging for FMCG and e-commerce." },
  { id: "b4", name: "GreenLeaf Organics", category: "Food & FMCG", city: "Coimbatore", rating: 4.7, reviews: 96, response: "~1 hr", years: 6, gst: true, exporter: true, lat: 11.0168, lng: 76.9558, blurb: "Cold-pressed oils and organic staples with NPOP certification and EU export readiness." },
  { id: "b5", name: "LogiSwift Freight", category: "Logistics", city: "Pune", rating: 4.5, reviews: 88, response: "~40 min", years: 5, gst: true, lat: 18.5204, lng: 73.8567, blurb: "Dedicated FTL and part-load lanes across West & North India with live tracking." },
  { id: "b6", name: "Craftora Home Decor", category: "Home & Decor", city: "Jaipur", rating: 4.9, reviews: 74, response: "~45 min", years: 4, gst: true, exporter: true, lat: 26.9124, lng: 75.7873, blurb: "Handcrafted ceramic and brass decor from Jaipur artisan clusters, retail-ready packaging." },
];

export type Rfq = {
  id: string;
  title: string;
  category: string;
  city: string;
  budget: string;
  quotes: number;
  closes: string;
  /** Quantity / volume when known */
  quantity?: string;
  /** Linked feed post id when created from a requirement post */
  postId?: string;
};

export const rfqs: Rfq[] = [
  { id: "r1", title: "GOTS organic cotton fabric — 5,000 m/month", category: "Textiles", city: "Indore", budget: "₹11–12L / month", quotes: 14, closes: "2 days left" },
  { id: "r2", title: "Brass inserts M4–M8 — 50,000 pcs", category: "Engineering", city: "Pune", budget: "₹6.5–8 / pc", quotes: 22, closes: "5 days left" },
  { id: "r3", title: "Dedicated 32-ft trucks, Pune → Delhi NCR weekly", category: "Logistics", city: "Pune", budget: "₹58k / trip", quotes: 9, closes: "1 day left" },
];

/* ------------------------------ Messages -------------------------------- */

export type Conversation = {
  id: string;
  person: Person;
  last: string;
  time: string;
  unread?: number;
  online?: boolean;
};

export const conversations: Conversation[] = [
  { id: "c1", person: people.arjun, last: "Sharing the revised quote for 25k pcs 👍", time: "2m", unread: 2, online: true },
  { id: "c2", person: people.priya, last: "Swatches dispatched via BlueDart — AWB shared", time: "1h", unread: 1 },
  { id: "c3", person: people.rohan, last: "Can do weekly Pune–NCR at ₹56k/trip", time: "3h" },
  { id: "c4", person: people.neha, last: "Catalogue PDF attached — festive collection", time: "Tue" },
  { id: "c5", person: people.ananya, last: "Welcome to the cohort! Kickoff on Monday.", time: "Mon" },
];

/** Optional realtime metadata on every chat bubble. */
type ChatMeta = {
  status?: "sending" | "sent" | "failed";
  senderId?: string;
  createdAt?: string;
};

export type ChatMessage =
  | ({ id: string; from: "them" | "me"; kind: "text"; text: string; time: string } & ChatMeta)
  | ({
      id: string;
      from: "them" | "me";
      kind: "quote";
      ref: string;
      item: string;
      terms: string;
      total: string;
      lead: string;
      time: string;
    } & ChatMeta)
  | ({
      id: string;
      from: "them" | "me";
      kind: "invoice";
      ref: string;
      item: string;
      total: string;
      due: string;
      time: string;
    } & ChatMeta)
  | ({
      id: string;
      from: "them" | "me";
      kind: "meeting";
      title: string;
      when: string;
      mode: string;
      time: string;
    } & ChatMeta)
  | ({
      id: string;
      from: "them" | "me";
      kind: "product";
      title: string;
      price: string;
      seller: string;
      time: string;
    } & ChatMeta)
  | ({
      id: string;
      from: "them" | "me";
      kind: "card";
      name: string;
      company: string;
      role: string;
      time: string;
    } & ChatMeta)
  | ({
      id: string;
      from: "them" | "me";
      kind: "location";
      place: string;
      city: string;
      time: string;
    } & ChatMeta)
  | ({ id: string; from: "them" | "me"; kind: "ai"; text: string; time: string } & ChatMeta);

export const thread: ChatMessage[] = [
  { id: "m1", from: "them", kind: "text", text: "Namaste Venu ji! Thanks for the RFQ on brass inserts.", time: "10:02" },
  { id: "m2", from: "them", kind: "text", text: "We can hold 5-micron tolerance on the M6 line. Sharing a formal quotation.", time: "10:03" },
  { id: "m3", from: "them", kind: "quote", ref: "QT-2841", item: "Brass CNC turned inserts (M6)", terms: "25,000 pcs × ₹16.40", total: "₹4,10,000 + GST", lead: "18 days", time: "10:04" },
  { id: "m4", from: "me", kind: "text", text: "Looks close. Can we do ₹15.80 if we commit 25k per quarter?", time: "10:12" },
  { id: "m5", from: "them", kind: "text", text: "For a quarterly commitment — yes. Revising the quote now 🙌", time: "10:15" },
];

/* ---------------------------- Notifications ----------------------------- */

export type NoticeType =
  | "connection"
  | "marketplace"
  | "business"
  | "event"
  | "community"
  | "system"
  | "security"
  | "payment"
  | "learning"
  | "ai";

export type NoticeAction =
  | "connect"
  | "decline"
  | "quote"
  | "view"
  | "reply"
  | "pay"
  | "review"
  | "chat";
export type NoticePriority = "critical" | "important";

export type Notice = {
  id: string;
  type: NoticeType;
  text: string;
  time: string;
  unread?: boolean;
  actor?: string;
  actions?: NoticeAction[];
  priority?: NoticePriority;
  count?: number;
};

/** @deprecated Empty — notifications are cloud-only (Supabase). Kept so old imports do not break. */
export const notices: Notice[] = [];

/* ------------------------------- Events --------------------------------- */

export type EventGalleryItem = { url: string; label?: string };

export type EventAdminStatus = "active" | "pending" | "suspended" | "rejected";

/** Host-managed sponsor or partner row on an event. */
export type EventOrgPartner = {
  name: string;
  tier?: string;
  blurb?: string;
  logoUrl?: string;
  website?: string;
};

export type EventItem = {
  id: string;
  /** URL slug for /event/[slug] */
  slug?: string;
  day: string;
  month: string;
  title: string;
  host: string;
  hostId?: string;
  mode: "Online" | "In-person";
  city?: string;
  attendees: string;
  /** Numeric attendee count for live updates */
  attendeeCount?: number;
  time?: string;
  timezone?: string;
  venue?: string;
  price?: string;
  capacity?: string;
  seatsLeft?: string;
  category?: string;
  about?: string;
  startsAt?: string;
  coverUrl?: string;
  logoUrl?: string;
  /** Photos of what the event includes */
  gallery?: EventGalleryItem[];
  /** Host-managed sponsors */
  sponsors?: EventOrgPartner[];
  /** Host-managed partners */
  partners?: EventOrgPartner[];
  /** Staff moderation status */
  adminStatus?: EventAdminStatus;
  adminNote?: string;
};

export const events: EventItem[] = [
  { id: "e1", day: "24", month: "Jul", title: "MSME Export Summit 2026", host: "FIEO × Unikbiz", mode: "In-person", city: "Mumbai", attendees: "1,240", time: "10:00 AM – 6:00 PM", timezone: "IST", venue: "Jio World Convention Centre, BKC, Mumbai", price: "₹999", capacity: "1,500", seatsLeft: "260", category: "Conference", about: "India's flagship gathering for MSME exporters — buyer meets, trade-finance clinics, and country pavilions. Meet verified overseas buyers, banks and logistics partners under one roof." },
  { id: "e2", day: "19", month: "Jul", title: "Founder Growth Circle — Monthly Meetup", host: "ScaleUp Studio", mode: "In-person", city: "Bengaluru", attendees: "180", time: "6:00 PM – 9:00 PM", timezone: "IST", venue: "ScaleUp Studio, Indiranagar, Bengaluru", price: "Free", capacity: "200", seatsLeft: "20", category: "Networking", about: "An intimate, curated room of 180 founders. Structured 1:1 networking, two lightning talks, and an open mentor bar. No pitches from stage — just real conversations." },
  { id: "e3", day: "21", month: "Jul", title: "GST for D2C Brands — Live Q&A", host: "ClearBooks", mode: "Online", attendees: "3,400", time: "4:00 PM – 5:30 PM", timezone: "IST", price: "Free", capacity: "Unlimited", seatsLeft: "—", category: "Webinar", about: "A live, no-jargon session on GST for consumer brands — input credits, marketplace TCS, and e-invoicing. Bring your questions; CA panel answers live." },
  { id: "e4", day: "02", month: "Aug", title: "Textile Sourcing Expo", host: "Surat Textile Exporters", mode: "In-person", city: "Surat", attendees: "2,100", time: "10:00 AM – 7:00 PM", timezone: "IST", venue: "SIECC Expo Grounds, Surat", price: "₹499", capacity: "2,500", seatsLeft: "400", category: "Expo", about: "The largest textile sourcing floor in Gujarat — 120+ mills and suppliers, live sampling, and on-floor RFQ desks. Ideal for D2C brands and export houses sourcing fabric." },
];

/* ------------------------------ Learning -------------------------------- */

export type Course = {
  id: string;
  title: string;
  mentor: string;
  duration: string;
  level: string;
  price: string;
  rating: number;
  learners: string;
  grad: string;
};

export const courses: Course[] = [
  { id: "l1", title: "Export Documentation Masterclass", mentor: "Ananya Iyer", duration: "4h 20m", level: "Intermediate", price: "₹1,499", rating: 4.7, learners: "2.1k", grad: "from-indigo-500/25 to-violet-500/25" },
  { id: "l2", title: "WhatsApp & Digital Marketing for MSMEs", mentor: "Farhan Qureshi", duration: "3h 10m", level: "Beginner", price: "Free", rating: 4.5, learners: "9.8k", grad: "from-emerald-500/25 to-teal-500/25" },
  { id: "l3", title: "Raise Your First Round", mentor: "Meera Nair", duration: "5h 45m", level: "Advanced", price: "₹2,999", rating: 4.8, learners: "1.4k", grad: "from-amber-500/25 to-orange-500/25" },
  { id: "l4", title: "Lean Manufacturing 101", mentor: "R. Subramaniam", duration: "2h 50m", level: "Beginner", price: "₹999", rating: 4.6, learners: "3.6k", grad: "from-sky-500/25 to-cyan-500/25" },
];

export const continueLearning = {
  title: "GST Compliance Bootcamp",
  progress: 64,
  next: "Module 5 · E-invoicing for exports",
};

/* ----------------------------- Communities ------------------------------ */

export type Community = {
  /** Stable id (Postgres uuid when live; local seed id otherwise). Used for join/memberships. */
  id: string;
  /** URL segment for /community/[slug]. Prefer this for links. */
  slug?: string;
  name: string;
  members: string;
  category: string;
  activity?: string;
  joined?: boolean;
  grad: string;
  type?: string;
  blurb?: string;
  trust?: number;
  online?: string;
  founded?: string;
  location?: string;
  membership?: "Public" | "Approval Required" | "Invite Only" | "Paid";
  /** Community DP / logo */
  avatarUrl?: string;
  /** Banner cover */
  coverUrl?: string;
  /** Owner profile id (uuid) when live */
  ownerId?: string;
};

export const communities: Community[] = [
  { id: "cm1", slug: "surat-textile-exporters", name: "Surat Textile Exporters", members: "12.4k", category: "Textiles", activity: "34 new posts today", joined: true, grad: "from-emerald-500/30 to-teal-500/30", type: "Industry", trust: 91, online: "1.2k", founded: "2021", location: "Surat, Gujarat", membership: "Approval Required", blurb: "A verified network of textile manufacturers, exporters and sourcing agents across Gujarat. Knowledge, trade leads and buyer connections — run like an industry association, not a chat group." },
  { id: "cm2", slug: "msme-manufacturers-hub", name: "MSME Manufacturers Hub", members: "21.2k", category: "Manufacturing", activity: "12 new posts today", joined: true, grad: "from-sky-500/30 to-indigo-500/30", type: "Association", trust: 88, online: "2.4k", founded: "2020", location: "Pan-India", membership: "Public", blurb: "India's largest cross-sector MSME community — machinery, sourcing, compliance and government schemes. Moderated by industry experts and verified suppliers." },
  { id: "cm3", slug: "hyderabad-business-network", name: "Hyderabad Business Network", members: "6.8k", category: "Local", activity: "Meetup this Saturday", joined: true, grad: "from-amber-500/30 to-orange-500/30", type: "Location", trust: 86, online: "540", founded: "2022", location: "Hyderabad, Telangana", membership: "Public", blurb: "Founders, MSMEs and professionals across Hyderabad. Monthly offline meetups, local B2B deals, hiring and mentorship." },
  { id: "cm4", slug: "d2c-brand-builders", name: "D2C Brand Builders", members: "9.6k", category: "E-commerce", grad: "from-pink-500/30 to-rose-500/30", type: "Interest", trust: 84, online: "820", founded: "2022", location: "Pan-India", membership: "Public", blurb: "For consumer brand founders — performance marketing, packaging, retention and fundraising. Playbooks, teardowns and vetted vendor lists." },
  { id: "cm5", slug: "saas-founders-india", name: "SaaS Founders India", members: "8.1k", category: "Technology", grad: "from-violet-500/30 to-purple-500/30", type: "Startup", trust: 90, online: "1.1k", founded: "2021", location: "Pan-India", membership: "Approval Required", blurb: "Bootstrapped and funded SaaS founders shipping from India to the world. Pricing, GTM, hiring and product deep-dives with weekly AMAs." },
  { id: "cm6", slug: "women-entrepreneurs-of-india", name: "Women Entrepreneurs of India", members: "15.3k", category: "Community", grad: "from-cyan-500/30 to-blue-500/30", type: "Mentorship", trust: 93, online: "1.6k", founded: "2020", location: "Pan-India", membership: "Approval Required", blurb: "A mentorship-first community for women building businesses — funding access, supplier networks, and a safe, moderated space to grow." },
];

/* ------------------------------ Insights -------------------------------- */

export const trends = [
  { tag: "#MSMEExports", posts: "2.1k posts" },
  { tag: "#GSTUpdates", posts: "1.4k posts" },
  { tag: "#MakeInIndia", posts: "5.2k posts" },
  { tag: "#StartupFunding", posts: "3.8k posts" },
  { tag: "#TextileIndustry", posts: "980 posts" },
];

export const suggestions: Person[] = [people.vikram, people.neha, people.rohan];
