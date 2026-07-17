# Changelog

All notable product and engineering changes for Unikbiz.

Format: newest first. Dates use the project session day.

---

## 2026-07-16 (late+) — Signup UX re-review (type + fields first)

Hard reset after noisy motion made type/placeholders feel broken.

### Fixes
- **Unified auth field system** (`.ub-auth-input` / textarea / select / username) — same font, size, weight, placeholder treatment.
- Placeholders: weight 400, inherit font, real copy (not “Comma-separated”).
- Labels: sentence-case product type (not tiny uppercase).
- Removed blur/stagger/letter-spacing animations that made fonts look wrong.
- Phase rail simplified to 4 clear bars + readable labels.
- Username field `variant="auth"` matches account form geometry.
- Welcome/trust/card chrome calmed for business readability.

### Key files
- `src/app/globals.css` — `.ub-auth-*`, cleaner `.ub-ob-*`
- `src/components/auth/onboarding-ui.tsx`, `auth-card.tsx`, `signup-card.tsx`
- `src/components/ui/username-field.tsx`

---

## 2026-07-16 (evening) — Signup & personalization flow

### Sign-up: account first
- Account step requires **username**, **email**, and **password** (full name + country; phone optional).
- Username uses live availability (`UsernameField`) and is stored on `profiles.handle` at signup.
- Personalization steps run only **after** the account exists (post-verify / Google resume).

### Skip all personalization
- **Skip all steps** on every personalization step (and header control).
- Skip marks local + cloud onboarding as incomplete (`user_onboarding.onboarding_completed = false`, clears `profiles.onboarding_completed_at`).
- User lands on Home and can resume anytime.

### After subscription payment
- Successful checkout checks `needsPersonalization()` and routes to `/onboarding?after_payment=1`.
- In-app Home banner: “Personalize your business experience” with Continue → `/onboarding?force=1`.

### Key files
- `src/components/auth/signup-card.tsx`, `onboarding-resume.tsx`, `onboarding-ui.tsx`
- `src/lib/onboarding.ts`, `src/lib/supabase/auth.ts`
- `src/components/billing/checkout-modal.tsx`
- `src/components/feed/home-screen.tsx`

---

## 2026-07-16

Production-quality fixes for **connections**, **messages (realtime + persistence)**, **profile Message CTA**, and **profile photos (DPs)** across feed, messages, communities, and explore.

### Connections (requests, notify, revoke)

**Problem:** Sending a connection request showed “Requested” locally, but the other person never received it. No clear revoke control or status bars.

**Fixes:**
- Resolve targets by **profile id → name → handle → loose name** (not exact name only).
- Prefer `profileId` on profile pages so remote upserts don’t silently fail.
- Connection states from the signed-in user’s perspective: `none` | `requested` | `incoming` | `connected`.
- **Revoke request**, **Accept / Decline**, and disconnect from Connected.
- Accept/decline from the **Notifications** inbox persists to Supabase.
- **Connection status bar** on public profiles (connected / pending + Revoke / incoming / not connected).
- Toasts on send, revoke, accept, decline; errors roll back optimistic UI.

**Database:** `supabase/migrations/0047_connection_notifications.sql` (pushed)
- Trigger `on_connection_changed` creates in-app notifications for request, accept, withdraw, decline, and disconnect.
- `connections` added to Realtime publication.

**Key files:** `src/lib/store.ts`, `src/lib/supabase/live.ts`, `src/components/actions/buttons.tsx`, `src/components/notifications/notifications-screen.tsx`, `src/components/profile/profile-page-client.tsx`, `src/components/crm/sections.tsx`

---

### Messages (persist + realtime)

**Problem:** Messages only appeared for the sender; after refresh they disappeared. Other party never saw them.

**Root cause:** Creating a DM used `insert().select("id")`. RLS only allows **reading** conversations once you are a participant, so INSERT…RETURNING failed, no real conversation UUID was stored, and sends stayed local-only.

