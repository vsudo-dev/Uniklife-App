/** Complete web-to-native route contract. Detail and subroutes resolve through Expo dynamic routes. */
export const routeManifest = {
  auth: ["/login", "/signup", "/otp", "/forgot"],
  member: ["/home", "/learning", "/clubs", "/messages", "/notifications", "/profile", "/profile/:username", "/communities", "/community/:slug", "/events", "/event/:slug", "/course/:slug", "/directory", "/business/:slug", "/businesses", "/businesses/new", "/businesses/:slug/settings", "/post/:id", "/create/post", "/leaderboard", "/refer", "/settings/:tab?", "/ai", "/content/:kind/:slug"],
  webOnly: ["/admin/:slug*", "/robots", "/sitemap", "/llms.txt"],
} as const;
