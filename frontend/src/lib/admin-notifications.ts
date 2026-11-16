"use client";

/* ---------------------------------------------------------------------------
   Admin → Notification center, backed by real data.

   The section it replaces was entirely invented: "1.2M" push sent, "840k"
   email, a 68% WhatsApp open rate, a compose box wired to nothing and a
   Schedule button that toasted "No recipients yet". None of those numbers came
   from anywhere.
--------------------------------------------------------------------------- */

import { supabase } from "@/lib/supabase/client";

export type NotifyChannelKey = "push" | "email" | "sms" | "whatsapp";

export type ChannelStat = {
  channel: NotifyChannelKey;
  sent: number;
  failed: number;
  skipped: number;
};

export type NotifyStats = {
  inApp: number;
  inAppUnread: number;
  recipients: number;
  channels: ChannelStat[];
  days: number;
};

export type DeliveryRow = {
  id: string;
  channel: string;
  status: string;
  to_identity: string | null;
  vendor: string | null;
  error: string | null;
  body_preview: string | null;
  created_at: string;
};

export type NotifyTarget = {
  id: string;
  name: string;
  email: string;
  phone: string | null;
};

const s = (v: unknown, fb = "") => (typeof v === "string" ? v : fb);
const n = (v: unknown) => (typeof v === "number" ? v : 0);

/** Real counts. `comm_logs` is the delivery record; `notifications` is the
    in-app record. Both are staff-readable, so this needs no RPC. */
export async function loadNotifyStats(days = 30): Promise<{ data: NotifyStats; error?: string }> {
  const empty: NotifyStats = { inApp: 0, inAppUnread: 0, recipients: 0, channels: [], days };
  if (!supabase) return { data: empty, error: "Service unavailable" };

  const since = new Date(Date.now() - days * 86_400_000).toISOString();

  const [notices, unread, logs] = await Promise.all([
    supabase
      .from("notifications")
      .select("user_id", { count: "exact" })
      .gte("created_at", since),
    supabase
      .from("notifications")
      .select("id", { count: "exact", head: true })
      .eq("read", false)
      .gte("created_at", since),
    supabase
      .from("comm_logs")
      .select("channel, status")
      .gte("created_at", since)
      .limit(5000),
  ]);

  if (logs.error) return { data: empty, error: logs.error.message };

  const byChannel: Record<string, ChannelStat> = {};
  for (const ch of ["push", "email", "sms", "whatsapp"] as NotifyChannelKey[]) {
    byChannel[ch] = { channel: ch, sent: 0, failed: 0, skipped: 0 };
  }
  for (const row of logs.data ?? []) {
    const r = row as { channel?: string; status?: string };
    const ch = s(r.channel) as NotifyChannelKey;
    if (!byChannel[ch]) continue;
    const st = s(r.status);
    if (st === "sent" || st === "delivered" || st === "opened" || st === "clicked") byChannel[ch].sent += 1;
    else if (st === "failed" || st === "bounced" || st === "test_fail") byChannel[ch].failed += 1;
    else if (st === "skipped") byChannel[ch].skipped += 1;
  }

  const uniqueRecipients = new Set(
    (notices.data ?? []).map((r) => s((r as { user_id?: string }).user_id)),
  );

  return {
    data: {
      inApp: n(notices.count),
      inAppUnread: n(unread.count),
      recipients: uniqueRecipients.size,
      channels: Object.values(byChannel),
      days,
    },
  };
}

/**
 * Recent delivery attempts.
 *
 * `includeSkipped` defaults to false. Every notification now writes a row for
 * each channel it deliberately did not use, which is what makes "why didn't I
 * get an email?" answerable — but it is also four rows of noise per
 * notification, so the default view shows attempts that actually went to a
 * provider.
 */
