/* Admin console data — real-only. No demo users, tickets, or fake metrics.
   Platform staff RBAC lives in platform_staff (see migration 0028). */

import type { JourneyKey } from "@/lib/uniklife";

export type UserStatus = "active" | "suspended" | "pending" | "banned";
export type AdminUser = {
  id?: string;
  name: string;
  email: string;
  role: string;
  status: UserStatus;
  trust: number;
  /** Uniklife stage reached — null when not enrolled. */
  /** THE member level. Mandatory on every real member; optional here only
      because a half-built row in the admin can exist before it is saved. */
  uniklifeJourney?: JourneyKey | null;
  joined: string;
  /** ISO created_at when loaded from Supabase */
  createdAt?: string;
  phone?: string;
  city?: string;
  company?: string;
  handle?: string;
  avatarUrl?: string;
  verified?: boolean;
  bio?: string;
  website?: string;
  /** Count of businesses owned or joined */
  businessCount?: number;
  /** Districts are how the import is organised and how community tagging is decided. */
  district?: string;
  /** From profiles.industry — what the imported sheet called the business type. */
  businessType?: string;
  /** Effective subscription tier: free / pro / max. */
  plan?: string;
  /** True when the plan was granted by an admin import rather than paid for. */
  planImported?: boolean;
};

/** @deprecated Prefer live profiles + platform_staff. Kept empty for legacy imports. */
export const ADMIN_USERS: AdminUser[] = [];

export type ReportStatus = "open" | "reviewing" | "actioned" | "dismissed";
export type AdminReport = {
  id: string;
  kind: string;
  subject: string;
  reason: string;
  reporter: string;
  status: ReportStatus;
  time: string;
  ai?: boolean;
};

export const ADMIN_REPORTS: AdminReport[] = [];

export type FeatureFlag = {
  key: string;
  label: string;
  desc: string;
  enabled: boolean;
  rollout: number;
  env: string;
};

/** Product flags — not user mock data; all off until you enable them. */
export const FEATURE_FLAGS: FeatureFlag[] = [
  { key: "ai_agents", label: "AI Agents", desc: "Autonomous sales/marketing/research agents", enabled: false, rollout: 0, env: "Dev" },
  { key: "voice_search", label: "Voice search", desc: "Web Speech API search in the palette", enabled: false, rollout: 0, env: "Dev" },
  { key: "community_voice", label: "Community voice rooms", desc: "Live audio rooms inside communities", enabled: false, rollout: 0, env: "Dev" },
  { key: "razorpay_payments", label: "Razorpay payments", desc: "In-app checkout & settlements", enabled: false, rollout: 0, env: "Dev" },
  { key: "nearby_map", label: "Directory nearby map", desc: "PostGIS geo discovery", enabled: false, rollout: 0, env: "Dev" },
  { key: "learning_certs", label: "Blockchain certificates", desc: "Verifiable course certificates", enabled: false, rollout: 0, env: "Dev" },
  { key: "new_feed_rank", label: "New feed ranking", desc: "Engagement + recency A/B test", enabled: false, rollout: 0, env: "Dev" },
];

export type Ticket = {
  id: string;
  subject: string;
  user: string;
  priority: "Low" | "Medium" | "High" | "Urgent";
  status: "Open" | "Pending" | "Resolved";
  sla: string;
};

export const TICKETS: Ticket[] = [];

export type Txn = {
  id: string;
  user: string;
  amount: string;
  kind: string;
  status: "Success" | "Refunded" | "Failed" | "Disputed";
  time: string;
};

export const TRANSACTIONS: Txn[] = [];

export type AuditRow = { actor: string; action: string; target: string; time: string; kind: string };

export const AUDIT_LOG: AuditRow[] = [];

export type AiModelRow = { model: string; requests: string; cost: string; latency: string; errors: string };

export const AI_MODELS: AiModelRow[] = [];

export type Integration = { name: string; category: string; status: "Connected" | "Available" };

/** Integration catalogue (status available until connected for real). */
export const INTEGRATIONS: Integration[] = [
  { name: "Razorpay", category: "Payments", status: "Available" },
  { name: "Stripe", category: "Payments", status: "Available" },
  { name: "WhatsApp Business", category: "Messaging", status: "Available" },
  { name: "Google Workspace", category: "Identity", status: "Available" },
  { name: "Anthropic Claude", category: "AI providers", status: "Available" },
  { name: "OpenAI", category: "AI providers", status: "Available" },
  { name: "Cloud database", category: "Cloud", status: "Connected" },
];

export type ApiKey = {
  id: string;
  name: string;
  env: "live" | "test";
  scopes: string;
  lastUsed: string;
  created: string;
};

export const API_KEYS: ApiKey[] = [];

export type Webhook = {
  id: string;
  url: string;
  events: number;
  status: "active" | "paused";
  success: string;
  lastDelivery: string;
};

export const WEBHOOKS: Webhook[] = [];

export const WEBHOOK_EVENTS = [
  "user.created",
  "business.verified",
  "post.published",
  "rfq.created",
  "quote.accepted",
  "payment.succeeded",
  "subscription.updated",
];

export type Delivery = { event: string; status: "200 OK" | "Failed" | "Retrying"; time: string };

export const WEBHOOK_DELIVERIES: Delivery[] = [];

