/**
 * `/communities` — the pushed route.
 *
 * The same hub the Clubs tab renders, with a back chevron, because links,
 * notifications and "up" navigation all still point here. The screen body lives
 * in components/communities-hub so there is one implementation, not two.
 */
import { CommunitiesHub } from "@/components/communities-hub";

export default function CommunitiesScreen() {
  return <CommunitiesHub title="Communities" />;
}