export async function loadRecentDeliveries(
  limit = 40,
  includeSkipped = false,
): Promise<{ data: DeliveryRow[]; error?: string }> {
  if (!supabase) return { data: [], error: "Service unavailable" };
  let q = supabase
    .from("comm_logs")
    .select("id, channel, status, to_identity, vendor, error, body_preview, created_at")
    .order("created_at", { ascending: false })
    .limit(limit);
  if (!includeSkipped) q = q.neq("status", "skipped");
  const { data, error } = await q;
  if (error) return { data: [], error: error.message };
  return {
    data: (data ?? []).map((r) => {
      const row = r as Record<string, unknown>;
      return {
        id: s(row.id),
        channel: s(row.channel),
        status: s(row.status),
        to_identity: row.to_identity ? s(row.to_identity) : null,
        vendor: row.vendor ? s(row.vendor) : null,
        error: row.error ? s(row.error) : null,
        body_preview: row.body_preview ? s(row.body_preview) : null,
        created_at: s(row.created_at),
      };
    }),
  };
}

/** Find a member to notify. Staff-only surface, so it may search by email. */
export async function searchNotifyTargets(query: string): Promise<NotifyTarget[]> {
  if (!supabase) return [];
  const q = query.trim();
  if (q.length < 2) return [];
  const { data } = await supabase
    .from("profiles")
    .select("id, name, email, phone")
    .or(`name.ilike.%${q}%,email.ilike.%${q}%`)
    .limit(8);
  return (data ?? []).map((r) => {
    const row = r as Record<string, unknown>;
    return {
      id: s(row.id),
      name: s(row.name, "Member"),
      email: s(row.email),
      phone: row.phone ? s(row.phone) : null,
    };
  });
}

/* -------------------------------- audiences ------------------------------- */

export type AudienceKind = "member" | "all" | "community" | "plan" | "paid" | "free";

export type AudienceOption = { id: string; label: string; count?: number };

/** Communities and clubs available as an audience, largest first. */
export async function listCommunityAudiences(): Promise<AudienceOption[]> {
  if (!supabase) return [];
  const { data } = await supabase
    .from("communities")
    .select("id, name, type")
    .order("name")
    .limit(200);
  const rows = (data ?? []).map((r) => {
    const row = r as Record<string, unknown>;
    return { id: s(row.id), label: s(row.name, "Community"), type: s(row.type) };
  });

  // One grouped count query beats N per-community counts.
  const { data: members } = await supabase
    .from("community_members")
    .select("community_id")
    .limit(20000);
  const counts: Record<string, number> = {};
  for (const m of members ?? []) {
    const cid = s((m as { community_id?: string }).community_id);
    counts[cid] = (counts[cid] ?? 0) + 1;
  }

  return rows
    .map((r) => ({
      id: r.id,
      label: r.type ? `${r.label} · ${r.type}` : r.label,
      count: counts[r.id] ?? 0,
    }))
    .sort((a, b) => (b.count ?? 0) - (a.count ?? 0));
}

/** Plan keys that at least one member actually holds. */
export async function listPlanAudiences(): Promise<AudienceOption[]> {
  if (!supabase) return [];
  const { data } = await supabase
    .from("user_subscriptions")
    .select("plan_key")
    .eq("status", "active")
    .limit(20000);
  const counts: Record<string, number> = {};
  for (const r of data ?? []) {
    const key = s((r as { plan_key?: string }).plan_key);
    if (key) counts[key] = (counts[key] ?? 0) + 1;
  }
  return Object.entries(counts)
    .map(([id, count]) => ({ id, label: id, count }))
    .sort((a, b) => b.count - a.count);
}

/**
 * How many members an audience covers, counted before anything is sent.
 *
 * A broadcast is irreversible, so the size is shown up front rather than
 * discovered from the result.
 */
export async function countAudience(kind: AudienceKind, id: string): Promise<number> {
  if (!supabase) return 0;
  const head = { count: "exact" as const, head: true };

  if (kind === "all") {
    const { count } = await supabase.from("profiles").select("id", head);
    return count ?? 0;
  }
  if (kind === "community") {
    if (!id) return 0;
    const { count } = await supabase
      .from("community_members")
      .select("user_id", head)
      .eq("community_id", id);
    return count ?? 0;
  }
  if (kind === "plan") {
    if (!id) return 0;
    const { count } = await supabase
      .from("user_subscriptions")
      .select("user_id", head)
      .eq("status", "active")
      .eq("plan_key", id);
    return count ?? 0;
  }
  if (kind === "paid") {
    const { count } = await supabase
      .from("user_subscriptions")
      .select("user_id", head)
      .eq("status", "active");
    return count ?? 0;
  }
  if (kind === "free") {
    const [{ count: total }, { count: paid }] = await Promise.all([
      supabase.from("profiles").select("id", head),
      supabase.from("user_subscriptions").select("user_id", head).eq("status", "active"),
    ]);
    return Math.max(0, (total ?? 0) - (paid ?? 0));
  }
  return 0;
}

