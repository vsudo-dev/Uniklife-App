"use client";

import Link from "next/link";
import { Users } from "lucide-react";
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

/* Discover card with gradient header. */
export function CommunityCard({
  community,
  action,
}: {
  community: Community;
  action?: React.ReactNode;
}) {
  const href = `/community/${communityPathSlug(community)}`;
  return (
    <div className="card card-hover overflow-hidden">
      <div className={cn("relative h-16 overflow-hidden bg-gradient-to-br", community.grad)}>
        {community.coverUrl ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={community.coverUrl} alt="" className="absolute inset-0 size-full object-cover" />
        ) : null}
      </div>
      <div className="p-3.5 pt-0">
        <Avatar name={community.name} src={community.avatarUrl} size={44} shape="squircle" className="-mt-5 ring-4 ring-card" />
        <Link href={href} className="mt-2 flex items-center gap-1 text-sm font-bold hover:text-brand">
          <span className="truncate">{community.name}</span>
          <OfficialBadge verified={community.verified} />
        </Link>
        <p className="mt-0.5 flex items-center gap-1 text-[11px] text-ink-3">
          <Users className="size-3" />
          {community.members} members · {community.category}
        </p>
        {action && <div className="mt-3">{action}</div>}
      </div>
    </div>
  );
}
