"use client";

import { useEffect, useRef, useState } from "react";
import { Check, Clock3, Heart, Loader2, Ticket, UserMinus, UserPlus, X } from "@/components/ui/icons";
import { btn } from "@/components/ui/button";
import {
  acceptConnectionByName,
  declineConnection,
  getConnStatus,
  requestConnection,
  revokeConnection,
  setEventRsvp,
  toggleEnroll,
  toggleJoin,
  useStore,
  type ConnState,
} from "@/lib/store";
import { cn } from "@/lib/utils";

function useConnectionStatus(name: string, profileId?: string | null): ConnState {
  return useStore((s) => getConnStatus(s.conn, name, profileId));
}

export function ConnectButton({
  name,
  profileId,
  size = "sm",
  full,
}: {
  name: string;
  /** Prefer UUID when known so the request always resolves remotely. */
  profileId?: string | null;
  size?: "sm" | "md";
  full?: boolean;
}) {
  const authUser = useStore((s) => s.authUser);
  const meName = useStore((s) => s.userProfile.name);
  const live = useStore((s) => s.live);
  const status = useConnectionStatus(name, profileId);
  const opts = { profileId };

  const nameLc = name.trim().toLowerCase();
  const isSelf =
    (!!profileId && !!authUser?.id && profileId === authUser.id) ||
    (!!nameLc &&
      ((!!meName && nameLc === meName.trim().toLowerCase()) ||
        (!!authUser?.name && nameLc === authUser.name.trim().toLowerCase())));

  if (isSelf) {
    return (
      <span
        className={cn(
          "inline-flex items-center gap-1 rounded-full bg-card-2 px-2.5 py-1 text-[11px] font-bold text-ink-3",
          full && "w-full justify-center",
        )}
      >
        You
      </span>
    );
  }

  // Wait for live conn map before showing Connect / Connected (kills flash)
  if (authUser?.id && !live) {
    return (
      <button
        type="button"
        disabled
        className={btn("soft", size, cn(full && "w-full", "opacity-70"))}
      >
        <Loader2 className="size-3.5 animate-spin" /> Checking…
      </button>
    );
  }

  if (status === "connected") {
    return (
      <button
        type="button"
        title="Disconnect"
        onClick={() => void revokeConnection(name, opts)}
        className={btn("soft", size, cn(full && "w-full"))}
      >
        <Check className="size-3.5" /> Connected
      </button>
    );
  }

  if (status === "requested") {
    return (
      <button
        type="button"
        title="Withdraw connection request"
        onClick={() => void revokeConnection(name, opts)}
        className={btn("outline", size, cn(full && "w-full"))}
      >
        <UserMinus className="size-3.5" /> Revoke request
      </button>
    );
  }

  if (status === "incoming") {
    return (
      <div className={cn("flex items-center gap-1.5", full && "w-full")}>
        <button
          type="button"
          onClick={() => void acceptConnectionByName(name, opts)}
          className={btn("primary", size, cn(full && "min-w-0 flex-1"))}
        >
          <UserPlus className="size-3.5" /> Accept
        </button>
        <button
          type="button"
          title="Decline request"
          onClick={() => void declineConnection(name, opts)}
          className={btn("outline", size, "shrink-0")}
        >
          <X className="size-3.5" /> Decline
        </button>
      </div>
    );
  }

  return (
    <button
      type="button"
      onClick={() => requestConnection(name, opts)}
      className={btn("primary", size, cn(full && "w-full"))}
    >
      <UserPlus className="size-3.5" /> Connect
    </button>
  );
}