/* -------------------------------- templates ------------------------------- */

export type NotifyTemplate = {
  eventKey: string;
  eventName: string;
  /** Channels that have an active template tagged to this event. */
  channels: string[];
};

/**
 * Events whose templates are ready to send, with the channels each covers.
 *
 * The fan-out resolves wording per channel from the event tag, so choosing a
 * template here means choosing the event — and this shows which channels would
 * actually have copy rather than falling back to a bare default.
 */
export async function listNotifyTemplates(): Promise<NotifyTemplate[]> {
  if (!supabase) return [];
  const [{ data: events }, { data: templates }] = await Promise.all([
    supabase.from("comm_events").select("key, name, sort_order").order("sort_order"),
    supabase.from("comm_templates").select("event_key, channel").eq("status", "active"),
  ]);

  const byEvent: Record<string, Set<string>> = {};
  for (const t of templates ?? []) {
    const row = t as { event_key?: string; channel?: string };
    const key = s(row.event_key);
    if (!key) continue;
    (byEvent[key] ??= new Set()).add(s(row.channel));
  }

  return (events ?? [])
    .map((e) => {
      const row = e as Record<string, unknown>;
      const key = s(row.key);
      return { eventKey: key, eventName: s(row.name, key), channels: [...(byEvent[key] ?? [])] };
    })
    .filter((e) => e.channels.length > 0);
}

/* -------------------------------- broadcast ------------------------------- */

export type BroadcastProgress = {
  total: number;
  processed: number;
  inAppInserted: number;
  tally: Record<string, { sent: number; skipped: number; failed: number }>;
};

/**
 * Send to a whole segment, paging through the external channels.
 *
 * The in-app rows are written for the entire audience in one insert on the first
 * page; push/email/SMS/WhatsApp are per-member API calls, so the server handles
 * a page at a time and this drives the pages. That means **closing the tab stops
 * the broadcast partway** — `onProgress` reports exactly how far it got, and the
 * in-app notification has already reached everyone regardless.
 */
