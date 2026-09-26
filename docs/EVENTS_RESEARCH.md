# Events & Ticketing — Research

Research brief for the Uniklife events module: admin/staff-authored events (physical + online),
one-off and recurring, shareable registration links, mandatory-or-free paid tiers, QR tickets,
staff door scanners, and an admin overview.

Target stack: **Supabase Postgres + RLS + Edge Functions**, **Next.js** (web), **Expo / React Native** (mobile).
Payments: **Razorpay** (India, INR).

> Scope note: this is research and design only. No application code or migrations here.
> Every factual claim below is sourced; things I could not verify are in
> [§7 Could not confirm](#7-could-not-confirm).

---

## 0. What already exists in this repo

Worth knowing before designing, because the module is not greenfield:

| Object | Where | Shape today |
|---|---|---|
| `events` | `backend/supabase/migrations/0001_init.sql:222` | `host_id`, `host_business_id`, `host_name`, `title`, `slug`, `description`, `starts_at`, `mode`, `city`, `cover_url`, `attendee_count` |
| `event_registrations` | `backend/supabase/migrations/0001_init.sql:238` | joined to events; realtime-published |
| RSVP status | `0038_event_attendees_sponsors.sql` | `status ∈ ('interested','going')`, `attendee_count` counts only `going` |
| Attendee count trigger | `0025_events_live.sql`, refined in `0038` | `bump_event_attendee_count()`, SECURITY DEFINER |
| Sponsors / partners | `0038` | `events.sponsors`, `events.partners` as `jsonb` arrays |
| Media moderation | `0037_event_media_moderation.sql` | — |
| Payments plumbing | `backend/supabase/functions/checkout`, `verify-payment`, `payments-webhook` | Razorpay already wired for plans/store |

So the events module is an **extension**, not a new build: it needs ticket types, orders, tickets,
recurrence, and check-in on top of an existing `events` + `event_registrations` pair. Note that
`0025` grants `insert/update/delete on events to authenticated` — that grant contradicts the
"admin and staff only" requirement and must be revoked (see [§1.7](#17-recommended-design--qr-tickets)
and [§8](#8-open-decisions-for-the-team)).

---

## 1. QR ticket security

### 1.1 The three families of ticket credential

| Model | What's in the code | Forgeable? | Screenshot-proof? | Offline-scannable? | Cost |
|---|---|---|---|---|---|
| **Opaque random token** (e.g. 128-bit UUID/nonce) | A pointer, nothing else | No (unguessable) | **No** — a screenshot is as good as the original until it's redeemed | Only with a pre-synced roster | Trivial |
| **Signed payload** (HMAC / JWT / Ed25519) | Claims + signature | No (needs the key) | **No** — same weakness | **Yes** — scanner verifies signature with a local key | Low |
| **Rotating / time-based** (TOTP over a secret) | Static token + short-lived codes + timestamp | No | **Yes** — the screenshot's code expires in seconds | Yes, if scanner has the secrets and a clock | High (needs an app, device binding, clock discipline) |

The important and often-missed point: **signing a payload does not stop screenshot sharing.** A signature
proves *the ticket is genuine*; it says nothing about *who is holding the phone*. Only rotation (or
device binding, or ID checks) addresses sharing. What actually stops **double entry** in every one of
these models is the same thing: **server-side single-use redemption**. The QR is only ever an
identifier for a row you mark as consumed.

### 1.2 What Ticketmaster actually does (SafeTix)

Ticketmaster's SafeTix is the reference implementation of the rotating model. A detailed
reverse-engineering by conduition documents the wire format precisely — the PDF417 barcode encodes four
colon-delimited fields:

```
[base64 token]::[TOTP-1]::[TOTP-2]::[unix timestamp]
```

The base64 token decodes to JSON containing a barcode id (`b`), a 48-byte static bearer token (`t`),
a 20-byte hex **customer key** (`ck`), a 20-byte hex **event key** (`ek`), and a render type (`rt`).
Both TOTPs are standard **HMAC-SHA1 TOTP with a 15-second time step**, one keyed by `ck` and one by
`ek`; the author verified this by reproducing the codes with `oathtool --totp --time-step-size 15s`.
([conduition, *Reverse Engineering TicketMaster's Rotating Barcodes*](https://conduition.io/coding/ticketmaster/))

Design lessons from that write-up, in order of usefulness to us:

1. **Two independent secrets.** One scoped to the customer, one scoped to the event. A gate scanner
   only ever needs the *event* key to validate that event's tickets offline — it never holds a key
   that would let it mint tickets for a different event. This is the single best idea in the design.
2. **The barcode carries no PII.** No name, no phone, no email — only opaque identifiers. The human-readable
   name/photo lives *around* the code in the app UI, not *in* it.
3. **Timestamp in the payload** so a scanner with a slightly-off clock can still evaluate skew, rather
   than blindly trusting its own time.
4. **It is not unbreakable.** conduition notes the bearer token is logged to the browser console, and
   that with the token plus both TOTP secrets you can generate valid barcodes **offline, without server
   contact**, for roughly the token's ~20-hour lifetime. And critically: *"short of checking photo IDs at
   the entry gate, the venue staff can't tell whether the person at the gate is the same person who the
   ticket is registered to."* Rotation raises the bar for casual screenshot-forwarding; it does not
   defeat a determined sharer who forwards the secrets themselves.

Officially, Ticketmaster is vaguer. Its own SafeTix page says a mobile ticket must be presented in the
app, mobile web, or phone wallet, that **"you can't forward tickets using a screenshot,"** and — worth
noting for our offline section — that *"once you view it in the Ticketmaster App, your ticket is
automatically saved so it's always ready to be scanned, even in offline mode."*
([Ticketmaster SafeTix](https://www.ticketmaster.com/safetix)) The 15-second refresh figure is stated in
Ticketmaster's own business-facing material and press coverage.
([Ticketmaster Business](https://business.ticketmaster.com/harness-the-power-of-safetix-in-2025/),
[TechCrunch, 2019](https://techcrunch.com/2019/05/16/ticketmaster-put-an-end-to-screenshots-with-new-digital-ticket-technology/))

### 1.3 What Eventbrite does

Eventbrite is at the other end: **static QR + server-side redemption**, deliberately. Its Organizer app
scans the QR on a mobile ticket *or a printout* — printouts being explicitly supported tells you the
code is static. ([Eventbrite check-in app](https://www.eventbrite.com/features/check-in-app/))

The security is entirely in the redemption path and the scan modes. The Organizer help doc lists three:

- **Default** — check in; *"An error message will appear if the QR code is already checked-in or not valid for this event."*
- **Scan to check out** — reverses it.
- **Validate Only** — *"Scanning a QR code will only show if it's valid for this event. It won't check in or check out attendees."*

([Eventbrite Help: check in attendees with Eventbrite Organizer](https://www.eventbrite.com/help/en-us/articles/741083/how-to-check-in-attendees-at-the-event-with-eventbrite-organizer/))

Eventbrite's marketing states the Organizer app supports offline check-in with sync on reconnect, and
that check-ins sync across devices in real time.
([Eventbrite Organizer app](https://www.eventbrite.com/organizer/features/organizer-check-in-app/))

### 1.4 BookMyShow / District (India)

I could **not** find primary technical documentation for how BookMyShow or District generate or validate
their m-ticket QR codes — no public spec, no engineering post. All I can source is the operational
shape: a unique booking id is encoded into a QR on the m-ticket, scanned at the gate, and matched
against the venue's record.
([Scanova](https://scanova.io/blog/qr-codes-in-movies-and-entertainment/),
[GeeksforGeeks, Design BookMyShow](https://www.geeksforgeeks.org/system-design/design-bookmyshow-a-system-design-interview-question/) — both secondary)

Practically observable behaviour (and consistent with Indian cinema/venue practice) is a **static QR
containing the booking reference**, printed or screenshotted freely, with duplicate entry handled by
the venue's own turnstile/usher rather than by cryptography. Treat this as the Indian market baseline:
**nobody in the audience will expect rotating codes, and printed tickets must work.**
See [§7](#7-could-not-confirm) — I am flagging this rather than asserting it.

### 1.5 Never put PII in the QR

Non-negotiable, and it's the thing home-grown ticketing gets wrong most often. A QR is a broadcast
medium: it is photographed, posted to WhatsApp status, printed and left on tables, and read by any
stranger's phone. Encoding name + mobile + business name into it is a **data leak by design** and, in
India, plainly at odds with the DPDP Act's data-minimisation posture.

The correct split:

- **In the QR:** an opaque ticket identifier and (optionally) a signature. Nothing human-readable.
- **On the ticket face, rendered by the app:** event image, attendee name, username, mobile, business
  name, ticket ID. These are *drawn next to* the QR for the door staff's eyes and for the attendee's
  own reassurance — they are never encoded into it.
- **Returned by the scan, from the server/roster:** the same identity fields, so staff can eyeball
  "does this person match" without the QR ever having carried them.

This also happens to be what the brief needs. The requirement "QR ticket showing event image, name,
username, mobile, business name, QR code, ticket ID" is a **rendering** requirement, not a payload one.

### 1.6 Single-use redemption and the race condition

The race is real and mundane: two staff scan the same ticket at two doors within the same second, or one
attendee's phone is scanned twice while the first request is still in flight, or a flaky network causes
the app to retry. A naive `SELECT ... IF NOT used THEN UPDATE` from application code admits both.

Three correct patterns in Postgres, in increasing order of preference for this use case:

| Pattern | How | Verdict |
|---|---|---|
| `SELECT ... FOR UPDATE` inside a transaction | Row lock held for the check-and-set | Correct, but you must keep the transaction short. PostgreSQL's docs describe `FOR UPDATE` as locking rows "as though for update," blocking other lockers until the transaction ends ([PostgreSQL: SELECT / locking clause](https://www.postgresql.org/docs/current/sql-select.html#SQL-FOR-UPDATE-SHARE)) |
| Conditional `UPDATE ... WHERE redeemed_at IS NULL RETURNING *` | One statement; row-level locking is implicit; **zero rows returned ⇒ already redeemed** | **Best.** Atomic, no explicit lock management, and the empty result *is* the duplicate signal |
| Unique partial index on a scans table | `CREATE UNIQUE INDEX ... ON event_ticket_scans (ticket_id) WHERE outcome = 'admitted'` — a second admit raises a unique violation | Excellent as a **belt-and-braces backstop** alongside the conditional update, and it gives you a full audit trail of every scan including the rejected ones. Note the predicate must be `IMMUTABLE` — no `now()` inside it ([PostgreSQL: partial indexes](https://www.postgresql.org/docs/current/indexes-partial.html)) |

Do the redemption inside a **SECURITY DEFINER RPC**, not from the client. The scanner client should never
hold a role that can `UPDATE` a ticket row directly; it calls `redeem_ticket(code, gate)` and gets back a
verdict plus the identity fields to display.

### 1.7 Offline scanning at venues with poor connectivity

This is the requirement that determines your credential design, and Indian venues — basement banquet
halls, convention centres with 800 phones fighting for one cell, rural campuses — make it a *when*, not
an *if*.

There are exactly two ways to scan without a network, and they trade off differently:

**(a) Pre-synced roster.** Before doors open, the scanner downloads every valid ticket id for that event
(a few thousand rows is nothing — even 50k ids is under a megabyte). Scans are validated against the local
list, recorded locally, and pushed on reconnect. Works with **opaque random tokens** — no crypto needed.

**(b) Signed payload, verified locally.** The scanner holds the event's public key (or HMAC key) and
verifies the signature in-device with no roster at all. This is what lets you admit a ticket issued
*after* the roster was downloaded. Vendors describe exactly this: an HMAC-SHA256 signature on the payload,
recomputed on-device and rejected before any lookup.
([legit.events access control](https://legit.events/features/access-control-scanning) — vendor source)

**The unavoidable hole in both:** while offline, two scanners at two doors cannot know about each other's
scans. A shared screenshot walks in twice, and you only discover it at sync time. Nobody has solved this;
the mitigations are operational, not technical:

- Sync aggressively — every few seconds when there is any connectivity at all.
- Prefer **one scanner per door**, and if you must have several at one door, give each a distinct
  `gate_id` so post-hoc reconciliation is meaningful.
- On sync, surface the conflicts in the admin dashboard as a **"scanned twice"** report rather than
  silently discarding the loser. A human decides what it meant.
- For high-value events, don't go offline-first at all: require connectivity and fall back to manual
  lookup (see [§4](#4-check-in-ux-at-a-real-venue)).

Vendor material is candid that the hard part is the *sync*, not the scan: *"a system that can
theoretically operate offline but becomes unstable during later sync does not solve the actual problem."*
([Nox-Tickets](https://noxorigin.com/offline-ticket-scanner/) — vendor source)

### 1.8 Recommended design — QR tickets

**Use an opaque random token, not a JWT, and not rotation. Add an optional HMAC signature for offline mode.**

Reasoning, bluntly:

- **Rotation is wrong for Uniklife.** It forces every attendee through the app, kills printed tickets
  and kills forwarding a ticket to a colleague — which for a *B2B community* is a normal, desirable act,
  not fraud. A member registers and sends the ticket to their operations manager. Rotation makes that a
  support ticket. The failure mode you are actually defending against (one person quietly sharing a
  screenshot with one friend at a free-or-₹500 community meetup) does not justify it.
- **JWT is wrong as the QR payload.** A JWT with real claims is 300–600 bytes; a QR at that size needs a
  higher version and error-correction budget, which means a physically larger code that scans worse in a
  dim hall from a cracked phone screen. And the claims inside are readable by anyone who photographs it.
- **Opaque token wins on every axis that matters here**: ~30 characters, tiny high-ECC QR that scans in
  bad light, zero information disclosure, prints fine, forwards fine, and single-use redemption gives you
  the actual anti-duplicate guarantee.

Concretely:

| Element | Recommendation |
|---|---|
| QR payload | `UBZ1:<26-char base32 of 128 random bits>` — a version prefix so you can migrate later, then `gen_random_bytes(16)`. Optionally `:<8-char HMAC-SHA256 truncation>` keyed by a **per-event key** when offline mode is enabled |
| QR encoding | Version chosen automatically; **error correction level Q or H** (dim halls, cracked screens, crumpled prints). Quiet zone ≥ 4 modules. Minimum 3 cm printed / 220 px on screen |
| Stored | `event_tickets.code_hash` = `sha256(code)`; **never store the raw code**. Lookup is by hash. This means a database leak does not hand out working tickets |
| PII | Zero in the QR. Name/username/mobile/business rendered beside it and returned by the redeem RPC |
| Ticket ID (human) | A separate short, speakable id — `UNIK-4F7K-92` — for the manual-lookup fallback. Distinct from the QR token |
| Per-event key | `event_scanner_keys(event_id, key)`, distributed only to staff assigned to that event, mirroring SafeTix's event-key scoping. Rotatable |
| Redemption | SECURITY DEFINER RPC. Single conditional `UPDATE ... WHERE redeemed_at IS NULL RETURNING *`; empty result ⇒ `ALREADY_USED` |
| Audit | Every scan — admitted, duplicate, wrong-event, unknown — inserted into `event_ticket_scans` with `gate_id`, `scanned_by`, `scanned_at`, `synced_at`, `outcome`. Unique partial index on admitted scans as the backstop |
| Device binding | **Skip it.** It breaks forwarding, which B2B attendees need |
| Wallet passes | Out of scope for v1 (see [§8](#8-open-decisions-for-the-team)) |

---

## 2. Recurring events data modelling

### 2.1 The three approaches

| | **Pure RRULE** | **Materialised occurrences** | **Hybrid (rule + materialised rows)** |
|---|---|---|---|
| Storage | One row per series | One row per occurrence | Rule on the series, one row per occurrence |
| Query "next 5 events" | Must expand in application code, in every client | Plain `SELECT ... ORDER BY starts_at LIMIT 5` | Plain SELECT |
| Per-occurrence capacity, price, cancellation | Impossible without an exceptions table | Native | Native |
| **Registrations point at what?** | Nothing stable to FK to | A real row | A real row |
| Infinite series | Yes | No — must extend a rolling horizon | Rule is infinite; rows are a rolling window |
| Edit "this occurrence" | Needs `RECURRENCE-ID` override rows | Edit the row | Edit the row |
| Edit "whole series" | Edit one field | Bulk update, and you must decide what to do with edited-and-registered occurrences | Same problem, but scoped |

RFC 5545 defines the vocabulary: `RRULE` (§3.8.5.3) for the rule, `RDATE` (§3.8.5.2) for extra dates,
`EXDATE` (§3.8.5.1) for suppressed dates — where the RFC is explicit that *"start DATE-TIME values
specified by 'EXDATE' properties take precedence over those specified by inclusion properties (i.e.,
'RDATE' and 'RRULE')"* — and `RECURRENCE-ID` (§3.8.4.4) to identify a single instance being overridden.
([RFC 5545](https://datatracker.ietf.org/doc/html/rfc5545),
[iCalendar.org EXDATE](https://icalendar.org/iCalendar-RFC-5545/3-8-5-1-exception-date-times.html))

### 2.2 How the real products do it

**Google Calendar** — pure RRULE with instance overrides. The parent event holds `recurrence`
(e.g. `"RRULE:FREQ=WEEKLY;UNTIL=20110701T170000Z"`); instances are *derived* and never carry a
`recurrence` field of their own. Each instance exposes `recurringEventId` (the parent) and
`originalStartTime` (its scheduled slot — *"this can be different from the actual start time if the
instance was rescheduled, and it uniquely identifies the instance within the recurring event series even
if the instance was moved"*). Cancel one occurrence by PUTting that instance with `"status": "cancelled"`.

The "**this and following events**" case is the instructive one — Google has no primitive for it. You
perform **two API calls that split the series**: update the original event's RRULE so `UNTIL` lands just
before the target instance, then create a *new* recurring event starting at that instance with the
changes applied. Google's own guide warns: *"Don't modify instances individually when you want to modify
the entire recurring event... This creates lots of exceptions that clutter the calendar."*
([Google Calendar API: Recurring events](https://developers.google.com/workspace/calendar/api/guides/recurringevents),
[Events: instances](https://developers.google.com/workspace/calendar/api/v3/reference/events/instances))

**Cal.com** — a bounded recurring *type*, with a hard cap: *"You can schedule up to 32 occurrences per
recurring event"* (raised from 24). Bookers subscribe to the **whole series**, not to one occurrence, and
the limitations are telling: *"Currently, rescheduling a recurring event is not possible,"* and when
*"the booker unsubscribes to a recurring event, all the future events are automatically cancelled."*
([Cal.com: Recurring events](https://cal.com/help/event-types/recurring-events))

**Luma** — deliberately **does not model recurrence at all**. Its answer to multi-session is *Clone Event*,
which duplicates an event with new dates, *"up to 30 events at once."* Each session is a standalone event
with its own registration; Luma's own guidance for linking them is to paste links between event
descriptions, and it notes *"we don't support bulk registration for events."*
([Luma Help: Multi-Session / Recurring Events](https://help.luma.com/p/multi-session-recurring-events))

**The pattern across all three:** the moment money, capacity, or an attendee list attaches to an
occurrence, the pure-rule model stops paying for itself. Google can stay pure because a calendar entry
carries no inventory. Luma, which does carry registrations, gave up on recurrence entirely. **We carry
registrations and money, so we cannot be Google, and we shouldn't be as blunt as Luma.**

### 2.3 What breaks when someone registers for occurrence 5

This is where naive implementations lose data. Enumerated, with the correct behaviour:

| Scenario | Naive failure | Correct behaviour |
|---|---|---|
| Series edited (title, banner, description) after registration | — | Propagate freely. These are cosmetic |
| Series **time** changed, occurrence 5 has 40 registrations | Silently moves 40 people's calendars | Occurrence 5 must be **pinned**. Either exclude occurrences with registrations from the bulk update, or move them *and* notify every registrant with an explicit "the event moved" message and a cancel-and-refund option |
| Occurrence 5 **cancelled** | Row deleted; orphaned/dangling registrations and paid orders | **Never delete.** `status = 'cancelled'`, `cancelled_at`, `cancellation_reason`. Fan out: notify registrants, auto-initiate refunds for paid tickets, mark tickets `void` so the scanner rejects them at the door |
| Whole **series cancelled** | Same, at scale | Cascade the above over every future occurrence with registrations. Past/completed occurrences are untouched — they happened |
| Recurrence rule **narrowed** (Mon+Wed → Mon only) so occurrence 5 no longer exists in the rule, but has registrations | Occurrence vanishes with paid attendees attached | The materialised row **survives the rule change** and becomes a detached one-off (`detached_from_series = true`). The rule governs *future generation*, never destruction of rows with attendees |
| Attendee registered for the series, one occurrence is cancelled | Whole series registration voided | Per-occurrence ticket rows — voiding one leaves the others intact |
| Ticket price changed on the series | Existing paid registrants over/under charged | Price is **captured onto the order** at purchase time, never read live from the event. This is the single most important rule in the whole document |

**The invariant to encode and never break:**
> An occurrence that has at least one registration is immutable-by-rule. It can only be changed by an
> explicit, audited, notifying action — never as a side-effect of editing the series.

### 2.4 Timezone and DST

India is IST (**UTC+05:30, no DST**) — [IANA `Asia/Kolkata`](https://www.iana.org/time-zones) — which
removes the hardest class of bug. But three real hazards remain:

1. **Attendees abroad.** A Bengaluru online event at 19:00 IST is 08:30 in New York, 15:30 in London
   *usually* — but London's offset moves twice a year and New York's does too. If you store only `timestamptz`
   you are correct; if you ever store a naive local time you are not. Always store `timestamptz` and
   render in the viewer's zone with the IST time shown alongside.

2. **RRULE expansion must happen in the event's zone, not UTC.** "Every Tuesday at 19:00" is a statement
   about *local wall-clock time*. Expand in `Asia/Kolkata` and convert each result to UTC. Expanding in
   UTC works today only because IST has no DST — it would silently break the day you host a series in a
   DST zone. Store `events.timezone` (IANA name) from day one even though it will read `Asia/Kolkata`
   for 99% of rows. RFC 5545 is clear that a local `DATE-TIME` without a `TZID` parameter is *"floating
   time, regardless of the existence of 'VTIMEZONE' calendar components"* — floating time is almost never
   what you want for a ticketed event.

3. **`UNTIL` is UTC.** RFC 5545 requires the `UNTIL` value to be expressed in UTC when `DTSTART` is
   timezone-referenced. Easy to get wrong; off-by-one-occurrence bugs at series boundaries come from here.
   ([RFC 5545 §3.3.10](https://datatracker.ietf.org/doc/html/rfc5545#section-3.3.10))

For completeness, RFC 5545's DST-ambiguity rules — irrelevant to IST, relevant the day you aren't:
a local time occurring twice (autumn fall-back) *"refers to the first occurrence"*; a local time that
does not occur (spring forward) *"is interpreted using the UTC offset before the gap."*

### 2.5 Recommended design — recurrence

**Hybrid: an `RRULE` string on the series as the authoring intent, plus materialised `event_occurrences`
rows as the source of truth for everything that carries money or people.**

| Concern | Design |
|---|---|
| Series | `event_series` — `rrule text` (RFC 5545), `timezone text` (IANA, default `Asia/Kolkata`), `dtstart`, plus all shared content (banner, description, host, links) |
| Occurrences | `event_occurrences` — `series_id` (nullable, so one-off events are just an occurrence with no series), `starts_at timestamptz`, `ends_at`, `occurrence_key` (the original slot, our `originalStartTime`, stable across reschedules), per-occurrence overrides (`title_override`, `venue_override`, `capacity_override`, `status`), `detached_from_series bool` |
| Registrations FK | Always to `event_occurrences.id`. **Never to the series.** This one choice eliminates most of §2.3 |
| Generation | Edge Function on a cron: keep a **rolling 12-month horizon** materialised. Never generate infinite rows |
| One-off events | The same table, `series_id IS NULL`. No branching in queries, no second code path — this is worth a lot |
| Cap | Hard-limit a series to **~100 materialised occurrences** in the horizon. Cal.com's 32 is defensible; 100 gives weekly-for-two-years room. Reject unbounded rules at authoring time |
| Edit scope | Explicit three-way choice in the UI, borrowed from Google: **this occurrence** / **this and following** / **entire series**. "This and following" = Google's split (set `UNTIL` on the old series, create a new series from the target). Do not invent a fourth option |
| Cancellation | Soft. `status ∈ ('scheduled','cancelled','completed')`. Never a hard delete on a row with registrations |
| DST | Expand in `Asia/Kolkata` (or `events.timezone`), store `timestamptz`, display dual-zone for online events. Use a maintained expander (`rrule.js` on Node/Edge) rather than hand-rolling `FREQ` arithmetic |

Rationale for hybrid over pure RRULE, in one line: **you cannot foreign-key a registration to a
computed date.** Everything else follows.

---

## 3. India-specific compliance and payments

### 3.1 Razorpay: which primitive for a shareable registration link?

| Primitive | Reusable by many payers? | Fits our flow? |
|---|---|---|
| **Orders API + Checkout** | N/A — one order per buyer, created server-side | **Yes.** The right choice |
| **Payment Links** | One link ≈ one intended payment. `reference_id` is *"unique... maximum 40 characters"* and prevents duplicate creation; `expire_by` must be *"at least 15 minutes in the future and cannot exceed 6 months"* | Only for one-off invoicing / offline sales |
| **Payment Pages** | Yes — a hosted, branded, shareable URL with *"memorable custom URLs"* and custom input fields | Tempting, but it puts registration data in Razorpay's dashboard instead of our database. Reject |

([Razorpay: Payment Links](https://razorpay.com/docs/payments/payment-links/),
[Create Standard Payment Link API](https://razorpay.com/docs/api/payments/payment-links/create-standard/),
[Payment Pages](https://razorpay.com/docs/payments/payment-pages/),
[Orders API](https://razorpay.com/docs/api/orders/))

**Razorpay does not have a dedicated "events" product.** The event-ticketing flow is built from
Orders + Checkout + Webhooks like any other commerce flow — see [§7](#7-could-not-confirm).

The shareable link in our design is **our own URL** (`unikbiz.com/e/<slug>`), not a Razorpay URL. The
registration form lives on our page; only at "Pay" do we mint a Razorpay Order server-side for that one
attendee. This keeps attendee data, capacity, and holds under our control — which is the entire point.

### 3.2 Webhooks: what to trust

- `order.paid` and `payment.captured` both fire on capture — *"once a payment is captured, the order is
  marked paid. This is reflected in the `order.paid` and `payment.captured` webhook events as well."*
  ([Razorpay: Orders webhooks](https://razorpay.com/docs/webhooks/orders/))
- **Verify the signature** over the **raw** body: `X-Razorpay-Signature` is an HMAC-SHA256, hex-encoded,
  keyed with the *webhook secret* (distinct from the API key). Razorpay is emphatic: *"ensure that the
  webhook body passed as an argument is the raw webhook request body. Do not parse or cast the webhook
  request body."*
  ([Razorpay: Validate and Test Webhooks](https://razorpay.com/docs/webhooks/validate-test/))
- **Assume duplicates and out-of-order delivery.** *"There could be scenarios where your endpoint might
  receive the same webhook event multiple times. This is an expected behaviour."* Deduplicate on the
  **`x-razorpay-event-id`** header, which is unique per event. Also: *"you may not always receive the
  webhooks in the order"* they occurred. ([Razorpay: About Webhooks](https://razorpay.com/docs/webhooks/))

Verify on the **client return** *and* on the **webhook**, and make both paths converge on the same
idempotent "issue the ticket" routine. Client-return-only loses tickets when the buyer closes the tab;
webhook-only makes the buyer stare at a spinner.

### 3.3 GST on event tickets

**The ₹500 rule.** Notification 12/2017-Central Tax (Rate) entry 81 exempts *"services by way of right to
admission to — (a) circus, dance, or theatrical performance including drama or ballet; (b) award function,
concert, pageant, musical performance or any sporting event other than a recognised sporting event;
(c) recognised sporting event; (d) planetarium"* where consideration is **not more than ₹500 per person**.
The ₹500 figure came via Notification 2/2018-Central Tax (Rate) (the original threshold was ₹250).
([Notification 12/2017-CT(R), CBIC PDF](https://cbic-gst.gov.in/hindi/pdf/central-tax-rate/Notification12-CGST.pdf),
[Notification 2/2018-CT(R)](https://www.consultease.com/gst-notifications/notification-no-22018-central-tax-rate/))

**Post-September-2025 position.** The 56th GST Council (3 Sep 2025) reshuffled rates effective
**22 September 2025**. The Council's own FAQ states that admission to *"other sporting events including
recognised sporting events"* at **≤ ₹500 continues to be exempt**, and **above ₹500 continues at 18%**;
separately, admission to casinos, race clubs, and IPL-type sporting events moved to **40%**.
([GST Council FAQ on the 56th meeting, PDF](https://gstcouncil.gov.in/sites/default/files/2025-09/faq_0.pdf),
[PIB press release](https://www.pib.gov.in/PressReleseDetailm.aspx?PRID=2163560&reg=3&lang=2),
[Notification 09/2025-CT(R) dated 17.09.2025](https://taxreply.com/gst/GST_Rate_Changes_From_22_Sep_2025_-_Key_Notifications-1649.html))

**Which is relevant to Uniklife?** A B2B community meetup, workshop, or conference is **not** a
circus/concert/sporting event. Entry 81 does not obviously cover it. The realistic classification is
**event admission / event management services at 18%** — Razorpay's own guide puts event management
services at **18% under SAC 9983**, with the place of supply being *"the location where the event is
actually held"* and, *"for events outside India, the location of the recipient."*
([Razorpay Learn: GST on Event Management](https://razorpay.com/learn/gst-on-event-management/))

| Scenario | Position |
|---|---|
| Free ticket (₹0) | No consideration ⇒ no GST |
| Business meetup / workshop / conference, paid | **18%**, SAC 9983. Do not assume the entry-81 ₹500 exemption applies |
| Cultural performance / concert ≤ ₹500 | Exempt under entry 81 |
| Cultural performance / concert > ₹500 | 18% |
| Online event, attendee in India | Place of supply rules for online events differ from physical ones — **get this confirmed** ([§7](#7-could-not-confirm)) |

**Do not hard-code a rate.** Store `gst_rate_percent` and `sac_code` **per ticket type**, defaulted to
18 / 9983, admin-overridable, and **snapshot both onto the order at purchase**. Rates change; issued
tickets must not.

Registration threshold, for context on when this bites at all: **₹20 lakh** aggregate turnover
(₹10 lakh for special-category states) ([Razorpay Learn](https://razorpay.com/learn/gst-on-event-management/)).

### 3.4 What a ticket must legally show in India

Rule 46 of the CGST Rules lists the mandatory tax-invoice particulars: the heading "Tax Invoice",
supplier name/address/**GSTIN**, a **unique consecutive invoice number (max 16 characters)**, date,
recipient details and GSTIN where registered, **place of supply**, **HSN/SAC**, description, quantity,
taxable value, **rate**, and the **CGST/SGST or IGST split**, plus a signature or digital signature.
([taxinformation.cbic.gov.in — Rule 46](https://taxinformation.cbic.gov.in/content/html/tax_repository/gst/rules/cgst_rules/active/chapter6/rule46_v1.00.html),
[Rule 46 explainer](https://taxguru.in/goods-and-service-tax/tax-invoice-requirements-section-31-cgst-act-gst-rule-46.html))

**The ticket-as-invoice precedent.** Rule 54(4A), inserted with effect from **01.09.2019**, provides that
a registered person supplying admission to exhibition of cinematograph films in multiplex screens *"shall
be required to issue an electronic ticket and the said electronic ticket shall be deemed to be a tax
invoice for all purposes of the Act, even if such ticket does not contain the details of the recipient of
service but contains the other information as mentioned under rule 46."* Non-multiplex screens may opt in.
([CGST Rule 54, CBIC](https://taxinformation.cbic.gov.in/content/html/tax_repository/gst/rules/cgst_rules/active/chapter6/rule54_v1.00.html),
[Rule 54 explainer](https://caclub.in/rule-54-of-cgst-rules-2017-tax-invoice-in-special-cases/))

That relief is written for **cinematograph films in multiplexes**. It is *not* a general "any event ticket
is an invoice" rule, and I am not asserting it covers a B2B meetup — see [§7](#7-could-not-confirm).
The safe engineering answer, which sidesteps the question entirely:

> **Issue two artefacts.** A **QR ticket** (pretty, app-rendered, the thing at the door) and a **separate
> GST tax invoice** (Rule 46-complete, downloadable PDF, emailed on payment). The ticket carries the
> attendee-facing fields; the invoice carries the statutory ones. Never try to make one document do both.

Also worth flagging: **entertainment tax was subsumed into GST**, but **local bodies retain the power to
levy entertainment tax** under Article 243X/243Y — some municipal corporations do. If Uniklife ever runs
large ticketed public events in a specific city, that is a local check, not a national one.
([§7](#7-could-not-confirm))

### 3.5 Refunds and cancellation

**Failed transactions** (money debited, ticket not issued) are governed by RBI's Harmonisation of
Turn Around Time framework: auto-reversal within **T+5 days**, with compensation of **₹100 per day** of
delay beyond that. ([RBI circular DPSS.CO.PD No.629/02.01.014/2019-20, 20 Sep 2019](https://www.rbi.org.in/Scripts/NotificationUser.aspx?Id=11693))

**Merchant-initiated refunds** (we cancel an event) sit under the Consumer Protection (E-Commerce)
Rules, 2020, which require an e-commerce entity to effect refunds *"within a reasonable period of time,
or as prescribed under applicable laws."*
([Consumer Protection (E-Commerce) Rules, 2020, PDF](https://consumeraffairs.nic.in/sites/default/files/E%20commerce%20rules.pdf))

**Razorpay mechanics:**

| | Behaviour |
|---|---|
| Normal speed | *"processed via standard speed and will take 5-7 working days"* |
| Optimum speed | Instant where possible (IMPS/NEFT/UPI), automatic fall-back to normal otherwise |
| Instant refunds | *"refunds shall hit the end-customer's account within 2 minutes of initiation"* |
| Partial refunds | Supported; amount must be less than the payment amount |
| Reversal | **"Once a refund is issued, it cannot be canceled or reversed."** |

([Razorpay: Set Refund Speed](https://razorpay.com/docs/payments/refunds/refund-speed/),
[About Instant Refunds](https://razorpay.com/docs/payments/refunds/instant/),
[Refunds FAQs](https://razorpay.com/docs/payments/refunds/faqs/))

### 3.6 Recommended design — India payments & compliance

1. **Orders API, not Payment Links.** Server-side order creation per attendee, from an Edge Function.
   Our own shareable URL. Razorpay never holds the registration.
2. **Idempotency everywhere.** Dedup on `x-razorpay-event-id`; a unique index on
   `(razorpay_payment_id)` in the orders table; the ticket-issuing routine safe to call N times.
3. **Snapshot tax onto the order.** `base_amount`, `gst_rate_percent`, `gst_amount`, `sac_code`,
   `total_amount`, `place_of_supply`, `gstin_of_supplier` — all frozen at purchase. Never recompute
   from live event data.
4. **Two documents.** QR ticket + separate Rule 46 tax invoice PDF. Invoice numbers from a
   **gapless, sequential, per-financial-year** Postgres sequence (max 16 chars, e.g. `UNK/25-26/000148`).
   Gapless matters: a sequence with holes invites questions at audit.
5. **Free tickets skip the invoice** — no consideration, no tax invoice. Still issue the QR ticket.
6. **Refunds are first-class, not an afterthought.** Cancelling an occurrence enqueues a refund per paid
   order. Use `speed: optimum`. Store `razorpay_refund_id` and reconcile from the `refund.processed`
   webhook. Void the associated tickets so the scanner rejects them at the door.
7. **A written, versioned refund policy** shown at checkout and stored with the order (which version the
   buyer agreed to). This is the cheapest possible defence against a consumer complaint.
8. **Have a CA sign off** on the SAC code and the online-event place-of-supply treatment before the first
   paid event goes live. Nothing in this document is tax advice.

---

## 4. Check-in UX at a real venue

Registration desks are hostile environments: bad light, no signal, a queue, one volunteer, and someone's
phone at 2% brightness with a cracked screen. Most scanner apps fail on ergonomics, not on cryptography.

### 4.1 What scanner apps get right and wrong

| Concern | Wrong | Right |
|---|---|---|
| **Camera permission** | Asked cold on app launch, or blocking the whole app | Ask **at the moment the scanner opens**, with a one-line reason. Handle permanent denial with a "Open Settings" button. Expo's `CameraView` exposes the permission hook directly ([Expo Camera docs](https://docs.expo.dev/versions/latest/sdk/camera/)) |
| **Torch** | Buried in a menu, or absent | A big, persistent, **stateful** toggle on the scan screen. Indoor Indian venues at 7pm are dark. `enableTorch` is a first-class `CameraView` prop |
| **Continuous vs single** | Fire on every frame | Continuous camera, but **latch after a successful decode**. This is the single most common bug: *"the `onBarcodeScanned` callback can fire rapidly, sometimes multiple times for a single scan... standard practice to disable scanning immediately after the first successful read"* ([Scanbot](https://scanbot.io/blog/react-native-vision-camera-vs-expo-camera/)). Debounce ~1.5 s, and additionally ignore a repeat of the *same code* within ~5 s |
| **Feedback** | A silent toast | **Sound + haptic + full-screen colour.** Distinct patterns: green + single beep + light haptic = admitted; red + double beep + heavy haptic = rejected; amber = already-scanned. Staff must be able to work by ear alone, eyes on the queue |
| **Duplicate scan** | "Error" | Show **when** and **at which gate** it was first scanned, plus the attendee's name and photo. That turns a dead end into a conversation. Eventbrite's three modes — **Default / Scan to check out / Validate Only** — are worth copying wholesale; "Validate Only" is invaluable for a roving supervisor who must not mutate state ([Eventbrite Help](https://www.eventbrite.com/help/en-us/articles/741083/how-to-check-in-attendees-at-the-event-with-eventbrite-organizer/)) |
| **Manual fallback** | None — attendee is turned away | **Mandatory.** Search by name / mobile / short ticket ID against the local roster. Eventbrite: *"if someone forgets their ticket, you can quickly look them up by name."* Manual check-ins must be flagged `method = 'manual'` and attributed to the staff member |
| **Multiple scanners at one door** | Silent double-admits, unattributable | Every device gets a `gate_id` + `device_id`. Realtime channel per occurrence so devices see each other's check-ins within a second when online. Conflicts surfaced, never swallowed |
| **Ergonomics** | Portrait-only, small target, no counter | Large scan region, works one-handed, **live counter** (`checked-in / total`) always visible. Keep the screen awake. Warn on low battery |
| **Wrong event** | "Invalid ticket" | Say *"This ticket is for **[other event name]**, 14 March"*. Distinguishing "wrong event" from "fake" saves the volunteer from an argument |

### 4.2 Recommended design — check-in

**Scanner lives in the existing Expo app, gated by staff assignment. Roster-cached, offline-tolerant,
optimistic with reconciliation.**

| | Design |
|---|---|
| Access | `event_staff(occurrence_id, user_id, role, gate_id)`. RLS: a scanner can only read the roster for occurrences they are assigned to. Admin can assign; staff cannot self-assign |
| Pre-flight | On opening the scanner: pull the full roster for that occurrence (`code_hash`, `ticket_id`, `name`, `username`, `mobile`, `business_name`, `status`) into SQLite/MMKV. Show a "Roster: 412 tickets, synced 2 min ago" banner |
| Online path | Scan → optimistic green → RPC `redeem_ticket(code, gate_id, device_id, scanned_at)` → confirm or correct within ~300 ms. Optimistic is correct here: a 2-second wait per attendee is a 15-minute queue at 400 people |
| Offline path | Validate against local roster + mark locally + queue. Persistent **"OFFLINE — 23 scans queued"** banner. Never hide it |
| Sync | On reconnect, replay the queue with client `scanned_at` preserved. Server keeps the **earliest** scan as the admit and records later ones as `duplicate_offline` |
| Conflicts | Admin dashboard "Scanned twice" report, per gate, with timestamps. A human resolves |
| Modes | Check in / Check out / Validate only |
| Manual | Always-visible search. Flags the scan as manual |
| Audit | Every scan row is kept — admitted, duplicate, invalid, wrong-event, manual. This is the security model, not the logging |

---

## 5. Capacity and waitlists

### 5.1 The three races

1. **Free registration oversell.** Trivial to fix — do the capacity check and the insert in **one atomic
   statement**, server-side.
2. **Paid registration oversell.** The last 3 seats, 20 people in Razorpay Checkout. Whoever pays first
   should win; without holds, all 20 pay and 17 get refunds and a bad memory of Uniklife.
3. **Payment succeeds after capacity is gone** — the hold expired mid-UPI-PIN, or an async method
   settled late. **Unavoidable.** You cannot make it impossible; you can only make it graceful.

### 5.2 How the platforms handle it

**Stripe** is the clearest published pattern, and it is exactly hold-with-expiry. Its "Manage limited
inventory" guide opens with the event-ticketing case verbatim: *"an event ticket seller wants to allow
customers only a few minutes to buy their selected tickets before cancelling the sale and making those
tickets available again."* Mechanics:

- `expires_at` on the Checkout Session — *"must be between 30 minutes and 24 hours after the current
  time"*, defaulting to 24 hours.
- A manual `POST /v1/checkout/sessions/{id}/expire` to kill a session immediately.
- On expiry Stripe fires **`checkout.session.expired`** — *"configure your webhook endpoint to listen for
  this event so your webhook handler can return to inventory any items reserved in the expired session."*

([Stripe: Manage limited inventory](https://docs.stripe.com/payments/checkout/managing-limited-inventory))

**Razorpay has no equivalent.** There is no session-expiry webhook and no inventory concept — Payment Links
have `expire_by` (min 15 minutes, max 6 months) but that's an invoicing feature, not a hold.
**We must implement holds ourselves.** ([§7](#7-could-not-confirm))

**Eventbrite** models capacity at two levels and lets the tighter one win: *"Event capacity is the total
number of available tickets across all ticket types... If either your event capacity is reached, your
event will be sold out even if individual ticket types still have quantity available."* Waitlists
*"automatically trigger when a specific ticket type sells out or when your event reaches capacity."*
([Eventbrite: create and edit ticket types](https://www.eventbrite.com/help/en-us/articles/644100/how-to-create-custom-ticket-types/),
[Eventbrite: set up a waitlist](https://www.eventbrite.com/help/en-us/articles/811539/how-to-set-up-an-event-waitlist/))

### 5.3 Recommended design — capacity & waitlists

**Postgres-native holds with a TTL. No Redis** — the volumes here are community events, not IPL finals,
and a second datastore is operational debt for a race that Postgres settles correctly on its own.

| | Design |
|---|---|
| Counters | `event_occurrences.capacity`, `capacity_held`, `capacity_confirmed`. Available = `capacity - held - confirmed` |
| Hold | `event_holds(id, occurrence_id, ticket_type_id, user_id, qty, expires_at, razorpay_order_id, state)` |
| Acquire | SECURITY DEFINER RPC. Single statement: `UPDATE event_occurrences SET capacity_held = capacity_held + $qty WHERE id = $1 AND capacity - capacity_held - capacity_confirmed >= $qty RETURNING *`. **Zero rows returned ⇒ sold out.** One statement, no explicit locking, no oversell |
| TTL | **10 minutes.** Long enough for UPI PIN + bank OTP on a bad connection; short enough that a sold-out event recycles inventory while people still care |
| Reclaim | Lazy on the next acquire (`expires_at < now()`) **and** a sweeper Edge Function every minute. Lazy alone leaves ghost capacity on a quiet event; sweeper alone leaves a 60-second dead window |
| Confirm | On verified payment: hold → confirmed, decrement `capacity_held`, increment `capacity_confirmed`, issue ticket — **one transaction, idempotent on `razorpay_payment_id`** |
| **Late payment, capacity gone** | Three-step policy, in order: **(1)** if `capacity - confirmed > 0`, honour it — capacity freed up, everyone wins. **(2)** else if an overbook buffer is configured (default 0, admin-settable per occurrence), honour it and flag to admin. **(3)** else auto-refund at `optimum` speed, notify with an apology, and **auto-place them at the top of the waitlist**. Never leave them silently charged, and never make them ask |
| Waitlist | `event_waitlist(occurrence_id, user_id, position, state, offered_at, offer_expires_at)`. On any release, offer to position 1 with a **time-boxed claim window (24 h, or 2 h if the event is <48 h away)**. Expired offer → next in line, automatically |
| Two-level capacity | Occurrence-level total **and** per-ticket-type quantity; the tighter binds. Copy Eventbrite here — it's the model organisers already understand |
| Anti-abuse | Max concurrent holds per user (default 1), max tickets per order, and reject a new hold while an unexpired one exists for the same occurrence |
| Realtime | Publish `event_occurrences` so "3 seats left" is live in web and mobile. Already the pattern in `0025_events_live.sql` |
| Backstop | Keep a **partial unique index** and a `CHECK (capacity_confirmed <= capacity + overbook_buffer)`. If the application logic ever regresses, the database refuses rather than overselling ([PostgreSQL partial indexes](https://www.postgresql.org/docs/current/indexes-partial.html)) |

---

## 6. Free vs paid registration in one system

### 6.1 How the platforms model it

**Eventbrite** has one concept — a **ticket type** — with three flavours: **Paid, Free, Donation**. You can
create *"unlimited ticket types for paid, free, or donation entries,"* each with its own name,
description, quantity, and **its own sales start/end dates** (which is how Early Bird works: it's not a
discount, it's a ticket type with an end date). Donation tickets default to unlimited quantity and
*"won't sell out and won't count toward your event capacity"* unless you set a quantity.
([Eventbrite: ticket tiers](https://www.eventbrite.com/features/ticket-tiers/),
[Eventbrite: create and edit ticket types](https://www.eventbrite.com/help/en-us/articles/644100/how-to-create-custom-ticket-types/),
[Eventbrite: donation ticketing](https://www.eventbrite.com/features/donation-ticketing/))

**The lesson is uniformity.** There is no "free event" object and no "paid event" object. There is an event
with ticket types, and `price = 0` is not a special case — it is a value. Systems that branch on
`if (event.isFree)` end up with two divergent registration flows, two check-in paths, and two sets of bugs.

### 6.2 Recommended design — ticket types

**One `event_ticket_types` table. Price is a column. `price_amount = 0` means free. Nothing else changes.**

| Column | Notes |
|---|---|
| `id`, `occurrence_id` | Types hang off the **occurrence**, not the series, so occurrence 5 can have different pricing |
| `name`, `description` | "Member — Free", "Guest — ₹500", "Early Bird" |
| `kind` | `free` \| `paid` — **derived from price, stored for query convenience only.** Never the source of truth |
| `price_amount` (paise, int), `currency` | `0` for free. Integers only — never floats for money |
| `gst_rate_percent`, `sac_code` | Default 18 / 9983, admin-overridable, snapshotted onto the order |
| `price_inclusive_of_tax` | Indian buyers expect the displayed price to be what they pay. Default **true** and back-compute the base |
| `quantity`, `quantity_sold` | `NULL` = unlimited, but still bounded by occurrence capacity |
| `sales_start_at`, `sales_end_at` | Early Bird without a separate discount system |
| `min_per_order`, `max_per_order` | Default 1 / 5 |
| `visibility` | `public` \| `hidden` \| `invite_only` — an unlisted-link comp ticket for a speaker or sponsor |
| `eligibility` | Uniklife-specific and valuable: restrict a type to a plan tier (Pro/Max), a community, or a Uniklife journey stage. Ties the events module into the platform instead of bolting on |
| `requires_approval` | Register → pending → admin approves → ticket issued. B2B events often want this |
| `sort_order`, `status` | — |

**The flow is one flow.** Register → pick type → hold → **if `total_amount == 0`, skip the payment step
entirely and confirm immediately; otherwise create a Razorpay order and confirm on webhook** → issue
ticket. The only branch in the entire system is that single skip. Ticket issuance, QR generation, email,
check-in, and the scanner never learn whether the ticket was free.

Corollaries worth stating explicitly:

- A free ticket **still gets a QR and is still single-use.** Free does not mean unmanaged — free events
  are exactly where no-shows and gate-crashers happen.
- A free ticket gets **no GST invoice** (no consideration) but does get a confirmation email.
- An event that mixes free and paid types is normal, not an edge case: "Members free / Guests ₹500" is
  probably Uniklife's most common configuration.
- Cancellation of a free ticket needs no refund path — but it **must** release capacity to the waitlist,
  which is the same code path as a paid cancellation minus the Razorpay call.

---

## 7. Could not confirm

Listed rather than guessed. Each needs a decision or an authoritative check before build.

| # | Item | Status |
|---|---|---|
| 1 | **BookMyShow / District QR internals** — payload format, whether static or rotating, offline validation | No primary source exists. Only secondary/blog descriptions of "unique booking id in a QR". I have **not** verified the payload structure of either |
| 2 | **Eventbrite offline check-in specifics** — cache size, sync algorithm, conflict resolution | Marketing pages assert offline support and cross-device realtime sync; the Help Centre article on check-in *does not mention offline mode at all*. No technical documentation found |
| 3 | **Razorpay event-ticketing product** | Found **no** Razorpay product specific to event ticketing (no inventory, no session-expiry webhook, no holds). I believe none exists, but I cannot prove a negative from docs |
| 4 | **Razorpay Payment Links `reusable` parameter** | Sometimes claimed to exist. The Create Standard Payment Link API reference I fetched **does not list it**. Do not design around it |
| 5 | **GST place of supply for *online* events** | The event-management rule (place where the event is held) is documented; how it applies to a Zoom event with attendees across states/countries is a genuinely contested area (B2B vs B2C, OIDAR interaction). **CA sign-off required** |
| 6 | **Whether entry 81's ₹500 exemption covers a B2B business meetup** | Entry 81 enumerates circus/dance/theatrical/award/concert/pageant/musical/sporting/planetarium. A business networking event is not obviously any of these. My recommendation (18%, SAC 9983) is the conservative reading, **not a confirmed position** |
| 7 | **Whether Rule 54(4A) ticket-as-invoice relief extends beyond cinema** | The rule's text is explicitly about *cinematograph films in multiplex screens*, with an opt-in for non-multiplex *screens*. I found no authority extending it to general events. Hence the two-document recommendation |
| 8 | **Local-body entertainment tax** | Municipal corporations retain the power to levy it in some states. Which cities, at what rates, for what event categories — not researched. Per-city check if large public ticketed events happen |
| 9 | **Ticketmaster SafeTix official spec** | The technical detail in §1.2 comes from conduition's reverse-engineering, which is careful and reproducible but **unofficial**. Ticketmaster's own page confirms none of the internals |
| 10 | **SafeTix bearer-token lifetime (~20 h)** | conduition cites Ticketmaster developer documentation for this; I did not independently verify it against that documentation |
| 11 | **Luma's internal recurrence model** | Luma's *user-facing* answer is cloning. Whether anything richer exists in their data model is not public |
| 12 | **DPDP Act operational requirements** for attendee data (consent notice wording, retention limits, breach notification) | Not researched. The Act is in force with rules notified; the specifics of consent-notice and retention for event attendee lists need a separate pass |
| 13 | **Razorpay settlement timing / MDR for our account** | Account-specific. Affects refund float on a cancelled event — if settlement has already occurred, a mass refund draws on balance |

---

## 8. Open decisions for the team

1. **Revoke the broad grant.** `0025_events_live.sql` currently does
   `grant insert, update, delete on events to authenticated`. The brief says **only admin and staff may
   create events**. That grant plus permissive RLS is the gap — RLS policies must be rewritten to
   `is_platform_admin() OR is_platform_staff()` for write, and the table grant narrowed. Existing
   `host_id`-based host-can-manage policies in `0038` need the same treatment: **host is now a display
   field (`host_name`), not an authorisation principal.**
2. **`event_registrations` vs `event_tickets`.** The existing `interested`/`going` RSVP model is a
   *social* signal; a ticket is a *financial and access* artefact. Recommend keeping registrations as-is
   for the RSVP/interest UX and adding `event_orders` + `event_tickets` alongside, rather than
   overloading the existing table.
3. **Is the QR scanner a new Expo screen or a separate app?** Recommend a screen in the existing app,
   role-gated — staff already sign in there, and a second app is a second release train.
4. **Wallet passes (Apple/Google).** Genuinely nice for a door queue. Out of scope for v1; note that
   Google Wallet's transit/event pass flow uses signed JWTs, which would be a *second* credential format
   to maintain ([Google Wallet JWT docs](https://developers.google.com/wallet/tickets/transit-passes/qr-code/use-cases/jwt)).
5. **Offline mode on or off for v1?** It doubles the check-in complexity. Recommend: ship online-only
   with an aggressive local roster cache and manual lookup, then add queued-offline scans in v1.1 once
   real venue conditions are known.
6. **Who owns refunds operationally** when an occurrence is cancelled — automatic, or admin-approved
   per order? Recommend automatic with an admin override, because manual refunds don't happen.

---

## 9. Source index

**Standards**
- [RFC 5545 — iCalendar](https://datatracker.ietf.org/doc/html/rfc5545) · [§3.3.10 RECUR](https://datatracker.ietf.org/doc/html/rfc5545#section-3.3.10) · [EXDATE §3.8.5.1](https://icalendar.org/iCalendar-RFC-5545/3-8-5-1-exception-date-times.html)
- [IANA Time Zone Database](https://www.iana.org/time-zones)

**Calendar / recurrence**
- [Google Calendar API — Recurring events](https://developers.google.com/workspace/calendar/api/guides/recurringevents)
- [Google Calendar API — Events: instances](https://developers.google.com/workspace/calendar/api/v3/reference/events/instances)
- [Cal.com — Recurring events](https://cal.com/help/event-types/recurring-events)
- [Luma — Multi-Session / Recurring Events](https://help.luma.com/p/multi-session-recurring-events)

**Ticketing / QR security**
- [conduition — Reverse Engineering TicketMaster's Rotating Barcodes (SafeTix)](https://conduition.io/coding/ticketmaster/)
- [Ticketmaster — SafeTix](https://www.ticketmaster.com/safetix) · [Ticketmaster Business — SafeTix 2025](https://business.ticketmaster.com/harness-the-power-of-safetix-in-2025/)
- [TechCrunch (2019) — Ticketmaster ends screenshots](https://techcrunch.com/2019/05/16/ticketmaster-put-an-end-to-screenshots-with-new-digital-ticket-technology/)
- [Eventbrite — Check-in app](https://www.eventbrite.com/features/check-in-app/) · [Organizer app](https://www.eventbrite.com/organizer/features/organizer-check-in-app/) · [Help: check in attendees](https://www.eventbrite.com/help/en-us/articles/741083/how-to-check-in-attendees-at-the-event-with-eventbrite-organizer/)
- [Google Wallet — JWT for QR tickets](https://developers.google.com/wallet/tickets/transit-passes/qr-code/use-cases/jwt)

**Payments**
- [Razorpay — Orders API](https://razorpay.com/docs/api/orders/) · [Payment Links](https://razorpay.com/docs/payments/payment-links/) · [Create Standard Payment Link](https://razorpay.com/docs/api/payments/payment-links/create-standard/) · [Payment Pages](https://razorpay.com/docs/payments/payment-pages/)
- [Razorpay — About Webhooks](https://razorpay.com/docs/webhooks/) · [Orders webhook events](https://razorpay.com/docs/webhooks/orders/) · [Validate and test webhooks](https://razorpay.com/docs/webhooks/validate-test/)
- [Razorpay — Refund speed](https://razorpay.com/docs/payments/refunds/refund-speed/) · [Instant refunds](https://razorpay.com/docs/payments/refunds/instant/) · [Refunds FAQ](https://razorpay.com/docs/payments/refunds/faqs/)
- [Stripe — Manage limited inventory](https://docs.stripe.com/payments/checkout/managing-limited-inventory)

**India tax & consumer law**
- [Notification 12/2017-Central Tax (Rate) — CBIC PDF](https://cbic-gst.gov.in/hindi/pdf/central-tax-rate/Notification12-CGST.pdf)
- [Notification 2/2018-Central Tax (Rate)](https://www.consultease.com/gst-notifications/notification-no-22018-central-tax-rate/)
- [GST Council — FAQs on the 56th meeting (PDF)](https://gstcouncil.gov.in/sites/default/files/2025-09/faq_0.pdf) · [PIB press release](https://www.pib.gov.in/PressReleseDetailm.aspx?PRID=2163560&reg=3&lang=2)
- [CGST Rule 46 — CBIC](https://taxinformation.cbic.gov.in/content/html/tax_repository/gst/rules/cgst_rules/active/chapter6/rule46_v1.00.html)
- [CGST Rule 54 — CBIC](https://taxinformation.cbic.gov.in/content/html/tax_repository/gst/rules/cgst_rules/active/chapter6/rule54_v1.00.html)
- [Razorpay Learn — GST on Event Management](https://razorpay.com/learn/gst-on-event-management/)
- [RBI — Harmonisation of Turn Around Time (2019)](https://www.rbi.org.in/Scripts/NotificationUser.aspx?Id=11693)
- [Consumer Protection (E-Commerce) Rules, 2020 (PDF)](https://consumeraffairs.nic.in/sites/default/files/E%20commerce%20rules.pdf)

**Engineering**
- [PostgreSQL — SELECT locking clause](https://www.postgresql.org/docs/current/sql-select.html#SQL-FOR-UPDATE-SHARE) · [Partial indexes](https://www.postgresql.org/docs/current/indexes-partial.html)
- [Supabase — Managing indexes](https://supabase.com/docs/guides/database/postgres/indexes)
- [Expo — Camera (CameraView, barcode scanning, torch)](https://docs.expo.dev/versions/latest/sdk/camera/)
- [Scanbot — react-native-vision-camera vs expo-camera](https://scanbot.io/blog/react-native-vision-camera-vs-expo-camera/)

*Vendor/secondary sources, used only where no primary source exists and flagged as such in the text:*
[legit.events](https://legit.events/features/access-control-scanning),
[Nox-Tickets](https://noxorigin.com/offline-ticket-scanner/),
[Scanova](https://scanova.io/blog/qr-codes-in-movies-and-entertainment/),
[GeeksforGeeks — Design BookMyShow](https://www.geeksforgeeks.org/system-design/design-bookmyshow-a-system-design-interview-question/),
[TaxGuru — Rule 46](https://taxguru.in/goods-and-service-tax/tax-invoice-requirements-section-31-cgst-act-gst-rule-46.html),
[CA Club — Rule 54](https://caclub.in/rule-54-of-cgst-rules-2017-tax-invoice-in-special-cases/),
[taxreply — GST rate changes from 22 Sep 2025](https://taxreply.com/gst/GST_Rate_Changes_From_22_Sep_2025_-_Key_Notifications-1649.html)
