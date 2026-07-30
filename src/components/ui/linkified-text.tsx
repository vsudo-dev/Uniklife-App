"use client";

/**
 * Post body text with every URL turned into a real link.
 *
 * Bodies were rendered as a plain string, so a pasted link was selectable text
 * and nothing more — readers had to copy it out to use it. This walks the same
 * `linkifyParts` split both clients share, so web and Expo agree on exactly
 * which runs of a body are links.
 *
 * The visible label stays the URL as typed, because that is what a reader
 * recognises and checks before clicking. Long ones wrap rather than stretching
 * the card: `break-all` on a 200-character tracking URL is the difference
 * between a tidy post and a horizontal scrollbar.
 */

import { linkifyParts } from "@/lib/link-embed";
import { cn } from "@/lib/utils";

export function LinkifiedText({ text, className }: { text: string; className?: string }) {
  const parts = linkifyParts(text);
  if (parts.length === 1 && parts[0].type === "text") return <>{text}</>;

  return (
    <>
      {parts.map((part, i) =>
        part.type === "url" ? (
          <a
            key={i}
            href={part.href}
            target="_blank"
            rel="noopener noreferrer nofollow"
            // The card itself is often clickable; a link inside it must not also
            // trigger the card's navigation.
            onClick={(e) => e.stopPropagation()}
            className={cn(
              "font-medium break-all text-brand underline decoration-brand/30 underline-offset-2 hover:decoration-brand",
              className,
            )}
          >
            {part.value}
          </a>
        ) : (
          <span key={i}>{part.value}</span>
        ),
      )}
    </>
  );
}
