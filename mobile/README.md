# Unikbiz Mobile

Native iOS and Android client for the existing Unikbiz Supabase backend. This is a separate Expo app so it can evolve like a product-native social app while the Next.js app continues to serve web, public pages and administration.

## Run it

1. Copy `.env.example` to `.env` and set the same public Supabase URL/key used by the web app. Never add the service-role key here.
2. From this folder run `npm.cmd install` (Windows) or `npm install`.
3. Run `npm run android` or `npm run ios`.

## Product shape

- Five native tabs: Home, Explore, Create, Messages and Profile.
- Spring-based feed reactions, entry motion, tactile press scaling and pull-to-refresh.
- Supabase Auth session persistence, feed queries, post publishing, reactions and Realtime message inserts.
- The web admin, SEO and public-content tools stay on the web; member-facing data remains shared through Supabase.

## Before store release

- Apply the repo's Supabase migrations and set the production app identifiers in `app.json`.
- Add real icons, splash art and EAS credentials.
- Configure Expo Push tokens in the existing `devices`/notification flow, then implement universal links for shared posts, products and events.
- Replace generic detail placeholders with each feature’s full detail screen as data is populated.
