/**
 * Clubs — the communities hub, back in the bottom bar.
 *
 * It shares its body with the pushed `/communities` route, so there is one
 * implementation and two ways in: this tab, and every link, notification and
 * "up" target that already points at /communities.
 *
 * Messages went the other way — up to the top bar, beside notifications —
 * because a chat is something you check, and a club is somewhere you go.
 */
import { CommunitiesHub } from "@/components/communities-hub";
import { SwipeTabPager } from "@/components/swipe-tab-pager";

export default function Clubs() {
  return (
    <SwipeTabPager style={{ flex: 1 }}>
      <CommunitiesHub title="Communities" inTab />
    </SwipeTabPager>
  );
}
