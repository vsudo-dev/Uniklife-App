# Google Play Data Safety — the answers, and the evidence for each

Every answer below was read out of the code or the live database on
**2026-09-22**, not recalled. Where an answer is a judgement rather than a
fact, it says so and gives the reasoning.

**This is a legal declaration.** Google acts on inaccuracy with suspension
rather than a warning, and it is a standing declaration — it has to be revisited
whenever a new SDK, table or third party appears. Read each line against
reality before you submit it; do not paste it because it is written down.

---

## Section 2 — Data collection and security

### Does your app collect or share any of the required user data types?

**Yes.**

### Is all of the user data collected by your app encrypted in transit?

**Yes.** Verified rather than assumed:

- No cleartext endpoint exists in shipping code. A sweep of `frontend/src/`, `mobile/`
  and `backend/supabase/functions/` for `http://` returns exactly one hit, and it is
  inside a comment describing an XSS example — not a request.
- `Strict-Transport-Security: max-age=63072000` (two years) on the web app.
- `upgrade-insecure-requests` in the CSP.
- Android blocks cleartext by default from API 28 and the manifest sets no
  `usesCleartextTraffic` override.
- Supabase, Cloudflare R2 and the Razorpay handoff are all HTTPS-only.

### Which methods of account creation does your app support?

Tick **three**:

- ☑ **Username and password** — `email_password: true`
- ☑ **Username and other authentication** — `email_otp: true` and
  `passkeys_enabled: true`
- ☑ **OAuth** — `google_oauth: true`

Read from `platform_auth_config` on the live database. `phone_otp` and
`whatsapp_otp` are both `false`, so do not tick anything implying SMS.

> **The judgement call.** `public_signup_enabled` is currently **false** —
> Uniklife is invite-only and members cannot self-register today; staff create
> accounts. That makes "My app does not allow users to create an account"
> tempting, and it is the wrong answer. The capability ships in the binary, the
> flag is a single admin toggle, and the day it flips the declaration becomes
> false without anyone touching the form. Declaring the methods you support is
> safe; under-declaring and then enabling signup is a false declaration.

### Delete account URL

```
https://app.uniklife.com/delete-account
```

Google requires the page to do three things. Checked against the live page,
which returns **200 while signed out** — a link that needs a login does not
qualify:

| Requirement | Status |
|---|---|
| Refers to the app or developer name on the listing | Yes — names Uniklife throughout |
| Prominently features the steps to request deletion | Yes — "Option 1 — In the app or on the web", Settings → Security & privacy |
| States what is deleted or kept, and any retention period | Yes — deletion completes within 30 days; the Privacy Policy details what is retained for legal, tax and dispute purposes |

### Do you provide a way to request deletion of some data without deleting the account?

**Yes.**

- The Privacy Policy commits to it: *"you have the right to access, correct,
  update, export, or delete your personal data… exercise most of these directly
  in the app under Settings, or by writing to us at info@uniklife.com"*.
- In-app, a member can delete individual posts, media, and conversations.
- A Grievance Officer route is published with a 48-hour acknowledgement and a
  15-day resolution target, per India's DPDP Act 2023.

---

## Section 3 — Data types

Only types the app **actually** handles. A type declared that is not collected
is as wrong as one omitted.

### Personal info — collected

| Type | Where it lives | Required? |
|---|---|---|
| Name | `profiles.name` | Required |
| Email address | `profiles.email` | Required |
| Phone number | `profiles.phone` | Optional |
| User IDs | `profiles.id`, `handle`, `member_code` | Required |
| Address | `profiles.city`, `state`, `district`, `country` | Optional |
| Other info | `bio`, `headline`, `about`, `company`, `industry`, `languages`, `interests` | Optional |

**Address is city/state/district only — no street address.** Declare it under
Address, not under Location.

### Financial info — purchase history only

| Type | Collected | Why |
|---|---|---|
| Purchase history | **Yes** — `payments` (amount, status, method, gateway ref) | Event tickets |
| Payment info (card, bank) | **No** | Razorpay takes the card on its own page. `payments` holds `amount_inr`, `status`, `external_id`, `method` — verified column by column. No PAN, no card number, no CVV ever reaches this system |

