/** Complete web-to-native route contract. Detail and subroutes resolve through Expo dynamic routes. */
export const routeManifest = {
  auth: ["/login", "/signup", "/otp", "/forgot"],
  member: ["/home", "/explore", "/marketplace", "/messages", "/notifications", "/profile", "/profile/:username", "/communities", "/community/:slug", "/events", "/event/:slug", "/learning", "/course/:slug", "/directory", "/business/:slug", "/businesses", "/businesses/new", "/businesses/:slug/workspace", "/product/:slug", "/post/:id", "/workspace", "/analytics", "/leaderboard", "/pricing", "/refer", "/settings/:tab?", "/ai", "/content/:kind/:slug"],
  webOnly: ["/admin/:slug*", "/robots", "/sitemap", "/llms.txt"],
} as const;
