# Course, video and user migration — plan

Bringing courses (with every video), the learners on them, and their progress
from another platform into Uniklife.

Status: **planning, video path decided.** The target side is fully mapped
below. Two answers so far:

- **Videos are linked, not hosted.** Lessons will carry YouTube/Vimeo/URL links
  entered after the structural import, using the existing course editor. This
  removes the whole re-hosting phase — the R2 transfer job, the storage bill,
  the resumable download — which was the expensive half of the plan.
- **We have API or admin credentials** to the source, so the inventory and
  export can be scripted rather than clicked through by hand.

Still open: **which platform** the courses and learners are exported from. That
now only affects the *extraction* step (Phase 0 and the manifest builder); the
load into Uniklife is the same regardless, so that side can be built first.

---

## 1. What we are migrating into

Grounded in the live schema, not assumed. Everything a migration writes has to
land in one of these.

### Courses are three levels deep

```
courses  ──<  course_modules  ──<  lessons
```

| Table | Key columns the import must fill |
|---|---|
| `courses` | `title`, `slug` (unique), `mentor_name`, `description`, `duration`, `level`, `price`, `currency`, `is_free`, `cover_url`, `category`, `min_plan` (`free` default), `status` (`draft` default), `published_at`, `instructor_title/bio/avatar_url`, `learn_points[]`, `requirements[]`, `target_audience[]` |
| `course_modules` | `course_id`, `title`, `position` |
| `lessons` | `module_id`, `title`, `type`, `content_url`, `video_provider`, `meta`, `position` |

`lessons.type` is an enum: `video · article · quiz · worksheet · assignment ·
certificate`. Anything the source calls a lesson has to map onto one of those
six or be dropped with a note.

`courses.status` defaults to `draft`. **Imported courses land as drafts** and are
published deliberately, so a half-checked import never goes live by accident.

### Videos: two very different paths

`lessons.video_provider` accepts `youtube · vimeo · gdrive · mp4 · url ·
upload`. That single column is the fork in this whole plan:

- **Link** (`youtube`, `vimeo`, `gdrive`, `url`): `content_url` is just the
  existing URL. Nothing is transferred. Migration is minutes.
- **Host** (`mp4`, `upload`): the file has to be pulled from the source and put
  on Cloudflare R2 (every upload in this platform goes to R2 via the storage
  gateway — see `unikbiz-r2-only-uploads`). Migration is hours to days and has a
  storage bill attached.

Which path applies depends entirely on where the source keeps its video. Most
platforms that host their own (Teachable, Thinkific, Kajabi, Graphy, Learnyst)
force the second path; anything already on YouTube/Vimeo gets the first.

For the hosting path, do **not** go through the user-facing storage gateway — it
enforces a per-user quota that a bulk import would blow through and is the
wrong place to spend it. Write to R2 directly with the same SigV4 approach
`mobile/scripts/publish-apk.mjs` already uses.

### Users already have an import path

`import_user_row(p_user_id, p_name, p_phone, p_business_name, p_business_type,
p_city, p_district, p_plan, p_plan_months, p_join_district)` — migration 0099,
built for the 10k-row bulk import, idempotent on `user_id`.

Two things it implies:

1. It takes a **`user_id`**, so an auth user must exist first. Creating those is
   a Supabase Admin API call per user (service role), *then* the RPC.
2. **Passwords do not migrate** — no platform exports them, and they should
   not. Every migrated learner signs in for the first time via the existing
   email-OTP flow (`unikbiz-auth-otp`). The onboarding email is part of the
   migration, not an afterthought.

### Learner state

| Table | Shape |
|---|---|
| `enrollments` | `(course_id, user_id)` PK, `enrolled_at` |
| `lesson_progress` | `(user_id, lesson_id)` PK, `completed_at` |
| `certificates` | issued on completion |
| `course_reviews` | rating + text |

Composite PKs make these naturally idempotent — re-running the import cannot
duplicate an enrollment.

---

## 2. The decision that shapes everything

**Which platform, and how do we reach it?** These are the realistic answers and
what each one means:

With videos linked rather than hosted, the platform choice only changes how
the **structure and learners** are extracted. Effort is now driven by export
quality, not video size:

| Source | Access we'd use | What the export gives us | Effort |
|---|---|---|---|
| **Teachable / Thinkific / Kajabi** | Admin API + CSV exports | Full course tree, learner list, progress | Low–Medium |
| **Graphy / Learnyst** (common in India) | API where offered, else admin export | Course tree; learner progress varies | Medium |
| **WordPress + LearnDash/Tutor** | Database dump | Everything, but needs mapping from WP tables | Medium |
| **YouTube channel / Vimeo** | Data API | Playlists → modules, videos → lessons, already linked | Low |
| **Custom / own database** | Direct DB read | Depends on schema | Medium |

Whatever the source, its export feeds one platform-agnostic **manifest** (one
JSON per course, plus a learners file), and a single loader writes that into
Uniklife. Only the manifest builder is per-platform.

---

