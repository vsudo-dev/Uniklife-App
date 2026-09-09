/**
 * A row id that came from the database, as opposed to a local placeholder.
 *
 * This lived in lib/rfq.ts, which went with the marketplace — but the check
 * itself has nothing to do with requirements. The feed, the reel and the
 * directory all use it to decide whether an id is safe to send to Postgres,
 * where a non-uuid would error on the comparison rather than simply miss.
 */
export function isRealId(id?: string | null): boolean {
  return !!id && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id);
}
