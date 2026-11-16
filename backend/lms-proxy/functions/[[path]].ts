/**
 * A one-file Cloudflare Pages project, and the reason it exists at all.
 *
 * `uniklife.com` lives at GoDaddy with a lot of other subdomains already
 * configured, and the two normal ways to point a subdomain at Cloudflare —
 * moving the zone's nameservers, or Cloudflare for SaaS custom hostnames —
 * were both ruled out (the first touches every other record on the domain,
 * the second carries dashboard/plan uncertainty this project shouldn't
 * gamble on). Cloudflare Pages custom domains are the one path where a
 * *subdomain* of an externally-hosted domain can attach with nothing more
 * than a single CNAME at the existing DNS provider — the apex would still
 * need the zone on Cloudflare, but `lms.uniklife.com` is not the apex.
 *
 * So this Function does the only thing it needs to: take whatever arrives
 * at `lms.uniklife.com`, forward it to the real site, and stream the
 * response straight back. Nothing here is the application — it is the one
 * hop that makes the new hostname point at it.
 *
 * WHAT TO WATCH FOR ONCE THIS IS LIVE
 *
 * The browser sets cookies against whatever host it actually talked to
 * (`lms.uniklife.com`), independent of what host the origin thinks it
 * received — so login should keep working without any origin-side change,
 * as long as the origin never hardcodes a `Domain=uniklife.dev` attribute
 * on its cookies (it doesn't, as of this file's writing). What CAN still
 * break: anything that checks `Origin`/`Referer` against an allowlist
 * (CSRF-style checks, CORS) will see `lms.uniklife.com` and needs that
 * host added wherever `unikbiz.com` is allowlisted today.
 */

/* Was https://unikbiz.com. The Worker now also answers on uniklife.dev — the
   same script, a second custom domain — so the proxy points at the new one and
   the old hostname is no longer on the serving path. unikbiz.com stays
   attached to the Worker for now so anything still calling it keeps working;
   detach it once nothing does. */
export const ORIGIN = "https://uniklife.dev";

export const onRequest: PagesFunction = async (context) => {
  const url = new URL(context.request.url);
  const target = new URL(url.pathname + url.search, ORIGIN);

  const upstream = new Request(target.toString(), context.request);
  // The origin will see Host: unikbiz.com regardless (fetch() sets Host from
  // the destination URL, not something a Worker/Pages Function can override)
  // — this header tells the origin what the visitor actually typed, in case
  // it ever needs to render an absolute URL or a redirect for this host.
  upstream.headers.set("X-Forwarded-Host", url.host);
  upstream.headers.set("X-Forwarded-Proto", "https");

  const response = await fetch(upstream);
  // Passed through unmodified — including Set-Cookie, which is what lets
  // login keep working: the browser scopes it to lms.uniklife.com itself.
  return response;
};
