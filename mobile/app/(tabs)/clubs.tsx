/**
 * This tab slot held Communities; it now holds the Business Directory.
 *
 * Communities is surface-gated off for now (`FEATURE.surfaceCommunities` —
 * see lib/surfaces.ts and communities-hub.tsx), not deleted: the community
 * rows, memberships and the district auto-join triggers on profile/business
 * city all keep running exactly as before, so the data is current and
 * complete the day the flag flips back on. This tab just stops being how
 * anyone reaches it meanwhile.
 *
 * Directory shares its body with the pushed `/directory` route the same way
 * this tab always shared its body with `/communities` — one implementation,
 * two ways in.
 */
import DirectoryScreen from "@/app/directory";

export default function Clubs() {
  return <DirectoryScreen inTab />;
}
