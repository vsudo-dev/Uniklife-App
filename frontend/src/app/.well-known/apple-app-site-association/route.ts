/**
 * iOS Universal Links: tells iPhones that app.uniklife.com (and the other hosts
 * this deployment answers on) may open in the Uniklife app instead of Safari.
 *
 * Apple fetches this exact path, with no file extension, and requires it to be
 * served as JSON with no redirect — a static file in public/ would go out
 * without a JSON content type, hence a route. The Android twin is
 * public/.well-known/assetlinks.json.
 *
 * APPLE_TEAM_ID is the 10-character Team ID from developer.apple.com →
 * Membership. Until it is set, this answers 404 on purpose: a file naming the
 * wrong team would make iOS cache a failed association for the app.
 */

const APPLE_TEAM_ID = "";
const BUNDLE_ID = "com.uniklife.app";

export const dynamic = "force-static";

export function GET() {
  if (!/^[A-Z0-9]{10}$/.test(APPLE_TEAM_ID)) {
    return new Response("Not found", { status: 404 });
  }
  const appID = `${APPLE_TEAM_ID}.${BUNDLE_ID}`;
  return Response.json(
    {
      applinks: {
        details: [
          {
            appIDs: [appID],
            // Every path, except the sign-in and admin surfaces: those should
            // stay in the browser that started the flow.
            components: [
              { "/": "/admin/*", exclude: true },
              { "/": "/auth/*", exclude: true },
              { "/": "/api/*", exclude: true },
              { "/": "*" },
            ],
          },
        ],
      },
      webcredentials: { apps: [appID] },
    },
    { headers: { "Cache-Control": "public, max-age=3600" } },
  );
}
