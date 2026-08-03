"use client";

import Link from "next/link";
import { Avatar } from "@/components/ui/avatar";
import { Verified } from "@/components/ui/badge";
import { ConnectButton } from "@/components/actions/buttons";
import type { Person } from "@/lib/mock";
import { profilePath } from "@/lib/profiles";

/* A person + a connect action. `row` for rails, `card` for grids.
   Links use @handle under the hood — never show the username in feed/suggestions. */
export function PersonCard({
  person,
  variant = "card",
}: {
  person: Person;
  variant?: "card" | "row";
}) {
  const href = profilePath({
    id: person.id,
    handle: person.handle,
    name: person.name,
  });

  if (variant === "row") {
    return (
      <div className="flex items-center gap-2.5">
        <Link
          href={href}
          aria-label={`View ${person.name}'s profile`}
          className="rounded-full focus-visible:ring-2 focus-visible:ring-brand/40 focus-visible:outline-none"
        >
          <Avatar name={person.name} src={person.avatarUrl} size={38} />
        </Link>
        <span className="min-w-0 flex-1">
          <Link href={href} className="flex items-center gap-1 text-[13px] font-semibold transition hover:text-brand">
            <span className="truncate">{person.name}</span>
            {person.verified && <Verified className="size-3.5" />}
          </Link>
          <span className="block truncate text-[11px] text-ink-3">
            {person.company}
            {person.mutuals ? ` · ${person.mutuals} mutual` : ""}
          </span>
        </span>
        <ConnectButton name={person.name} profileId={person.id} />
      </div>
    );
  }

  /*
    A grid of these has to line up, and the thing that varies between members is
    the subtitle: two lines for "Business Owner, ZUNAX ENERGY PRODUCTS LLP", one
    for "Founder", none for a member who has filled in neither. So the subtitle
    gets a fixed two-line slot, the card stretches to the row's height, and the
    button is pushed to the bottom — Connect then sits on one line across the
    row whatever each person happens to have on their profile.
  */
  return (
    <div className="card card-hover flex h-full flex-col items-center p-4 text-center">
      <Link
        href={href}
        aria-label={`View ${person.name}'s profile`}
        className="rounded-full focus-visible:ring-2 focus-visible:ring-brand/40 focus-visible:outline-none"
      >
        <Avatar name={person.name} src={person.avatarUrl} size={56} />
      </Link>
      <Link
        href={href}
        className="mt-2.5 flex max-w-full items-center gap-1 text-[13px] font-bold transition hover:text-brand"
      >
        <span className="truncate">{person.name}</span>
        {person.verified && <Verified className="size-3.5 shrink-0" />}
      </Link>
      {/* Height on the wrapper so the clamp stays a line count. An explicit
          height on a `-webkit-box` clips mid-line instead of clamping. */}
      <div className="mt-0.5 min-h-[1.9rem]">
        <p className="line-clamp-2 text-[11px] leading-snug text-ink-3">
          {person.role}
          {person.role && person.company ? ", " : ""}
          {person.company}
        </p>
      </div>
      {person.mutuals ? (
        <p className="mt-0.5 line-clamp-1 text-[11px] text-ink-3">
          {person.mutuals} mutual connections
        </p>
      ) : null}
      <div className="mt-auto w-full pt-3.5">
        <ConnectButton name={person.name} profileId={person.id} full />
      </div>
    </div>
  );
}