export async function broadcastNotification(
  input: {
    audience: { kind: Exclude<AudienceKind, "member">; id?: string };
    type: string;
    title: string;
    text: string;
    url?: string;
    event?: string;
    channels: string[];
    priority?: "critical" | "important" | null;
  },
  onProgress?: (p: BroadcastProgress) => void,
): Promise<{ ok: boolean; error?: string; progress?: BroadcastProgress }> {
  if (!supabase) return { ok: false, error: "Service unavailable" };
  const { data: session } = await supabase.auth.getSession();
  const token = session.session?.access_token;
  const base = process.env.NEXT_PUBLIC_SUPABASE_URL;
  if (!base || !token) return { ok: false, error: "Sign in required" };

  const merged: BroadcastProgress = { total: 0, processed: 0, inAppInserted: 0, tally: {} };
  const common = {
    type: input.type,
    title: input.title,
    text: input.text,
    url: input.url || undefined,
    event: input.event || undefined,
    priority: input.priority || undefined,
    channels: ["inapp", ...input.channels],
  };

  const post = async (extra: Record<string, unknown>) => {
    const res = await fetch(`${base}/functions/v1/send-notification`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json",
        apikey:
          process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ||
          process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ||
          "",
      },
      body: JSON.stringify({ ...common, ...extra }),
    });
    const json = (await res.json().catch(() => ({}))) as Record<string, unknown>;
    return { ok: res.ok, status: res.status, json };
  };

  const absorb = (json: Record<string, unknown>) => {
    merged.processed += n(json.processed);
    merged.inAppInserted += n(json.in_app_inserted);
    for (const [ch, t] of Object.entries((json.tally ?? {}) as Record<string, {
      sent?: number; skipped?: number; failed?: number;
    }>)) {
      merged.tally[ch] ??= { sent: 0, skipped: 0, failed: 0 };
      merged.tally[ch].sent += n(t.sent);
      merged.tally[ch].skipped += n(t.skipped);
      merged.tally[ch].failed += n(t.failed);
    }
    onProgress?.({ ...merged, tally: { ...merged.tally } });
  };

  /* First call resolves the audience, writes every in-app row, and hands back
     the remaining work as an explicit list. Paging by numeric offset over a
     re-resolved audience skipped and duplicated members whenever membership
     changed mid-broadcast; a frozen list cannot. */
  let remaining: [string, string][] = [];
  try {
    const { ok, status, json } = await post({ audience: input.audience });
    if (!ok) return { ok: false, error: s(json.error) || `HTTP ${status}`, progress: merged };
    merged.total = n((json.audience as { total?: number } | undefined)?.total);
    absorb(json);
    remaining = Array.isArray(json.targets)
      ? (json.targets as unknown[])
          .map((t) => (Array.isArray(t) ? ([String(t[0]), String(t[1])] as [string, string]) : null))
          .filter((t): t is [string, string] => !!t)
      : [];
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : "Request failed", progress: merged };
  }

  const PAGE = 20;
  while (remaining.length) {
    const page = remaining.slice(0, PAGE);
    remaining = remaining.slice(PAGE);
    try {
      const { ok, status, json } = await post({ targets: page });
      if (!ok) {
        return {
          ok: false,
          error: `${s(json.error) || `HTTP ${status}`} — stopped after ${merged.processed} of ${merged.total}`,
          progress: merged,
        };
      }
      absorb(json);
    } catch (e) {
      return {
        ok: false,
        error: `${e instanceof Error ? e.message : "Request failed"} — stopped after ${merged.processed} of ${merged.total}`,
        progress: merged,
      };
    }
  }

  return { ok: true, progress: merged };
}

export type SendOutcome = {
  ok: boolean;
  error?: string;
  id?: string;
  quietHours?: boolean;
  channels: Record<string, { status: string; detail?: string; vendor?: string }>;
};

/**
 * Send one notification through the real fan-out.
 *
 * Deliberately one recipient at a time. A broadcast to a whole segment needs
 * batching, rate limits and a queue that survives a closed browser tab — none
 * of which exist — so offering a "send to everyone" button here would be the
 * same kind of promise the mock was making.
 */
export async function sendNotification(input: {
  userId: string;
  type: string;
  title: string;
  text: string;
  url?: string;
  event?: string;
  channels: string[];
  priority?: "critical" | "important" | null;
}): Promise<SendOutcome> {
  if (!supabase) return { ok: false, error: "Service unavailable", channels: {} };
  const { data: session } = await supabase.auth.getSession();
  const token = session.session?.access_token;
  const base = process.env.NEXT_PUBLIC_SUPABASE_URL;
  if (!base || !token) return { ok: false, error: "Sign in required", channels: {} };

  try {
    const res = await fetch(`${base}/functions/v1/send-notification`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json",
        apikey:
          process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ||
          process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ||
          "",
      },
      body: JSON.stringify({
        user_id: input.userId,
        type: input.type,
        title: input.title,
        text: input.text,
        url: input.url || undefined,
        event: input.event || undefined,
        priority: input.priority || undefined,
        // "inapp" is implicit; passing it through keeps the caller's intent
        // legible in the response's suppression reasons.
        channels: input.channels,
      }),
    });
    const json = (await res.json().catch(() => ({}))) as Record<string, unknown>;
    if (!res.ok) {
      return { ok: false, error: s(json.error) || `HTTP ${res.status}`, channels: {} };
    }
    return {
      ok: true,
      id: s(json.id),
      quietHours: json.quiet_hours === true,
      channels: (json.channels ?? {}) as SendOutcome["channels"],
    };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : "Request failed", channels: {} };
  }
}
