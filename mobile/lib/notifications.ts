/**
 * Notifications — same Supabase table as web.
 * Schema: type, text, actor_id, actions, priority, entity_*, read, created_at
 * (NOT title/body — that was why the mobile page stayed empty/broken).
 *
 * Retention: 15 days. Tap-to-open deletes the row.
 */
import { supabase } from "@/lib/supabase";
import { profilePath } from "@/lib/profiles";

export const NOTICE_TTL_DAYS = 15;

export type NoticeAction =
  | "connect"
  | "decline"
  | "quote"
  | "view"
  | "reply"
  | "pay"
  | "review"
  | "chat";

export type NoticeType =
  | "connection"
  /* Retired with the marketplace, but notices of this type are still sitting in
     the database from before it went. The type has to keep naming them or the
     rows cannot be read at all; nothing creates a new one. */
  | "marketplace"
  | "business"
  | "event"
  | "community"
  | "system"
  | "security"
  | "payment"
  | "learning"
  | "ai";

export type LiveNotice = {
  id: string;
  type: NoticeType;
  text: string;
  time: string;
  createdAt: string;
  read: boolean;
  actor?: string;
  actorId?: string;
  actorHandle?: string;
  actorAvatar?: string;
  actions?: NoticeAction[];
  priority?: "critical" | "important";
  entityType?: string;
  entityId?: string;
};

type Row = Record<string, unknown>;
const s = (v: unknown, fallback = "") => (typeof v === "string" ? v : fallback);

function noticeCutoffIso(days = NOTICE_TTL_DAYS): string {
  return new Date(Date.now() - days * 24 * 60 * 60 * 1000).toISOString();
}

function relTime(iso: string): string {
  if (!iso) return "";
  const t = new Date(iso).getTime();
  if (!Number.isFinite(t)) return "";
  const sec = Math.max(0, Math.floor((Date.now() - t) / 1000));
  if (sec < 60) return "just now";
  const min = Math.floor(sec / 60);
  if (min < 60) return `${min}m`;
  const hr = Math.floor(min / 60);
  if (hr < 24) return `${hr}h`;
  const d = Math.floor(hr / 24);
  if (d < 15) return `${d}d`;
  return `${d}d`;
}

function mapRow(r: Row): LiveNotice {
  const actor = (r.actor ?? null) as Row | null;
  const actions = (Array.isArray(r.actions) ? r.actions : []).filter(
    (a): a is NoticeAction => typeof a === "string",
  );
  const actorId = s(r.actor_id) || (actor ? s(actor.id) : "") || undefined;
  return {
    id: s(r.id),
    type: (s(r.type, "system") as NoticeType) || "system",
    text: s(r.text),
    createdAt: s(r.created_at),
    time: relTime(s(r.created_at)),
    read: r.read === true,
    actor: actor ? s(actor.name) || undefined : undefined,
    actorId: actorId || undefined,
    actorHandle: actor ? s(actor.handle) || undefined : undefined,
    actorAvatar: actor ? s(actor.avatar_url) || undefined : undefined,
    actions: actions.length ? actions : undefined,
    priority: (s(r.priority) || undefined) as LiveNotice["priority"],
    entityType: s(r.entity_type) || undefined,
    entityId: s(r.entity_id) || undefined,
  };
}

/** Purge this user's rows older than 15 days (RLS-scoped). */
export async function purgeExpiredNotices(userId: string): Promise<void> {
  const sb = supabase;
  if (!sb || !userId) return;
  const cutoff = noticeCutoffIso();
  try {
    await sb
      .from("notifications")
      .delete()
      .eq("user_id", userId)
      .lt("created_at", cutoff);
  } catch {
    /* offline */
  }
}

export async function loadMyNotifications(userId: string): Promise<{
  notices: LiveNotice[];
  error?: string;
}> {
  const sb = supabase;
  if (!sb) return { notices: [], error: "Not connected" };
  if (!userId) return { notices: [] };

  await purgeExpiredNotices(userId);

  const { data, error } = await sb
    .from("notifications")
    .select("*, actor:profiles!notifications_actor_id_fkey(id, name, handle, avatar_url)")
    .eq("user_id", userId)
    .gte("created_at", noticeCutoffIso())
    .order("created_at", { ascending: false })
    .limit(50);

  if (error) return { notices: [], error: error.message };
  return { notices: (data ?? []).map((r) => mapRow(r as Row)) };
}

