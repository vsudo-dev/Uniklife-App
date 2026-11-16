# Special programmes

Courses that only selected people can see. Staff create a **programme** (an access group), add
people to it, each with their own **valid till** date, and pick the programme in the course's
settings. Nobody else sees that course, and each person's access ends on their own date.

Migration `0280_special_programmes.sql`. Admin UI: **People → Special programmes**.

## The model

| Thing | Where | What it is |
| --- | --- | --- |
| **Programme** | `access_groups` | A named group ("Mentor Circle 2027"). Optional default end date or default months for people added without a date. Can be deactivated. Names are unique ignoring case and spaces. |
| **A person in a programme** | `access_group_members` | One row per person per programme: `valid_until` (null = no limit), `source` (manual / import / bulk), who added them and when. A person can be in any number of programmes. |
| **A special course** | `courses.audience_groups` | Empty = an ordinary course (nothing changes). Non-empty = a special programme course. |

### Why not batches or the LMS end date

* A member has **one** batch (`member_memberships.batch_id`). Putting someone in a programme by
  batch would move them out of their cohort.
* `lms_valid_until` is **global**. A programme's end date there would cut all their LMS access.

So a programme is a separate many-to-many with its own date per person, and its date ends that
programme's courses only.

## Who sees and opens a special course

A special course is open to:

* staff and the course's author, always; and
* members with a row in **any** of the course's **active** programmes.

The level, membership and batch rules still apply on top (AND). The course editor says so.

| Situation | Course in the list / page | Enrol | Lessons |
| --- | --- | --- | --- |
| Not in any of its programmes | Hidden (as if it did not exist) | Refused (`group_required`) | Hidden, free previews included |
| In a programme, date not passed (or no limit) | Visible, with a "Special programme" badge | Allowed, if the other rules allow | Normal rules |
| In a programme, date passed | Visible, with "Your access to … ended on …" | Refused (`group_access_expired`) | Hidden, free previews included |
| Programme deactivated | Hidden | Refused | Hidden |

The date is the end of that day in India time, the same as the rest of the LMS dates. In the last
30 days the course page shows "Your access to <course> ends on …".

### Where it is enforced

All in the database, so web, the app and the secure-video function agree:

* `p_course_read` (courses SELECT): `special_course_visible(audience_groups)` for published courses.
  For ordinary courses (`audience_groups = '{}'`) the policy is exactly the previous one.
* `lesson_access_state()` checks the programme before the free-preview shortcut. Reasons:
  `not in group`, `group access expired`. `p_les_read` no longer gives free previews of special
  courses to everyone (`module_is_special`).
* `course_audience_block()` returns `group` / `group_expired` first; `tg_enrollment_level_gate`
  raises `42501` with hint `group_required` (detail reason `not_in_group`) or
  `group_access_expired` (reason `group_access_expired`).

## Adding people

Every write goes through the `admin-ops` edge function (service role) and is audit-logged per
person ("Added to special programme", "Special programme end date changed", "Removed from special
programme", and programme created/updated/deleted).

1. **Search and pick** — inside a programme, *Add members*.
2. **From the Users screen** — select members (or *Select all N matching*) → *Add to special
   programme…*. Their batch, membership and other access are not changed.
3. **CSV import** — inside a programme, *Import CSV*. Columns (headers matched loosely):
   * **email** and/or **mobile** — at least one is needed;
   * **name** — shown in the preview only, as a sanity check;
   * **valid till** — `2027-03-31`, `31/03/2027`, `31-03-2027` or `31 Mar 2027`;
   * **programme** (or group / batch) — optional; rows go into that programme, and missing ones
     are created when "Create programmes that do not exist yet" is ticked.

   *Preview* is a dry run: **Will be added**, **Already in** (with the date change, if any),
   **Not found**, **Conflict**, **Invalid** (bad date, no programme, bad email), **Duplicate row**.
   *Confirm* applies it. *Download rows not added* gives a CSV of the not-found, conflict and
   invalid rows.

### Matching rules

* **Username is not used to match** — it is not unique and is easily mistyped.
* Match an existing member by **email** first, then by **mobile**. Mobile is compared on digits
  only, with `00`, a leading `0` and a `+91` / `91` prefix on a 12-digit number removed
  (`public.phone_match_key` in SQL, `phoneKey` in `_shared/membership.ts`).
* If the email and the mobile point to **different** people, the row is a **conflict** and is
  not added. An email or mobile that belongs to more than one account is also a conflict.
* **The import never creates accounts.** Unmatched rows are listed as Not found. Creating accounts
  stays in the main User import.

### Dates: never shortened by accident

* New person, no date given → the programme's default (fixed date, else months from today), else
  no limit.
* Person already in, **blank** date → their stored date is **kept**.
* A date given → it replaces the stored one (shown in the preview as `old → new`).
* Re-running the same import changes nothing (idempotent).

## Client contract (web and app)

* `courses.audience_groups uuid[]` — non-empty means special. Show a "Special programme" badge.
  Never show a locked placeholder: the database already leaves the course out for non-members.
* `rpc my_access_groups()` → `[{ group_id, name, valid_until, expired }]` for the caller.
* `rpc my_course_group_access(p_course uuid)` → `null` or
  `{ special: true, valid_until, expired, groups: [names] }` (latest date across that course's
  programmes the caller is in; `valid_until: null` = no limit).
* Enrolment errors: `42501` with hint `group_required` or `group_access_expired`.
* Lesson reasons from `lesson_access_state`: `not in group`, `group access expired`.
* Staff: read `access_groups` names by id to show "Only visible to: …".

## Where things live

* SQL: `backend/supabase/migrations/0280_special_programmes.sql`
* Edge: `admin-ops` actions `group_list`, `group_save`, `group_delete`, `group_members`,
  `group_add_members`, `group_set_validity`, `group_remove_members`, `group_import`; helpers in
  `_shared/membership.ts`
* Web admin: `special-programmes-admin.tsx`, `course-membership-audience.tsx`
  (`CourseProgrammeAudience`), `users-admin.tsx` (bulk bar), `lib/special-programmes.ts`
* Web learner: `programme-access-notice.tsx`, `course-detail.tsx`, `learning-screen.tsx`

## Market notes (why it works this way)

* **Thinkific "Groups", LearnWorlds "User groups", Teachable bulk enrolment, Kajabi "Offers" and
  TagMango "Mangoes"** (paid access packs with validity) all model access as a **many-to-many
  membership with an expiry per person**, separate from the learner's cohort. That is the shape
  here; reusing the single batch or the global LMS date would not be.
* **Bulk CSV enrolment matches existing users by email** (Thinkific, LearnWorlds). Phone-first
  platforms (TagMango, Graphy) also match by **mobile**. Unmatched rows are **reported, never
  silently created**.
* Courses limited to a group are **hidden** from non-members, with no locked teaser, when they are
  private or special.
* **Re-importing must not shorten anyone's access by accident.** A blank valid-till keeps the
  stored date; a new date replaces it only when it is given.

## Limits and open points

* The `lesson_cards` view (0236) answers for anyone and shows lesson titles and order (never
  content) — including for special courses. Content is protected; titles are not.
* A member removed from a programme keeps their `enrollments` row; the course simply stops being
  visible to them. Code that joins enrollments to courses must tolerate a missing course.
* Paid special courses: purchases enrol through the service role, which skips the gate. Do not
  sell a special course to the general public.