## 3. Phases

Each phase is independently runnable and re-runnable. Nothing is published to
learners until Phase 5.

### Phase 0 — Inventory (before any code)

Pull a read-only inventory from the source and put it in a spreadsheet:

- every course → its modules → its lessons, with type and duration
- for every video lesson: **where the file actually lives** and its size
- every learner: email, name, which courses, completion state
- anything with no obvious home in the target (quizzes with grading, drip
  schedules, coupons, comments)

This is cheap and it decides Phase 3's size before a single byte moves. It also
surfaces the things that won't migrate, so that conversation happens now rather
than on cutover day.

### Phase 1 — Users

1. Match source learners to existing Uniklife members by **email** first. Many
   may already be on the platform; those get enrollments, not new accounts.
2. For the rest: create the auth user (Admin API), then `import_user_row`.
3. Write a `migration_id`/source-id mapping table so every later phase can
   resolve "source learner 4821" → `profiles.id` without re-matching.
4. Do **not** send onboarding email yet — that's Phase 5.

### Phase 2 — Courses, modules, lessons

Script: `backend/scripts/import-courses.mjs` (new), one JSON manifest per source
course, produced by Phase 0's inventory tooling.

- Slugs are generated from titles and checked against `courses.slug` — a
  collision gets a suffix, never a silent overwrite.
- Every course lands with `status = 'draft'`.
- Lessons that don't map onto the six `lesson_type`s are written as `article`
  with the original type recorded in `meta`, and listed in the run report.
- Idempotent: the manifest carries the source id, stored in a mapping table, so
  a re-run updates rather than duplicates.

### Phase 3 — Videos: links, entered after import

**Decided: linked, not hosted.** No file is transferred.

- Where the source export already carries a public video URL (a YouTube or
  Vimeo link), the import writes it straight into `content_url` and infers
  `video_provider` with the existing `detectProvider()` in `frontend/src/lib/lms.ts`.
  These lessons arrive playable.
- Where it doesn't, the lesson is imported with `type = 'video'` and an empty
  `content_url`, and the link is entered afterwards in the course editor
  (`frontend/src/components/admin/lms-admin.tsx`), one lesson at a time. The run report
  lists exactly which lessons are waiting for a link, so nothing is missed.

A course is not published (Phase 5) until every video lesson in it has a link.
The report makes that a checklist rather than a hope.

What this rules out, deliberately: the R2 re-hosting job, its SigV4 upload path,
byte-count verification, and the storage/egress bill. If a source video is
*only* available as a downloadable file with no public link, it is re-uploaded
by hand to YouTube/Vimeo first — a decision per video, not a bulk pipeline.

### Phase 4 — Enrollments, progress, certificates, reviews

Using the mapping tables from Phases 1–2:

- `enrollments` for every (learner, course) pair
- `lesson_progress` for every completed lesson — this is what makes a migrated
  learner open the app and see "you're 60% through" rather than starting over,
  and it's the part learners notice most
- `certificates` for completed courses, if the source tracked them
- `course_reviews` where the source has ratings

All composite-PK, so re-runnable.

### Phase 5 — Verify, publish, cut over

1. Spot-check: open five courses as a migrated learner in a browser and on a
   device. Play a video from each hosting path. Confirm progress shows.
2. Flip `status` to `published` per course, deliberately.
3. Send the onboarding email ("your courses have moved — sign in with your
   email") through the existing comms gateway.
4. Redirects from the old platform's course URLs, if it allows them.
5. Keep the old platform readable for 30 days before shutting it off.

---

## 4. Things that will not migrate cleanly

Saying these now so nobody discovers them on cutover day:

- **Passwords** — never. OTP sign-in replaces them.
- **Quiz grading logic** — `lesson_type` has `quiz`, but a source platform's
  scoring rules don't come across; questions do, scores may not.
- **Drip / scheduled release** — no equivalent field; content arrives unlocked.
- **Payment history / subscriptions** — deliberately out of scope. Migrated
  learners get access via `min_plan` and `enrollments`, not a re-created invoice.
- **Comments and discussion threads** — no home in the LMS tables.

---

## 5. Needed before Phase 0 can start

1. **Which platform** (see §2). Credentials are confirmed available.
2. Rough size: number of courses, lessons, learners. Ten courses and a hundred
   learners is an afternoon; two hundred courses and ten thousand learners is a
   project with a staging environment.

## 6. What can be built before the platform is named

The load side is platform-independent, so it goes first:

- **`backend/scripts/import-courses.mjs`** — reads the manifest, writes
  `courses → course_modules → lessons` as drafts, idempotent on a source-id
  mapping table, and prints the run report (including the list of video
  lessons still waiting for a link).
- **`scripts/import-learners.mjs`** — matches by email, creates auth users for
  the rest, calls `import_user_row`, then writes `enrollments` and
  `lesson_progress` from the mapping tables.
- **The manifest format** — a documented JSON shape any platform's export can
  be turned into.

The per-platform manifest builder is the only piece waiting on §5.
