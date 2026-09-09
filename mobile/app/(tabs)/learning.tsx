/**
 * Learning — the LMS, promoted to a bottom tab.
 *
 * It took the Clubs slot. Clubs is still a real place and keeps its route at
 * "/communities", reachable from Explore and from every link that already
 * points there — but courses are what people come back to daily, so learning
 * gets the permanent seat.
 *
 * This route owns the URL "/learning" outright. A group in parentheses adds no
 * path segment, so a second "app/learning/index.tsx" would have COLLIDED with
 * this file rather than sitting beside it the way "/communities" sits beside
 * the old Clubs tab. Every existing link to /learning — the course screen's
 * "up" target, notifications, Explore, old promo cards — lands here.
 */
import { LearningHub } from "@/components/learning-hub";
import { SwipeTabPager } from "@/components/swipe-tab-pager";

export default function LearningTab() {
  return (
    <SwipeTabPager style={{ flex: 1 }}>
      <LearningHub title="Learning" inTab />
    </SwipeTabPager>
  );
}
