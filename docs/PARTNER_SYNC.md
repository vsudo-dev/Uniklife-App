# Uniklife member sync — integration guide

For the engineering team at the partner platform.

This describes how to keep member records in step between your platform and
Uniklife, in both directions. Everything below is live and testable today; you
do not need anything from us beyond a connection key and a shared secret, both
of which we will send you separately.

---

## 1. What we need from you first

Two things, and the integration cannot be switched on without them.

### a. One real member record

A single example of the JSON you send when a member is created or changed —
real field names, real nesting, real values. Not a schema, an actual record
(you can redact the personal details, but keep the shape).

We map your field names onto ours from that sample. Without it we would be
guessing at your payload shape, and a mapping built on a guess fails against
the first real record.

### b. Confirmation of your member level values

**Confirmed 2026-09-21: BOSS, UBM, MSGB, SIP, VKM** — the same five names we
use, so no translation is needed. We recognise them as sent, in any case and
with any surrounding whitespace.

We only need to hear from you again on this if that list is incomplete, or if
older records still carry a retired value, or when you add a sixth level. Any
value outside those five will be rejected rather than guessed — see §5.

---

## 2. The five member levels

Uniklife stores exactly five levels, lowest to highest:

```
boss  →  ubm  →  msgb  →  sip  →  vkm
```

These are stored lowercase and enforced by a database constraint.

**Your platform uses the same five names, so nothing needs translating.** Send
`MSGB`, `msgb` or ` Msgb ` — all three are understood as the same level.

If you ever introduce a level we do not have, or rename one, tell us before you
start sending it. We will add a translation rule. Until we do, records carrying
that value will be rejected rather than guessed at.

---

## 3. Sending us changes (your webhook → us)

### Endpoint

```
POST https://api.unikbiz.com/functions/v1/user-sync?receive=<your-connection-key>
```

### Required headers

| Header | Value |
|---|---|
| `apikey` | The Uniklife anon key we send you. **Required.** |
| `Content-Type` | `application/json` |
| `webhook-id` | A unique id for this delivery. Reused on retries of the same event. |
| `webhook-timestamp` | Unix seconds. |
| `webhook-signature` | `v1,<hex>` — see below. |

> **The `apikey` header is not optional and is easy to miss.** Without it the
> request is rejected with `401 UNAUTHORIZED_NO_AUTH_HEADER` by our platform
> gateway before it reaches our code — so you would see a 401 that has nothing
> to do with your signature being wrong. If you get a 401 mentioning
> "Missing authorization header", this is why.

### Signature

