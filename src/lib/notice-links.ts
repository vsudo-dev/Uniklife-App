import type { Notice, NoticeAction } from "@/lib/mock";

function actorProfilePath(n: {
  actorId?: string;
  actorHandle?: string;
}): string {
  const handle = (n.actorHandle || "").trim().replace(/^@+/, "");
  if (handle) return `/profile/${encodeURIComponent(handle)}`;
  if (n.actorId && /^[0-9a-f-]{36}$/i.test(n.actorId)) {
    return `/profile/${n.actorId}`;
  }
  return "/explore";
}

/**
 * Resolve where a notification should navigate.
 * Prefers entity_type + entity_id from Supabase; falls back by notice type.
 * Pure module (no client/store imports) to avoid circular/runtime crashes.
 */
export function noticeHref(
  n: Pick<
    Notice,
    "type" | "entityType" | "entityId" | "actorId" | "actorHandle" | "actor"
  >,
): string {
  try {
    const et = (n.entityType || "").toLowerCase().trim();
    const eid = (n.entityId || "").trim();

    if (et && eid) {
      switch (et) {
        case "event":
          return `/event/${encodeURIComponent(eid)}`;
        case "product":
          return `/product/${encodeURIComponent(eid)}`;
        case "business":
          return `/business/${encodeURIComponent(eid)}`;
        case "community":
          return `/community/${encodeURIComponent(eid)}`;
        case "course":
        case "learning":
          return `/course/${encodeURIComponent(eid)}`;
        case "post":
          return `/post/${encodeURIComponent(eid)}`;
        case "rfq":
        case "requirement":
          return "/marketplace";
        case "enquiry":
        case "message":
        case "conversation":
          return "/messages";
        case "profile":
        case "user":
        case "person":
          return actorProfilePath({ actorId: eid, actorHandle: n.actorHandle });
        case "connection":
          return n.actorId || n.actorHandle
            ? actorProfilePath(n)
            : "/explore";
        case "payment":
        case "invoice":
        case "subscription":
        case "billing":
          return "/billing";
        case "security":
          return "/settings";
        default:
          break;
      }
    }

    switch (n.type) {
      case "connection":
        return n.actorId || n.actorHandle || n.actor
          ? actorProfilePath(n)
          : "/explore";
      case "event":
        return eid ? `/event/${encodeURIComponent(eid)}` : "/events";
      case "marketplace":
        return eid ? `/product/${encodeURIComponent(eid)}` : "/marketplace";
      case "business":
        return eid ? `/business/${encodeURIComponent(eid)}` : "/directory";
      case "community":
        return eid ? `/community/${encodeURIComponent(eid)}` : "/communities";
      case "learning":
        return eid ? `/course/${encodeURIComponent(eid)}` : "/learning";
      case "payment":
        return "/billing";
      case "security":
        return "/settings";
      case "ai":
        return "/ai";
      case "system":
        return "/home";
      default:
        return "/notifications";
    }
  } catch {
    return "/notifications";
  }
}

/** Best route for a specific action button (View, Quote, Pay, …). */
export function noticeActionHref(
  n: Pick<
    Notice,
    "type" | "entityType" | "entityId" | "actorId" | "actorHandle" | "actor"
  >,
  action: NoticeAction,
): string {
  try {
    switch (action) {
      case "chat":
      case "reply":
        return "/messages";
      case "pay":
        return "/billing";
      case "quote":
        return n.entityType === "rfq" || n.entityType === "requirement"
          ? "/marketplace"
          : noticeHref(n);
      case "review":
      case "view":
      case "connect":
      case "decline":
      default:
        return noticeHref(n);
    }
  } catch {
    return "/notifications";
  }
}