export async function deleteNotice(
  userId: string,
  id: string,
): Promise<{ error?: string }> {
  const sb = supabase;
  if (!sb || !userId || !id) return { error: "Missing auth" };
  if (!/^[0-9a-f-]{36}$/i.test(id)) return {};
  const { error } = await sb
    .from("notifications")
    .delete()
    .eq("id", id)
    .eq("user_id", userId);
  return error ? { error: error.message } : {};
}

export async function markAllNoticesRead(
  userId: string,
): Promise<{ error?: string }> {
  const sb = supabase;
  if (!sb || !userId) return { error: "Missing auth" };
  const { error } = await sb
    .from("notifications")
    .update({ read: true })
    .eq("user_id", userId)
    .eq("read", false);
  return error ? { error: error.message } : {};
}

/* ------------------------------ presentation ----------------------------- */

export type NoticeTone = "blue" | "violet" | "coral" | "mint" | "amber";

/** Icon, gradient tone and a fallback title per notice - one map for the banner and the list. */
export function noticeMeta(n: Pick<LiveNotice, "type" | "entityType">): {
  icon: string;
  tone: NoticeTone;
  label: string;
} {
  const et = (n.entityType || "").toLowerCase();
  if (et === "chat" || et === "message" || et === "conversation")
    return { icon: "chatbubble-ellipses", tone: "blue", label: "New message" };
  if (et === "post") return { icon: "heart", tone: "coral", label: "Your post" };
  switch (n.type) {
    case "connection":
      return { icon: "person-add", tone: "blue", label: "New connection" };
    case "business":
      return { icon: "briefcase", tone: "amber", label: "Business" };
    case "event":
      return { icon: "calendar", tone: "coral", label: "Events" };
    case "community":
      return { icon: "people", tone: "mint", label: "Community" };
    case "security":
      return { icon: "shield-half", tone: "coral", label: "Security alert" };
    case "payment":
      return { icon: "card", tone: "mint", label: "Payments" };
    case "learning":
      return { icon: "school", tone: "violet", label: "Learning" };
    case "ai":
      return { icon: "sparkles", tone: "violet", label: "AI assistant" };
    default:
      return { icon: "notifications", tone: "blue", label: "Uniklife" };
  }
}

/** Relative time, recomputed at render so a banner or an old list does not freeze at "just now". */
export function noticeAgo(iso: string): string {
  return relTime(iso);
}

/**
 * Fill in the actor on a realtime notice.
 *
 * The realtime payload is the bare row, so a live banner could only ever say
 * "New connection" rather than who did it. One small profile read fixes that.
 */
export async function hydrateNoticeActor(n: LiveNotice): Promise<LiveNotice> {
  const sb = supabase;
  if (!sb || !n.actorId || n.actor) return n;
  try {
    const { data } = await sb
      .from("profiles")
      .select("name, handle, avatar_url")
      .eq("id", n.actorId)
      .maybeSingle();
    if (!data) return n;
    const r = data as Row;
    return {
      ...n,
      actor: s(r.name) || undefined,
      actorHandle: s(r.handle) || undefined,
      actorAvatar: s(r.avatar_url) || undefined,
    };
  } catch {
    return n;
  }
}

/** Mark one notice read (banner tap / tray tap) so the badge stays honest. */
export async function markNoticeRead(userId: string, id: string): Promise<void> {
  const sb = supabase;
  if (!sb || !userId || !/^[0-9a-f-]{36}$/i.test(id)) return;
  try {
    await sb.from("notifications").update({ read: true }).eq("id", id).eq("user_id", userId);
  } catch {
    /* offline */
  }
}

function actorProfileHref(n: Pick<LiveNotice, "actorId" | "actorHandle">): string {
  return profilePath({
    id: n.actorId,
    handle: n.actorHandle,
  });
}

