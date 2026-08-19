/**
 * `/explore` — kept alive as a redirect.
 *
 * Explore stopped being a bottom tab and became the left half of Home's capsule.
 * Links minted before that change are still out there — admin-published promo
 * cards, old notification payloads, shared URLs — so rather than let them dead-end
 * on a missing route, they land on Home with the Explore pane already open.
 */
import { Redirect } from "expo-router";

export default function ExploreRedirect() {
  return <Redirect href={{ pathname: "/(tabs)/home", params: { pane: "explore" } }} />;
}
