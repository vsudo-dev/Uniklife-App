/**
 * Two-segment catch-all — `/<feature>/<id>` with no dedicated screen.
 *
 * This file used to be a scaffold placeholder: a gradient cover, the raw id as
 * the title, and invented copy ("A full native detail experience connected to
 * the same Uniklife profile, commerce and community data"), plus a Message button
 * that just opened the messages tab. Because the Android App Link intent filter
 * claims every unikbiz.com path, it caught real shared links for routes the app
 * had not implemented — /post/<uuid> among them — and rendered them as a
 * convincing-looking but entirely fake detail page.
 *
 * Now it only redirects known web aliases to the real native screen and is
 * honest about everything else.
 */
import { Redirect, useLocalSearchParams } from "expo-router";
import { RouteUnavailable } from "@/components/route-unavailable";

/**
 * Web plural/alias paths → the native singular detail route.
 *
 * The web app links to some entities with a different segment than the mobile
 * route uses; without these a perfectly valid shared link would fall to the
 * unavailable screen.
 */
const ALIASES: Record<string, string> = {
  posts: "post",
  businesses: "business",
  communities: "community",
  events: "event",
  products: "product",
  courses: "course",
  profiles: "profile",
  users: "profile",
  u: "profile",
  learning: "course",
};

/** Segments that DO have a native `/<feature>/<id>` screen. */
const NATIVE = new Set([
  "post",
  "business",
  "community",
  "event",
  "product",
  "course",
  "profile",
  "chat",
  "legal",
  "i",
]);

export default function FeatureDetailFallback() {
  const { feature, id } = useLocalSearchParams<{ feature: string; id: string }>();
  const seg = String(feature ?? "").toLowerCase();
  const key = String(id ?? "");

  const alias = ALIASES[seg];
  if (alias && alias !== seg) {
    return <Redirect href={`/${alias}/${encodeURIComponent(key)}` as never} />;
  }

  // A native segment reaching here means expo-router preferred this catch-all,
  // which would loop if we redirected — so report rather than bounce.
  const title = NATIVE.has(seg) ? "Couldn’t open this link" : "Not in the app yet";
  return <RouteUnavailable path={`/${seg}/${key}`} title={title} />;
}
