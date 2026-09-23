# Play Console → App content → Sign-in details

*(Google renamed this from "App access". Same declaration.)*

The reviewer-facing text in §3 is written **for a Google Play reviewer**, not
for us: short, literal, no product voice, and it assumes no knowledge of the
product. Paste it as-is.

---

## 1. The answer to the question

> **Is any part of your app restricted?**

## ✅ Yes

Not a judgement call — the app matches **four** of Google's listed triggers:

| Google's trigger | Why it applies here |
|---|---|
| Account sign-in details | Every screen past the login wall needs an account |
| Referral codes | `UNIK…` member and referral codes |
| One-time PINs | Email and phone OTP are offered sign-in methods |
| Payments / access tiers | Member levels (BOSS → UBM → MSGB → SIP → VKM) gate courses, events and communities |

Answering **No** here would be a false declaration and is a common cause of a
rejection that is slow to recover from, because the reviewer hits the login
wall, cannot proceed, and closes the submission.

---

## 2. Before you fill the form — create the account

Public registration is **off** (`platform_auth_config.public_signup_enabled =
false`), so a reviewer cannot make their own account. Provision one by hand:

- A real, working account — **not** a throwaway that expires.
- **Member level VKM.** The level decides which courses, events and
  communities are visible; at a lower level the reviewer sees a mostly empty
  app and may report it as broken or as having non-functional buttons.
- **Enrolled in at least one course and one community**, so no screen the
  reviewer lands on is empty.
- **Email + password must work for it.** Set a password explicitly; do not
  rely on the OTP path (see the warning in §3).
- Keep it alive. Apple re-uses the same account for every update review, and
  Google re-checks it whenever the declaration changes.

---

## 3. What to enter in the form

Google gives you: **Name**, **Username**, **Password**, and
**Any other information**. One instruction set covering the whole app is
enough — there is a single login wall, not several.

**Name**

```
Full access — Uniklife member account (VKM level)
```

**This is required for:** *All other pages / the whole app.*

**Username**

```
<the reviewer account's email address>
```

**Password**

```
<the password you set for it>
```

**Any other information** — paste verbatim:

```
Uniklife is a members-only app for an in-person business-training programme in
India. Public registration is closed, so please use the account above; a new
account cannot be created from the app.

HOW TO SIGN IN
1. Open the app and tap "Sign in".
2. Keep the default "Password" tab. Enter the email address and password above.
3. Tap Sign in. You now have full access.

IMPORTANT: please do not use the "Email OTP" or "Phone OTP" tabs. Those send a
one-time code to the account owner's inbox or phone, which you will not
receive. The "Password" tab is selected by default and needs no code.

NO PURCHASE IS NEEDED
Nothing in the app has to be bought to review it. All courses, communities,
events and other content are unlocked for this account. Tickets for in-person
events are the only paid item; they are for physical attendance in India and
are not required to see any screen.

LANGUAGES AND REGION
The app is used in India. Content is in English and Telugu. Some course
material and community posts are in Telugu; this is intended, not an error.

IF SIGN-IN FAILS
Contact info@uniklife.com and we will respond the same working day.
```

---

## 4. Two things that will invalidate this declaration

1. **If email + password sign-in is ever switched off** in Admin → Security
   (`emailPassword: false` in the auth config), the login screen falls back to
   OTP and the instructions above stop working — the reviewer is locked out
   with no way to tell you. Leave email + password enabled for as long as the
   app is listed.
2. **If the reviewer account is deleted, downgraded below VKM, or its password
   rotated**, the next update review fails. Treat it as production
   infrastructure, not a test account.

---

## 5. Related

- `docs/PLAY_DATA_SAFETY.md` — the Data safety answers, which must not
  contradict this one.
- `docs/STORE_SUBMISSION.md` §1.3 — why the app is invite-only, and the same
  requirement on the Apple side (App Store Connect → App Review Information →
  *Sign-In Information*; Guideline 2.1 rejects an app the reviewer cannot
  enter).
