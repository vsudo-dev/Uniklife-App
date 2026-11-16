import type { Metadata } from "next";
import { UnsubscribeScreen } from "@/components/notifications/unsubscribe-screen";

export const metadata: Metadata = {
  title: "Unsubscribe",
  description: "Stop receiving non-essential email from Uniklife.",
  alternates: { canonical: "/unsubscribe" },
  /* The URL carries a signed credential. Keep it out of search indexes, and out
     of the Referer sent to anything this page loads. */
  robots: { index: false, follow: false },
  referrer: "no-referrer",
};

/* Public unsubscribe — the destination of the footer link in every marketing
   and lifecycle email. Deliberately reachable without a session: the reader is
   in their inbox, and the signed token in the link is the credential.

   The page asks for confirmation rather than acting on load. Mail scanners
   fetch every URL in a message before the recipient sees it, so unsubscribing
   as a side effect of a GET let a scanner opt someone out silently. */
export default function UnsubscribePage() {
  return <UnsubscribeScreen />;
}
