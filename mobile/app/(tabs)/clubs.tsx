/**
 * Clubs — the communities hub, promoted to a bottom tab.
 *
 * It took Explore's slot: Explore was a list of links to other screens, which is
 * a weak use of one of five permanent tabs, and it now lives on the Home capsule.
 * Communities are a place people return to, so they get the tab instead. The
 * label is "Clubs" while the screens still say communities — shorter, and it
 * doesn't collide with the community DETAIL screens in the nav.
 */
import { CommunitiesHub } from "@/components/communities-hub";
import { SwipeTabPager } from "@/components/swipe-tab-pager";

export default function Clubs() {
  return (
    <SwipeTabPager style={{ flex: 1 }}>
      <CommunitiesHub title="Clubs" inTab />
    </SwipeTabPager>
  );
}