export type CoreApi = { name: string; path: string; version: string; methods: string; status: "Stable" | "Beta" };

export const CORE_APIS: CoreApi[] = [
  { name: "Authentication", path: "/v1/auth", version: "v1", methods: "POST", status: "Stable" },
  { name: "Users & Profiles", path: "/v1/users", version: "v1", methods: "GET POST PATCH", status: "Stable" },
  { name: "Businesses", path: "/v1/businesses", version: "v1", methods: "GET POST PATCH", status: "Stable" },
  { name: "Products", path: "/v1/products", version: "v1", methods: "GET POST PATCH DELETE", status: "Stable" },
  { name: "Messages", path: "/v1/messages", version: "v1", methods: "GET POST", status: "Stable" },
  { name: "AI", path: "/v1/ai", version: "v1", methods: "POST", status: "Beta" },
];

export const SDKS = ["JavaScript", "TypeScript", "React", "React Native", "Python"];

export type EndpointMetric = { path: string; calls: string; latency: string; errors: string };

export const ENDPOINT_METRICS: EndpointMetric[] = [];

export const RATE_LIMITS = [
  { tier: "Anonymous", limit: "100 / hour" },
  { tier: "Authenticated", limit: "5,000 / hour" },
  { tier: "Business", limit: "20,000 / hour" },
  { tier: "Enterprise", limit: "Custom" },
];

export type DbTable = { name: string; rows: string; size: string; part: string };

export const DB_TABLES: DbTable[] = [
  { name: "users", rows: "—", size: "—", part: "—" },
  { name: "posts", rows: "—", size: "—", part: "—" },
  { name: "products", rows: "—", size: "—", part: "—" },
  { name: "messages", rows: "—", size: "—", part: "—" },
  { name: "businesses", rows: "—", size: "—", part: "—" },
];

export type DbService = { name: string; role: string; status: "Healthy" | "Planned"; detail: string };

export const DB_SERVICES: DbService[] = [
  { name: "PostgreSQL", role: "Primary · OLTP", status: "Healthy", detail: "Managed Postgres" },
  { name: "Object storage", role: "Media", status: "Healthy", detail: "Buckets" },
  { name: "Auth", role: "Identity", status: "Healthy", detail: "Email / OTP" },
];

export const PERF_GOALS = [
  { label: "Simple query", target: "< 20ms", now: "—", ok: true },
  { label: "Search", target: "< 100ms", now: "—", ok: true },
  { label: "Feed", target: "< 150ms", now: "—", ok: true },
];

export const SCALING = [
  { at: "10K users", plan: "Single database", current: true },
  { at: "100K users", plan: "Read replica" },
  { at: "1M users", plan: "Partitioning" },
];

export const PARTITIONS = [
  { table: "messages", by: "Monthly (when needed)" },
  { table: "analytics_events", by: "Daily (when needed)" },
];

export const INDEX_KINDS = ["Primary key", "Foreign key", "Composite", "GIN", "Vector (hnsw)"];

export type CommunityType = "Official" | "City Group" | "User" | "Company" | "Event";
export type CommunityStatus = "Approved" | "Pending Review" | "Suspended" | "Archived";

export type PendingCommunity = {
  id: string;
  name: string;
  owner: string;
  industry: string;
  city: string;
  type: CommunityType;
  submitted: string;
  risk: number;
};

export const COMMUNITY_QUEUE: PendingCommunity[] = [];

export const VIDEO_SOURCES = [
  "Cloudflare Stream",
  "Bunny Stream",
  "Mux",
  "External HLS (.m3u8)",
  "YouTube",
  "Internal Upload",
];

export type SecurityLevel = 1 | 2 | 3 | 4;

export const SECURITY_LEVELS: { level: SecurityLevel; name: string; tone: string; features: string[] }[] = [
  { level: 1, name: "Public", tone: "muted", features: ["No protection", "Direct playback"] },
  { level: 2, name: "Private", tone: "info", features: ["Signed URLs", "Expiry", "Domain lock"] },
  { level: 3, name: "Premium", tone: "warning", features: ["Token authentication", "Encrypted HLS"] },
  { level: 4, name: "Enterprise", tone: "success", features: ["Short-lived tokens", "Watermark", "Playback analytics"] },
];

export type VideoStatus = "Live" | "Draft" | "Processing";
export type LmsVideo = {
  id: string;
  lesson: string;
  course: string;
  source: string;
  level: SecurityLevel;
  duration: string;
  status: VideoStatus;
};

export const LMS_VIDEOS: LmsVideo[] = [];

export const ENTERPRISE_CHECKLIST = [
  "Signed URLs",
  "Token auth",
  "Domain restriction",
  "Audit logs",
  "Role-based access",
];

export type Plan = { name: string; price: string; subs: string; mrr: string };

/** Plan catalogue with zero subscribers until billing is live. */
export const PLANS: Plan[] = [
  { name: "Free", price: "₹0", subs: "0", mrr: "—" },
  { name: "Pro", price: "₹4,999/yr", subs: "0", mrr: "—" },
  { name: "Business", price: "₹14,999/yr", subs: "0", mrr: "—" },
  { name: "Enterprise", price: "Custom", subs: "0", mrr: "—" },
];
