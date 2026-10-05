# Online enrolment payments

Migration `backend/supabase/migrations/0281_enrol_payments.sql`. Edge functions
`enrol-checkout`, `enrol-verify` and `enrol-payment-webhook`, plus the shared module
`functions/_shared/enrol-gateways.ts`. The admin-ops actions are `payment_settings_get` and
`payment_settings_set`.

Members enrol online in a **membership level** (BOSS, then UBM, MSGB, SIP and VKM), a **paid
course**, or a **paid event ticket**. Three gateways are supported: Razorpay, Cashfree and
Instamojo. Admin switches exactly one of them on. Refunds stay manual for now.

## Flow

```
member taps "Enrol · ₹X"  (web /enrol/<offer>, or the app opens it in the system browser)
   │
   ▼
POST enrol-checkout ─► DB: enrol_create_request / enrol_create_event_request
   │                      • ladder check, course audience and special-programme group gate
   │                      • price snapshot from affiliate_offers / event_orders (never the client)
   │                      • purchase_requests row, status = awaiting_payment
   ├─► gateway: order (for the in-page SDK) + hosted payment link
   ▼
returns { request_id, gateway, amount_paise, payment_url, razorpay|cashfree|instamojo … }
   │
member pays (Checkout.js / Cashfree JS SDK / hosted link / Instamojo page)
   │
   ├──► gateway ──► POST enrol-payment-webhook?gw=…   (signature verified, logged in payment_events)
   │                    └─► enrol_gateway_confirm (amount must equal the snapshot, idempotent)
   │
   └──► browser returns to /enrol/done?request=<id>[&return=<deep link>]
            └─► POST enrol-verify every 2 s ─► asks the gateway API directly (order AND link)
                    └─► enrol_gateway_confirm (the same idempotent path)

enrol_gateway_confirm
   • level / course → _purchase_confirm(method 'gateway', ref = gateway payment id)
                       grants the level or enrols the course and books ONE commission row
   • event          → event_confirm_order (issues the tickets; a seat sold out after payment is
                       flagged "REFUND REQUIRED" on the request)
```

## API contract

### `POST functions/v1/enrol-checkout` (user JWT)

Request body:

- **Membership or course:** `{ offer: <affiliate_offers slug>, affiliate_code?, return_url? }`
- **Event ticket:** `{ kind: 'event', event_ticket: <ticket type id>, qty?: 1–50, occurrence?: <occurrence id>, return_url? }`
  - When `occurrence` is left out, the event's next upcoming occurrence that is not cancelled is used.
  - The held order is created by the existing `event_register`, which runs as the member and so
    applies the same capacity, sales-window and GST rules as before.

`return_url` can take two forms:

- the site's own page, `https://app.uniklife.com/enrol/done?return=…`, which is used as the base;
- an app deep link (`uniklife://`, `unikbiz://` or `exp…`), which is wrapped as `&return=`.

In both cases the server appends `request=<id>`. Any other value is ignored, so the parameter
cannot be used as an open redirect.

A 200 response looks like this:

```
{ request_id, gateway: 'razorpay'|'cashfree'|'instamojo', amount_paise, currency: 'INR', title,
  kind: 'membership'|'course'|'event',
  payment_url,                                  // hosted link: Razorpay/Cashfree payment link, Instamojo longurl
  razorpay?: { key_id, order_id, prefill: { name, email, contact } },
  cashfree?: { payment_session_id, env: 'sandbox'|'production' },
  instamojo?: { redirect_url } }
```

Errors come back as `{ error, code, reason?, hint?, next_level? }`. The codes and their HTTP
statuses are:

| code | HTTP status |
|---|---|
| `unauthenticated` | 401 |
| `not_found` | 404, or 409 for an event refusal, with `reason` from `event_register` |
| `not_next_level` | 409 |
| `already_owned` | 409 |
| `not_in_group` | 403 |
| `no_gateway` | 503 |
| `gateway_error` | 502 |

`next_level` names the level the member can enrol in.

**Razorpay Checkout.js:** pass `notes: { uniklife_enrol: request_id }` in the Checkout options.
This keeps the older events webhook from trying to match the payment.

### `POST functions/v1/enrol-verify` (user JWT)

Request body: `{ request_id }`. The response looks like this:

```
{ status: 'confirmed'|'awaiting_payment'|'failed'|'cancelled', kind: 'membership'|'course'|'event',
  title?, level?, course_slug?, course_title?, event_order_id?, event_id?, event_slug?, event_title? }
```

### `POST functions/v1/enrol-payment-webhook?gw=razorpay|cashfree|instamojo`

There is no JWT (`verify_jwt = false`). Each gateway is checked as follows:

- **Razorpay:** `x-razorpay-signature` must equal the hex HMAC-SHA256 of the raw body, keyed with
  `RAZORPAY_ENROL_WEBHOOK_SECRET`.
- **Cashfree:** `x-webhook-signature` must equal the base64 HMAC-SHA256 of
  `x-webhook-timestamp + rawBody`, keyed with `CASHFREE_SECRET_KEY`.
- **Instamojo:** the form field `mac` must equal the hex HMAC-SHA1 of every other field's value,
  sorted by key (case-insensitive) and joined with `|`, keyed with `INSTAMOJO_SALT`.

All comparisons are constant-time. Unsigned requests are rejected with 401 and are not stored.

### admin-ops (`finance.write`)