HMAC-SHA256 over the string `{webhook-id}.{webhook-timestamp}.{raw body}`,
hex-encoded, using the shared secret we send you. This is the
[Standard Webhooks](https://www.standardwebhooks.com/) scheme.

```js
const signed = `${webhookId}.${timestamp}.${rawBody}`;
const sig = crypto.createHmac("sha256", SECRET).update(signed).digest("hex");
// header: webhook-signature: v1,<sig>
```

Sign the **raw body bytes** you actually send — re-serialising the JSON before
signing will produce a signature that does not match.

Timestamps more than **5 minutes** old are rejected as replays.

### Body

```json
{
  "type": "user.updated",
  "data": {
    "id": "your-stable-member-id",
    "username": "ravi_textiles",
    "full_name": "Ravi Kumar",
    "contact": { "email": "ravi@example.com", "mobile": "+91 98765 43210" },
    "membership": { "tier": "MSGB" }
  }
}
```

The shape above is only an illustration — **send us your real shape** and we
map it. The one hard requirement is that `data` contains a **stable member id**
that never changes for the life of the record. We bind that id to a Uniklife
profile once and use it for every subsequent operation.

We never match members on email address. Emails change and can collide;
matching on them merges two people into one account with no way to unpick it.

### Responses

| Status | Meaning |
|---|---|
| `200` | Accepted and queued. |
| `401` | Bad signature, stale timestamp, or missing `apikey`. |
| `404` | Unknown connection key. |
| `400` | Body is not valid JSON. |

We return `200` as soon as the event is queued, before it is applied, so a slow
write on our side never looks to you like a failed delivery.

### Retries and duplicates

Retry on anything that is not a `2xx`, with backoff. **Reuse the same
`webhook-id`** when you retry — we deduplicate on it, so a redelivery is safe
and will not apply twice.

---

## 4. Receiving changes from us (us → your endpoint)

When a member changes on our side, we POST to the endpoint you give us.

### Headers we send

| Header | Value |
|---|---|
| `webhook-id` | Unique per delivery. |
| `webhook-timestamp` | Unix seconds. |
| `webhook-signature` | `v1,<hex>` — same scheme as §3, same shared secret. |
| `Authorization` | `Bearer <token>` if you give us one. |
| `User-Agent` | `Uniklife-Sync/1.0` |

### Body

```json
{
  "id": "delivery-id",
  "type": "user.level_changed",
  "external_id": "your-stable-member-id",
  "occurred_at": "2026-09-21T06:30:00.000Z",
  "data": { "...": "your field names, per the agreed mapping" }
}
```

`data` uses **your** field names, not ours — that is the point of the mapping.
`external_id` is the id you gave us, so you can look the record up directly.

Please **verify our signature** the same way we verify yours, and respond `2xx`
quickly. We retry six times with growing gaps (roughly a day in total), then
stop permanently and record it for manual replay — we will not retry a dead
delivery forever.

### Avoiding a loop

If applying our change causes your platform to emit its own webhook back to
us, we will recognise and drop it: we tag changes with their origin and keep a
short record of what we recently sent. You do not need to do anything special.
If you *can* suppress the echo on your side, that is a useful belt-and-braces,
but it is not required.

---

## 5. Member levels — the important part

Your five values are recognised as they are. **Anything outside them causes
that record to be rejected and reported, not guessed** — including near-misses.
`MSCB` does not become `MSGB`; it fails, and we come and ask you.

This is deliberate, and worth explaining, because the obvious alternative is
much worse. Our previous bulk importer defaulted anything it did not recognise
to `boss`, the *lowest* level — so a file that said `MSCB` where we expected
`MSGB` silently demoted every one of those members, reported complete success,
and left no trace of what they had been. Refusing a record is recoverable in
minutes; a silent demotion is discovered weeks later by a member who has
quietly lost access.

So: if you add a new level later, tell us before you start sending it, or those
records will bounce.

What we accept today:

| You send | We store |
|---|---|
| `BOSS` | `boss` |
| `UBM` | `ubm` |
| `MSGB` | `msgb` |
| `SIP` | `sip` |
| `VKM` | `vkm` |

Matching ignores case and surrounding whitespace. Any other value is refused.

---

## 6. Your read API (for backfill and reconciliation)

Webhooks can be dropped. To catch anything missed, we also poll — every 15
minutes by default.

We would like a list endpoint roughly like:

```
GET <your-base-url>/users?updated_since=<ISO-8601>&limit=<n>
Authorization: Bearer <token you give us>
```

Returning either a bare array, or an object with the records under a `data`
key:

```json
{ "data": [ { "id": "...", "...": "..." } ] }
```

The exact path, list key and id field are all configurable on our side — tell
us what yours are and we will set them. What we need is:

- **filtering by last-modified time**, so we fetch only what changed
- a **stable id** on every record, the same one used in webhooks
- a sensible **limit** parameter

If your API differs from this shape, send us the docs — most variations are
configuration rather than code.

---

## 7. Which platform wins a disagreement

Agreed per field, before go-live, rather than discovered later when both sides
have been quietly overwriting each other for a month. Our default proposal:

| Field | Owner | Why |
|---|---|---|
| Member level | **You** | It is your programme. |
| Mobile | **You** | You are the system of record for contact details. |
| Full name | **You** | |
| Email | **Uniklife** | It is the member's sign-in identity here. |
| Username | Agree per case | |
| City, company | **Uniklife** | Maintained by the member in our profile. |

A field owned by us is never overwritten by an incoming change — we ignore it
rather than fight. Fields marked "both" are applied and the disagreement is
logged for review.

Tell us if you want this split differently.

---

## 8. Privacy

Member email addresses and mobile numbers are personal data under India's
DPDP Act, and sharing them with another platform is a distinct purpose from
collecting them. We only send a member's details outward once that member has
consented; members without consent are skipped entirely, not sent with fields
blanked.

We log which fields moved, in which direction, and when — but not the values
themselves.

We ask that you treat records received from us the same way: use them for the
agreed purpose, and tell us if a member asks you to delete their data so we
can keep both sides consistent.

---

## 9. Going live

1. You send us a sample record (§1a). Levels are already confirmed (§1b).
2. We configure the mapping and test it against your sample without writing
   anything.
3. We send you a connection key, a shared secret and the anon key for the
   `apikey` header.
4. You point a **test** member's webhook at us; we confirm it arrives, verifies
   and applies correctly.
5. We enable the pull and reconcile the back catalogue.
6. We switch the connection live, and outbound starts flowing to you.

Until step 6 the connection is inactive and nothing syncs in either direction.

---

## 10. Contact

Questions to the Uniklife platform team. Please include the `webhook-id` of any
delivery you are asking about — we can trace a specific delivery from it.
