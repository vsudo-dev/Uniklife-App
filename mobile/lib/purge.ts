/**
 * Drop the cached lists a deleted thing can still be sitting in.
 *
 * THE BUG THIS EXISTS FOR
 *
 * Lists are served by useCached: a keyed entry held in memory and, on several
 * screens, persisted to disk. A delete on a detail screen removes the row from
 * the database and navigates back — but the list it returns to repaints from that
 * cached entry, so the thing the user just deleted is still there. It stays until
 * the TTL lapses (60s on events), and where persist is on it survives closing and
 * reopening the app entirely, which is what makes it read as "the delete didn't
 * work" rather than "the list is a moment behind".
 *
 * Refetching is not enough on its own either: useCached serves a fresh-enough
 * entry without going to the network at all. The entry has to be dropped.
 *
 * WHY A MAP RATHER THAN AN invalidate() AT EACH CALL SITE
 *
 * A deleted post appears in the home feed, the author's own profile, any public
 * profile, and saved posts. Remembering that list at every call site is how three
 * of the four get missed. Naming it once here means a delete anywhere clears
 * everywhere, and adding a new surface is one line in one file.
 *
 * Prefixes, not exact keys: cache keys carry the viewer's id and the record's
 * slug (`events:<uid>`, `event:<slug>:<uid>`), which the deleting screen does not
 * always know. invalidate() matches on prefix, so naming the family is enough.
 */
import { invalidate } from "@/lib/query-cache";

export type DeletedKind =
  | "event"
  | "community"
  | "post"
  | "product"
  | "business"
  | "message";

/**
 * Every cache family a record of this kind can appear in.
 *
 * Deliberately generous. Dropping a cache entry costs one refetch; leaving a
 * deleted record on screen costs the user's trust that the button did anything.
 */
const AFFECTED: Record<DeletedKind, string[]> = {
  // "event" also prefixes "events", so both the detail and the list go.
  event: ["event", "home-feed"],
  community: ["community", "communities", "home-feed"],
  // A post shows in the feed, on its author's profile, and on any public profile.
  post: ["home-feed", "my-profile", "public-profile", "post"],
  product: ["product", "marketplace", "business", "my-businesses"],
  business: ["business", "my-businesses", "directory", "workspace"],
  // Deleting a message changes the inbox's last-message preview, not just the thread.
  message: ["chat", "conversations"],
};

/**
 * Call after a delete has actually succeeded — never optimistically. Clearing on
 * an attempt that then fails would hide a row that is still very much there.
 */
export function purgeAfterDelete(kind: DeletedKind): void {
  for (const prefix of AFFECTED[kind]) invalidate(prefix);
}