- `payment_settings_get` returns
  `{ active, configured: { razorpay, cashfree, instamojo } (booleans), webhook_urls: { … } }`.
- `payment_settings_set { active: 'razorpay'|'cashfree'|'instamojo'|null }` returns the same
  shape. `null` switches online enrolment off. A gateway whose secrets are missing cannot be
  switched on.

## Secrets (Supabase → Edge Functions → Secrets)

| Gateway | Secrets |
|---|---|
| Razorpay | `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`, `RAZORPAY_ENROL_WEBHOOK_SECRET` |
| Cashfree | `CASHFREE_APP_ID`, `CASHFREE_SECRET_KEY`, `CASHFREE_ENV` (`sandbox` or `production`; anything else is treated as sandbox) |
| Instamojo | `INSTAMOJO_CLIENT_ID`, `INSTAMOJO_CLIENT_SECRET` (OAuth client credentials, API v2), `INSTAMOJO_SALT`, `INSTAMOJO_ENV` (`production`; otherwise test.instamojo.com) |
| Optional | `ENROL_SITE_ORIGIN` (defaults to `https://app.uniklife.com`) |

`RAZORPAY_ENROL_WEBHOOK_SECRET` is separate from `RAZORPAY_EVENTS_WEBHOOK_SECRET`.

Example:

```
supabase secrets set RAZORPAY_KEY_ID=rzp_live_xxx RAZORPAY_KEY_SECRET=xxx RAZORPAY_ENROL_WEBHOOK_SECRET=xxx
supabase functions deploy enrol-checkout enrol-verify enrol-payment-webhook admin-ops events-payment-webhook
```

## Gateway dashboard setup

Webhook base: `https://<project-ref>.supabase.co/functions/v1/enrol-payment-webhook`. The admin
Payments screen shows the exact URL for each gateway.

### Razorpay

1. Go to Dashboard → Settings → API Keys and generate the key id and secret.
2. Go to Settings → Webhooks → Add new webhook.
   - URL: `…/enrol-payment-webhook?gw=razorpay`.
   - Secret: any strong string. Save it as `RAZORPAY_ENROL_WEBHOOK_SECRET`.
   - Events: **payment.captured**, **order.paid** and **payment_link.paid**.
3. Payment Links must be enabled on the account. The `callback_url` is set for each link
   automatically.

### Cashfree (Payment Gateway)

1. Go to Merchant Dashboard → Developers → API Keys and copy the App ID and Secret Key, for
   sandbox or production.
2. Go to Developers → Webhooks and add `…/enrol-payment-webhook?gw=cashfree`.
   - Subscribe to **PAYMENT_SUCCESS_WEBHOOK** and the payment-link event
     (**PAYMENT_LINK_EVENT**).
   - The webhook signature uses the Secret Key, so no extra secret is needed.
   - Each order also sends `order_meta.notify_url` and `link_meta.notify_url` automatically.
3. Cashfree requires a customer phone number. Members with no phone on file are sent the
   placeholder `9999999999`.

### Instamojo

1. Go to Dashboard → API & Plugins → Generate Credentials and copy the Client ID, Client Secret
   and **Private Salt**.
2. Each payment request carries its own `webhook` URL (`…/enrol-payment-webhook?gw=instamojo`)
   and `redirect_url`, so nothing has to be set globally.
3. Set `INSTAMOJO_ENV=production` for live use.

## Rules enforced in the database

- **Ladder:** a member can only enrol in the level directly after their current one, at its full
  `affiliate_offers.price_inr`. A lower or equal level returns `already_owned`; a skipped level
  returns `not_next_level`.
  - Every member defaults to BOSS since 0195, so BOSS counts as owned only if:
    - the member is above BOSS, or
    - they have a paid BOSS purchase, or
    - `payment_settings.boss_owned_by_default` is on. Turn this on in SQL if every existing member
      already counts as BOSS.
  - `my_next_level()` (authenticated) tells the UI which level to enable.
- **Groups:** a special-programme course (`audience_groups`) cannot be paid for by a non-member,
  and the same gate now also applies to `request_purchase`.
- **Direct referrer only:** the first confirmed sale with a valid partner code pins that partner
  in `buyer_referrals`. The buyer's own code never counts. Every later sale credits that partner
  and nobody else, with one `affiliate_conversions` row per sale, unique on
  `purchase:<request id>`.
- **Never downgrade:** a stale lower-level order that is paid late records the money but keeps
  the higher level.
- **Superseded checkouts:** starting a new checkout cancels the older unpaid one. If the older one
  is paid anyway, it is still honoured.

## Market notes

- **Direct-referral affiliates are the norm** for Indian creator and course platforms. TagMango
  and Graphy affiliate programmes pay one level only: the person whose link was used, as a share
  of each sale. We do the same, and keep paying that partner on each later level, which suits a
  ladder product.
- **Consumer Protection (Direct Selling) Rules, 2021** forbid pyramid and money-circulation
  schemes, meaning income from recruiting rather than from sales. Paying only the direct referrer
  on genuine sales, with no uplines, keeps us clearly outside that. Keep it that way: no
  commission on a downline's sales.
- **Why web checkout and not in-app:** Google Play's Payments policy requires Play Billing for
  digital goods bought inside the app. Courses, memberships and digital access count as digital
  goods. The app therefore embeds no gateway SDK. It opens `https://app.uniklife.com/enrol/<offer>`
  in the system browser and refreshes on return. Physical or real-world event tickets are exempt
  from Play Billing, but they use the same web path for consistency.