/** Compact status strip: connected (once after connect) / pending / incoming / not connected. */
export function ConnectionStatusBar({
  name,
  profileId,
  className,
}: {
  name: string;
  profileId?: string | null;
  className?: string;
}) {
  const authUser = useStore((s) => s.authUser);
  const live = useStore((s) => s.live);
  const status: ConnState = useConnectionStatus(name, profileId);
  const opts = { profileId };
  /**
   * Only show the green "You are connected" strip right after the user accepts
   * or completes a request in this session. Hidden on refresh / remote hydrate
   * (none → connected) so it does not stay forever under the profile header.
   */
  const prevStatus = useRef<ConnState | null>(null);
  const [showConnectedBanner, setShowConnectedBanner] = useState(false);

  useEffect(() => {
    const prev = prevStatus.current;
    if (status === "connected" && (prev === "incoming" || prev === "requested")) {
      setShowConnectedBanner(true);
    }
    if (status !== "connected") {
      setShowConnectedBanner(false);
    }
    // Don't treat boot null→connected as a "just connected" moment
    if (prev === null && status === "connected") {
      setShowConnectedBanner(false);
    }
    prevStatus.current = status;
  }, [status]);

  // Signed-in but conn map not loaded yet — avoid false "Not connected" flash
  if (authUser?.id && !live) {
    return (
      <div
        className={cn(
          "flex items-center gap-2 rounded-xl border border-line/70 bg-card-2/60 px-3 py-2.5 text-[12px] font-semibold text-ink-3",
          className,
        )}
        role="status"
      >
        <Loader2 className="size-3.5 shrink-0 animate-spin" />
        Checking connection…
      </div>
    );
  }

  if (status === "connected") {
    if (!showConnectedBanner) return null;
    return (
      <div
        className={cn(
          "flex flex-wrap items-center justify-between gap-2 rounded-xl border border-success/25 bg-success/10 px-3 py-2.5 text-[12px] font-semibold text-success",
          className,
        )}
        role="status"
      >
        <span className="inline-flex items-center gap-1.5">
          <Check className="size-3.5 shrink-0" />
          You are connected with {name}
        </span>
        <button
          type="button"
          onClick={() => void revokeConnection(name, opts)}
          className="text-[11px] font-bold text-ink-2 underline-offset-2 hover:underline"
        >
          Disconnect
        </button>
      </div>
    );
  }

  if (status === "requested") {
    return (
      <div
        className={cn(
          "flex flex-wrap items-center justify-between gap-2 rounded-xl border border-brand/20 bg-brand/10 px-3 py-2.5 text-[12px] font-semibold text-brand",
          className,
        )}
        role="status"
      >
        <span className="inline-flex items-center gap-1.5">
          <Clock3 className="size-3.5 shrink-0" />
          Request pending — {name} hasn&apos;t accepted yet
        </span>
        <button
          type="button"
          onClick={() => void revokeConnection(name, opts)}
          className="inline-flex items-center gap-1 rounded-lg border border-brand/25 bg-card px-2 py-1 text-[11px] font-bold text-ink transition hover:bg-card-2"
        >
          <UserMinus className="size-3" /> Revoke
        </button>
      </div>
    );
  }

  if (status === "incoming") {
    return (
      <div
        className={cn(
          "flex flex-wrap items-center justify-between gap-2 rounded-xl border border-ai/25 bg-ai/10 px-3 py-2.5 text-[12px] font-semibold text-ai",
          className,
        )}
        role="status"
      >
        <span className="inline-flex items-center gap-1.5">
          <UserPlus className="size-3.5 shrink-0" />
          {name} wants to connect with you
        </span>
        <span className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => void acceptConnectionByName(name, opts)}
            className={btn("primary", "sm")}
          >
            Accept
          </button>
          <button
            type="button"
            onClick={() => void declineConnection(name, opts)}
            className={btn("outline", "sm")}
          >
            Decline
          </button>
        </span>
      </div>
    );
  }

  // Guests / truly not connected
  if (!authUser?.id) {
    return null;
  }

  return (
    <div
      className={cn(
        "flex flex-wrap items-center justify-between gap-2 rounded-xl border border-line/70 bg-card-2/80 px-3 py-2.5 text-[12px] font-semibold text-ink-2",
        className,
      )}
      role="status"
    >
      <span className="inline-flex items-center gap-1.5">
        <UserPlus className="size-3.5 shrink-0 text-ink-3" />
        Not connected with {name}
      </span>
      <button
        type="button"
        onClick={() => requestConnection(name, opts)}
        className={btn("primary", "sm")}
      >
        Connect
      </button>
    </div>
  );
}

/**
 * Event RSVP — Interested / Going / clear.
 * `compact` = single primary CTA for tight cards (no cramped two-button wrap).
 * `full` = stretch primary on detail / featured rows.
 */
