# lms-proxy

One Cloudflare Pages Function whose only job is making `lms.uniklife.com`
work without touching `uniklife.com`'s DNS at GoDaddy beyond a single CNAME.

## Why this exists

`uniklife.com` has a lot of other subdomains already configured at GoDaddy,
so moving its nameservers to Cloudflare (or Cloudflare for SaaS, which still
needs the zone or a paid add-on) was ruled out. Cloudflare Pages custom
domains are the one path where a **subdomain** of a domain that stays fully
external can attach with nothing more than a plain CNAME — the apex domain
still can't do this, but `lms.uniklife.com` isn't the apex.

`functions/[[path]].ts` is a catch-all that forwards every request to
`https://unikbiz.com` and streams the response straight back. The browser
sets cookies against whatever host it actually visited (`lms.uniklife.com`),
so login keeps working without any origin-side change — see the comment at
the top of that file for the one thing that *can* still need attention
(anything that checks `Origin`/`Referer` against an allowlist).

## Deployed as

- Cloudflare Pages project: **`uniklife`** → `https://uniklife.pages.dev`
- Custom domain: **`lms.uniklife.com`**, attached via
  `POST /accounts/{id}/pages/projects/uniklife/domains` (no CLI subcommand
  for this in the installed wrangler version — used the raw API).

## The one DNS record needed at GoDaddy

Cloudflare's custom-domain flow verifies ownership, then the actual routing
record is a CNAME:
```
lms.uniklife.com   CNAME   uniklife.pages.dev
```
Nothing else on `uniklife.com` changes.

## Redeploying after an edit

```
npm install
npm run deploy
```

## If the origin moves

Everything proxies to one constant — `ORIGIN` at the top of
`functions/[[path]].ts`. Change it there; nothing else in this project
knows where the real site lives.
