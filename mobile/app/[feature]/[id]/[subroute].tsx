import { Redirect, useLocalSearchParams } from "expo-router";
import { RouteUnavailable } from "@/components/route-unavailable";

/**
 * Three-segment web routes.
 *
 * Most (businesses/:slug/settings, community/:slug/members…) have a sensible
 * two-segment parent in the app, so we land there. CMS content
 * (/content/:kind/:slug — help articles, guides) has no native reader: the
 * old blanket redirect dropped the slug and opened "/content/help", which is
 * not a page either. Say so with the full path, so "open on web" works.
 */
const NO_PARENT = new Set(["content"]);

export default function DeepRoute() {
  const { feature, id, subroute } = useLocalSearchParams<{ feature: string; id: string; subroute: string }>();
  const seg = String(feature ?? "").toLowerCase();
  if (NO_PARENT.has(seg)) {
    return <RouteUnavailable path={`/${seg}/${id}/${subroute}`} title="Not in the app yet" />;
  }
  return <Redirect href={`/${feature}/${id}` as never} />;
}