**Fixes:**
- Security-definer RPCs (preferred path) + client UUID fallback.
- Never mark a message “sent” until Supabase confirms; failed bubbles support **retry**.
- Flush messages typed while the chat shell was still opening (local → real id).
- Hydrate history on open; conversation list + realtime bus kept intact.
- Supabase client: stable session + realtime params for DMs.

**Database:** `supabase/migrations/0048_messaging_rpcs.sql` (pushed)
- `create_or_get_dm(peer_id uuid)` — create or reuse 1:1 DM.
- `send_chat_message(conversation_id, kind, body)` — insert as auth user when participant.
- Replica identity full + realtime publication for messages / conversations / participants.

**Verified on remote:** A→B send, B reads + unread, B replies, A sees both; second `create_or_get_dm` returns same id.

**Key files:** `src/lib/chat.ts`, `src/lib/store.ts`, `src/lib/supabase/client.ts`, `src/components/messages/*`

---

### Profile “Message” button → Messages screen

**Problem:** Message on another profile only updated store state; did not open Messages.

**Fixes:**
- Profile Message → `startChatWith` **and** `router.push("/messages")`.
- Messages screen opens the **thread** (including mobile) when `activeConvId` is set.
- Stronger `startChatWith`: focus new chat, resolve by profile id, migrate temp shell → real conversation id.

**Key files:** `src/components/profile/profile-page-client.tsx`, `src/components/messages/messages-screen.tsx`, `src/lib/store.ts`

---

### Profile photos (DPs) everywhere

**Problem:** Own DP showed (from `userProfile.avatarUrl`); other people’s photos did not, because `avatar_url` was not loaded or not passed to `<Avatar src={…} />`.

**Fixes:**
- `Person.avatarUrl` on the shared type.
- Load `avatar_url` for posts, comments, suggestions, chat peers, profile lookups.
- **Feed:** post author + comment avatars; own posts use profile DP when author is you.
- **Messages:** list, header, popout, profile rail.
- **Communities:** members, group chat (all sides), discussions list/detail/replies.
- **Explore:** people cards use avatars; live people search includes `avatar_url`.
- Uploading/updating your DP immediately patches your posts/comments in the client store.
- Avatar component: client-side, falls back to initials if image fails to load.

**Key files:** `src/lib/mock.ts`, `src/lib/supabase/live.ts`, `src/lib/posts.ts`, `src/lib/chat.ts`, `src/lib/community-ops.ts`, `src/lib/store.ts`, `src/components/ui/avatar.tsx`, `src/components/feed/post-card.tsx`, `src/components/people/person-card.tsx`, `src/components/messages/*`, `src/components/communities/community-profile.tsx`, `src/components/explore/explore-screen.tsx`, `src/components/media/media-viewer.tsx`

---

### Migrations applied today (remote)

| Migration | Purpose |
|-----------|---------|
| `0047_connection_notifications.sql` | Connection notify trigger + connections realtime |
| `0048_messaging_rpcs.sql` | DM RPCs + message realtime hardening |

Push was done via `supabase db push` (Docker cache warning on Windows is harmless for remote apply).

---

### How to verify tomorrow

1. **Connections:** User A connects to B → B gets notification → Accept/Decline; A can Revoke while pending; both see status bars.
2. **Messages:** Message from B’s profile → land on `/messages` with thread open → send → hard refresh → history still there → B sees live/reply.
3. **DPs:** Account with `profiles.avatar_url` set appears with photo in feed, messages list/header, community chat/discussions/members, and Explore people.

---

### Notes / follow-ups (optional)

- Profiles without `avatar_url` still show initials until they upload a photo.
- Community/business host avatars on some event/product surfaces may still use name-only initials (out of today’s primary scope).
- No separate Next.js production deploy was required for local `npm run dev`; hosted environments need a normal app redeploy to ship client changes.
