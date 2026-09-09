"use client";

import Link from "next/link";
import { MapPin, MessageCircle, Users } from "@/components/ui/icons";
import { Avatar } from "@/components/ui/avatar";
import { Chip } from "@/components/ui/badge";
import { communityPathSlug } from "@/lib/entities";
import { OfficialBadge } from "@/components/communities/official-badge";
import { cn } from "@/lib/utils";
import type { Community } from "@/lib/mock";

/* Compact list row — used inside a `card divide-y` container. */
export function CommunityRow({
  community,
  showActivity = false,
  action,
}: {
  community: Community;
  showActivity?: boolean;
  action?: React.ReactNode;
}) {
  const href = `/community/${communityPathSlug(community)}`;
  return (
    <div className="flex items-center gap-3 p-3.5">
      <Avatar name={community.name} src={community.avatarUrl} size={40} shape="squircle" />
      <div className="min-w-0 flex-1">
        <Link href={href} className="flex items-center gap-1 text-[13px] font-bold hover:text-brand">
          <span className="truncate">{community.name}</span>
          <OfficialBadge verified={community.verified} className="size-3.5" />
        </Link>
        <p className="text-[11px] text-ink-3">
          {community.members} members · {community.category}
        </p>
      </div>
      {showActivity && community.activity && (
        <Chip className="hidden bg-community/10 font-semibold text-community sm:inline-flex">
          {community.activity}
        </Chip>
      )}
      {action}
    </div>
  );
}

/* Discover card: enough context to decide before asking someone to join. */
export function CommunityCard({
  community,
  joined = false,
  action,
}: {
  community: Community;
  /** Makes returning communities read as a place to continue, not another ad to join. */
  joined?: boolean;
  action?: React.ReactNode;
}) {
  const href = `/community/${communityPathSlug(community)}`;
  return (
    <div className="card card-hover group overflow-hidden">
      <div className={cn("relative h-20 overflow-hidden bg-gradient-to-br", community.grad)}>
        {community.coverUrl ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={community.coverUrl} alt="" className="absolute inset-0 size-full object-cover" />
        ) : null}
        <span className="absolute right-2.5 top-2.5 inline-flex items-center gap-1 rounded-full bg-card/90 px-2 py-1 text-[10px] font-bold text-ink-2 shadow-sm backdrop-blur">
          {joined ? (
            <>
              <span className="size-1.5 rounded-full bg-community" aria-hidden /> Joined
            </>
          ) : (
            <>{community.membership || "Public"}</>
          )}
        </span>
      </div>
      <div className="p-3.5 pt-0">
        <Avatar
          name={community.name}
          src={community.avatarUrl}
          size={44}
          shape="squircle"
          className="-mt-5 ring-4 ring-card"
        />
        <Link href={href} className="mt-2 flex items-center gap-1 text-sm font-bold transition group-hover:text-community">
          <span className="truncate">{community.name}</span>
          <OfficialBadge verified={community.verified} />
        </Link>
        <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-ink-3">
          <span className="inline-flex items-center gap-1">
            <Users className="size-3" /> {community.members} members
          </span>
          {community.location ? (
            <span className="inline-flex items-center gap-1">
              <MapPin className="size-3" /> {community.location}
            </span>
          ) : null}
        </div>
        <p className="mt-2 line-clamp-2 min-h-9 text-[12px] leading-relaxed text-ink-2">
          {community.blurb || `Connect with people working in ${community.category || "this field"} and exchange practical business advice.`}
        </p>
        <div className="mt-2 flex min-w-0 items-center gap-1.5 rounded-lg bg-community/8 px-2 py-1.5 text-[10.5px] font-semibold text-community">
          {community.activity || community.online ? (
            <>
              <span className="size-1.5 shrink-0 rounded-full bg-community" aria-hidden />
              <span className="truncate">
                {community.activity || `${community.online} online now`}
              </span>
            </>
          ) : (
            <>
              <MessageCircle className="size-3 shrink-0" />
              <span className="truncate">Open for practical conversations</span>
            </>
          )}
        </div>
        {action && <div className="mt-3">{action}</div>}
      </div>
    </div>
  );
}