export function RegisterButton({
  id,
  full,
  compact,
}: {
  id: string;
  full?: boolean;
  /** Card-friendly: one primary action + icon secondary */
  compact?: boolean;
}) {
  const going = useStore((s) => !!s.registered[id]);
  const interested = useStore((s) => !!s.eventInterested[id]);

  const row = cn(
    "flex items-center gap-1.5",
    full && "w-full min-w-0",
    compact && "w-full min-w-0",
  );

  /* Compact card control — avoids two wide labels fighting for space */
  if (compact) {
    if (going) {
      return (
        <div className={row}>
          <button
            type="button"
            onClick={() => void setEventRsvp(id, null)}
            title="Cancel RSVP"
            className={btn("soft", "sm", "min-h-9 min-w-0 flex-1")}
          >
            <Check className="size-3.5 shrink-0 text-success" />
            <span className="truncate">You're going</span>
          </button>
        </div>
      );
    }
    if (interested) {
      return (
        <div className={row}>
          <button
            type="button"
            onClick={() => void setEventRsvp(id, "going")}
            className={btn("events", "sm", "min-h-9 min-w-0 flex-1")}
          >
            <Ticket className="size-3.5 shrink-0" />
            <span className="truncate">Going</span>
          </button>
          <button
            type="button"
            onClick={() => void setEventRsvp(id, null)}
            title="Remove interest"
            aria-label="Remove interest"
            className={btn("soft", "sm", "min-h-9 shrink-0 px-2.5")}
          >
            <Heart className="size-3.5 fill-events text-events" />
          </button>
        </div>
      );
    }
    return (
      <div className={row}>
        <button
          type="button"
          onClick={() => void setEventRsvp(id, "going")}
          className={btn("events", "sm", "min-h-9 min-w-0 flex-1")}
        >
          <Ticket className="size-3.5 shrink-0" />
          <span className="truncate">Going</span>
        </button>
        <button
          type="button"
          onClick={() => void setEventRsvp(id, "interested")}
          title="Mark interested"
          aria-label="Mark interested"
          className={btn("outline", "sm", "min-h-9 shrink-0 px-2.5")}
        >
          <Heart className="size-3.5" />
        </button>
      </div>
    );
  }

  if (going) {
    return (
      <div className={row}>
        <button
          type="button"
          onClick={() => void setEventRsvp(id, null)}
          title="Cancel RSVP"
          className={btn("soft", "sm", cn("min-h-9 min-w-0", full && "flex-1"))}
        >
          <Check className="size-3.5 shrink-0 text-success" />
          <span className="truncate">You're going</span>
        </button>
        <button
          type="button"
          onClick={() => void setEventRsvp(id, "interested")}
          className={btn("outline", "sm", "min-h-9 shrink-0")}
        >
          Interested
        </button>
      </div>
    );
  }

  if (interested) {
    return (
      <div className={row}>
        <button
          type="button"
          onClick={() => void setEventRsvp(id, "going")}
          className={btn("events", "sm", cn("min-h-9 min-w-0", full && "flex-1"))}
        >
          <Ticket className="size-3.5 shrink-0" />
          <span className="truncate">Going</span>
        </button>
        <button
          type="button"
          onClick={() => void setEventRsvp(id, null)}
          title="Remove interest"
          className={btn("soft", "sm", "min-h-9 shrink-0")}
        >
          <Heart className="size-3.5 shrink-0 fill-events text-events" />
          <span className="truncate">Interested</span>
        </button>
      </div>
    );
  }

  return (
    <div className={row}>
      <button
        type="button"
        onClick={() => void setEventRsvp(id, "going")}
        className={btn("events", "sm", cn("min-h-9 min-w-0", full && "flex-1"))}
      >
        <Ticket className="size-3.5 shrink-0" />
        <span className="truncate">Going</span>
      </button>
      <button
        type="button"
        onClick={() => void setEventRsvp(id, "interested")}
        className={btn("outline", "sm", "min-h-9 shrink-0")}
      >
        <Heart className="size-3.5 shrink-0" />
        <span className="truncate">Interested</span>
      </button>
    </div>
  );
}

export function EnrollButton({ id }: { id: string }) {
  const enrolled = useStore((s) => !!s.enrolled[id]);
  return (
    <button onClick={() => toggleEnroll(id)} className={btn(enrolled ? "soft" : "learn", "sm")}>
      {enrolled ? (
        <>
          <Check className="size-3.5" /> Enrolled
        </>
      ) : (
        "Enroll"
      )}
    </button>
  );
}

export function JoinButton({
  id,
  full,
  label = "Join",
  joinedLabel = "Joined",
}: {
  id: string;
  full?: boolean;
  label?: string;
  joinedLabel?: string;
}) {
  const joined = useStore((s) => !!s.joined[id]);
  return (
    <button
      type="button"
      onClick={() => toggleJoin(id)}
      className={btn(joined ? "soft" : "community", "sm", cn(full && "w-full"))}
    >
      {joined ? (
        <>
          <Check className="size-3.5" /> {joinedLabel}
        </>
      ) : (
        label
      )}
    </button>
  );
}

/** Join if not a member; otherwise opens the community (caller wraps with Link if needed). */
export function OpenOrJoinButton({ id, full }: { id: string; full?: boolean }) {
  const joined = useStore((s) => !!s.joined[id]);
  if (joined) {
    return (
      <span className={btn("soft", "sm", cn(full && "w-full", "pointer-events-none"))}>
        <Check className="size-3.5" /> Joined
      </span>
    );
  }
  return (
    <button
      type="button"
      onClick={() => toggleJoin(id)}
      className={btn("community", "sm", cn(full && "w-full"))}
    >
      Join
    </button>
  );
}