/** Resolve deep link for a notice (mirrors web notice-links). */
export function noticeHref(n: LiveNotice): string {
  try {
    const et = (n.entityType || "").toLowerCase().trim();
    const eid = (n.entityId || "").trim();

    if (et && eid) {
      switch (et) {
        case "event":
          return `/event/${encodeURIComponent(eid)}`;
        case "business":
          return `/business/${encodeURIComponent(eid)}`;
        case "community":
          return `/community/${encodeURIComponent(eid)}`;
        case "course":
        case "learning":
          return `/course/${encodeURIComponent(eid)}`;
        case "post":
          return `/post/${encodeURIComponent(eid)}`;
        /* Every message notice is written by trg_notify_message with
           entity_type = chat and the conversation id. This case was missing, so
           the switch fell through to the TYPE fallback - and message notices are
           type connection - which opened the SENDER profile instead of the
           conversation. */
        case "chat":
        case "message":
        case "conversation":
          return /^[0-9a-f-]{36}$/i.test(eid)
            ? `/chat/${encodeURIComponent(eid)}`
            : "/messages";
        case "enquiry":
          return "/messages";
        case "profile":
        case "user":
        case "person":
          return actorProfileHref({ actorId: eid, actorHandle: n.actorHandle });
        case "connection":
          return n.actorId || n.actorHandle
            ? actorProfileHref(n)
            : "/directory";
        case "payment":
        case "invoice":
        case "subscription":
        case "billing":
          return "/settings";
        case "security":
          return "/settings";
        default:
          break;
      }
    }

    switch (n.type) {
      case "connection":
        return n.actorId || n.actorHandle
          ? actorProfileHref(n)
          : "/directory";
      case "event":
        return eid ? `/event/${encodeURIComponent(eid)}` : "/events";
      case "business":
        return eid ? `/business/${encodeURIComponent(eid)}` : "/directory";
      case "community":
        return eid ? `/community/${encodeURIComponent(eid)}` : "/communities";
      case "learning":
        return eid ? `/course/${encodeURIComponent(eid)}` : "/learning";
      case "payment":
      case "security":
        return "/settings";
      case "ai":
        return "/ai";
      case "system":
        return "/home";
      default:
        return "";
    }
  } catch {
    return "";
  }
}

/* ------------------------------ live updates ----------------------------- */

/**
 * Unread count for the bell badge.
 *
 * There was no badge anywhere, so the only way to discover a new notification
 * was to open the screen and look.
 */
export async function countUnreadNotices(userId: string): Promise<number> {
  const sb = supabase;
  if (!sb || !userId) return 0;
  const { count } = await sb
    .from("notifications")
    .select("id", { count: "exact", head: true })
    .eq("user_id", userId)
    .eq("read", false)
    .gte("created_at", noticeCutoffIso());
  return typeof count === "number" ? count : 0;
}

/**
 * Stream new notifications for this user.
 *
 * `notifications` is already in the supabase_realtime publication and the
 * send-notification edge function's comment says "Realtime pushes the row to the
 * signed-in client" — but nothing on mobile ever subscribed, so a new
 * notification only appeared after leaving and re-entering the screen.
 *
 * Returns an unsubscribe function. The topic is uniquified because
 * supabase.channel() hands back the cached instance for a repeated topic, and
 * adding callbacks to an already-subscribed channel throws on remount.
 */
export function subscribeMyNotifications(
  userId: string,
  onInsert: (notice: LiveNotice) => void,
): () => void {
  const sb = supabase;
  if (!sb || !userId) return () => {};

  const channel = sb
    .channel(`notifications-${userId}-${Date.now()}`)
    .on(
      "postgres_changes",
      {
        event: "INSERT",
        schema: "public",
        table: "notifications",
        filter: `user_id=eq.${userId}`,
      },
      (payload) => {
        if (!payload.new) return;
        // The realtime payload carries the row only — no joined actor profile —
        // so mapRow yields the notice without actor name/avatar. That is fine
        // for the badge and the toast; the next full load fills the actor in.
        onInsert(mapRow(payload.new as Row));
      },
    )
    .subscribe();

  return () => {
    void sb.removeChannel(channel);
  };
}
