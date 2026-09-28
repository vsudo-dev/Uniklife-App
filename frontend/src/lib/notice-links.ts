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
        case "business":
          return `/business/${encodeURIComponent(eid)}`;
        case "community":
          return `/community/${encodeURIComponent(eid)}`;
        case "course":
        case "learning":
          return `/course/${encodeURIComponent(eid)}`;
        case "post":
          return `/post/${encodeURIComponent(eid)}`;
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
        return "/";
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
        return noticeHref(n);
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

/**
 * Does this notice still lead anywhere?
 *
 * Two different reasons a notice can be a dead link, and they are not the same
 * kind of dead.
 *
 * Learning is SWITCHABLE. Its pages exist; an admin has turned the section off.
 * So it is asked about at call time, and a notice becomes tappable again the
 * moment the section comes back.
 *
 * The marketplace is GONE — the product, RFQ and marketplace pages were all
 * deleted with the feature. No setting brings them back, so those notices are
 * dead permanently and are judged here rather than passed in. Rows for them
 * still sit in the database from before the removal, which is exactly why this
 * check has to keep naming them long after the code that created them left.
 *
 * Lives here, next to the routing it mirrors, because three places need the
 * same answer and they must not drift: the inbox that lists notices, and the
 * topbar and sidebar badges that count them. A badge counting rows the inbox
 * hides is a number the member cannot clear by any action available to them.
 *
 * Kept pure — the learning switch is passed in — so the badge components can
 * call it without this module reaching for a hook.
 */
const REMOVED_ENTITIES = new Set([
  "product",
  "rfq",
  "requirement",
  "quotation",
  "quote",
  "marketplace",
]);

export function noticeLeadsSomewhere(
  n: Pick<Notice, "type" | "entityType" | "entityId" | "actorId" | "actorHandle" | "actor">,
  surfaces: { learning: boolean; communities?: boolean },
): boolean {
  const entity = (n.entityType || "").toLowerCase().trim();

  /* Left over from the marketplace. Nowhere to send anyone. */
  if (REMOVED_ENTITIES.has(entity) || n.type === "marketplace") return false;

  if (
    !surfaces.learning &&
    (n.type === "learning" || entity === "course" || entity === "learning")
  ) {
    return false;
  }
  /* Communities is held back (opt-in). A notice whose only destination is a
     community page would open a section that does not exist for members. */
  if (surfaces.communities === false && noticeHref(n).startsWith("/communit")) {
    return false;
  }
  return true;
}