That distinction is worth getting right: declaring "Payment info" when you never
touch a card invites questions you cannot answer, and it is not true here.

### Location — precise, and narrower than it looks

**Declare: Precise location — collected, optional, App functionality.**

Two separate uses, and only one is collection:

- **Business location picker** — a member taps "Use my location" to place their
  business pin. Those coordinates are **saved to the business record**, so they
  leave the device. This is collection.
- **Directory "near me"** — `getCurrentPositionAsync` in
  `mobile/app/directory/index.tsx` sorts businesses by distance. The position is
  held in component state and **never sent anywhere**; confirmed by tracing
  every use of it. Under Play's definition, data that does not leave the device
  is not collected.

> **Two corrections to earlier notes.** The first draft in `STORE_SUBMISSION.md`
> said "Location — approximate, only when the member uses near me". Both halves
> were wrong. The app requests `Accuracy.Balanced` (~100 m), which is finer than
> the 3 km² threshold Play uses for "approximate", so it is **Precise**. And the
> "near me" case is the one that is *not* collected, while the business picker —
> which that note omitted — is.

### Messages — collected

`messages.body` — in-app chat and community messages. Declare **In-app messages**.

### Photos and videos — collected

`post_media`, avatars, covers. Declare **Photos** and **Videos**.

### Files and docs — collected

`locker_files` — business documents a member uploads (GST certificates and the
like), stored in a private R2 bucket behind signed reads.

### App activity — collected

- **App interactions** — `analytics_events` (`name`, `props`, `user_id`).
- **Other user-generated content** — posts, RFQs, listings, habit logs, event
  registrations.

### Device or other IDs — collected

`devices` (`push_token`, `platform`, `user_agent`, `device_id`) and
`user_devices` (`device_name`, `os_name`, `os_version`, `app_version`) — push
delivery and the visible session list in Security & privacy.

### Types NOT collected — do not tick

Health and fitness (the step count from `ACTIVITY_RECOGNITION` is a habit
counter held against the member's own programme, not health data shared or
sold), Contacts (the app opens the OS contact form pre-filled and never reads
the address book), Calendar, SMS, Call logs, Browsing history, Installed apps,
Audio recordings, Crash logs and Diagnostics.

**No third-party analytics or crash SDK is installed** — no Sentry, Crashlytics,
Firebase, Amplitude, Mixpanel or Segment in `mobile/package.json`. Do not
declare crash or diagnostic collection.

---

## Section 4 — Usage and handling

For every type above:

- **Collected:** Yes. **Shared:** No — see below.
- **Processed ephemerally:** No, except the directory location, which is not
  collected at all.
- **Required or optional:** as marked in the tables.
- **Purpose:** App functionality for all of it. Account management for the
  personal info. **Not** advertising, **not** marketing, **not** personalisation
  beyond the member's own feed.

### "Shared" is the question people get wrong

Play's definition of *shared* is transfer to a **third party**, and it excludes
service providers processing on your behalf under contract. Supabase, Cloudflare
R2, Razorpay and MailerSend are processors, not third parties.

**So: declare nothing as shared.** Declare nothing as sold. If an advertising
or attribution SDK is ever added, this answer changes the same day.

### Security practices

- Encrypted in transit — yes, evidence above.
- Users can request deletion — yes, both paths.
- **Independent security review** — answer **No** unless you have actually
  commissioned one. The internal audits on 2026-09-18 and 2026-09-22 were run
  by the development side and do not qualify.
- Data-deletion commitment — 30 days, published.

---

## Section 5 — Preview

Read the generated summary as a member would. If a line surprises you, the
answer above it is probably wrong — go back and check it against the code
rather than adjusting the wording.

---

## Keeping this true

Revisit whenever any of these happens:

- a new dependency that touches the network, and especially any analytics,
  attribution or crash SDK,
- a new column holding something personal,
- a new processor,
- `public_signup_enabled` flipping,
- location precision changing (`Accuracy.*` in the two call sites above),
- payments moving from a hosted gateway page to in-app card capture — that
  would make **Payment info** collected and is the single biggest change that
  could happen here.
