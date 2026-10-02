# LMS batches, memberships and access validity

How long a member keeps LMS lessons, who a course is open to, and where each piece lives.
Migrations `0276`–`0279`. Admin UI: **People → Batches & plans**, **People → Members**.

## The model

| Thing | Table | What it is |
| --- | --- | --- |
| **Member level** | `profiles.uniklife_journey` | BOSS → UBM → MSGB → SIP → VKM. The programme stage. Unchanged. |
| **Membership** | `membership_tiers` | Diamond / Gold / General (staff can add, rename, change months, deactivate). Has its own access period. |
| **Batch** | `member_batches` | A cohort (e.g. "Batch 14") with an access period: *N months* from its start date (or from the day a member is added), **or** a fixed end date. |
| **A member's row** | `member_memberships` | One row per member: batch, membership, `lms_valid_until`, and where that date came from (`validity_source`: batch / tier / batch+tier / manual / import). Every member has one (0279). |

Seeded memberships: General (no limit), Gold (6 months), Diamond (12 months).

### Which end date wins

A member's LMS end date is the **later** of their batch's end and their membership's end.
Diamond in a 3-month batch → 12 months. General in a 6-month batch → 6 months. No batch and
General → no limit. A date typed by hand (`manual`) or in an import sheet (`import`) is kept
until someone changes it; "Recalculate" on a batch leaves hand-set dates alone.

### What "expired" does

* `lesson_access_state` returns **access expired**, and the lesson read policy hides the lessons.
* New enrolments are refused (`tg_enrollment_level_gate`), with a clear message.
* The learner sees an "Your LMS access ended on …" notice on the learning hub and the course page
  (web and mobile).
* Staff are never affected.

**Existing members stay unlimited.** Nothing set an end date when this shipped; dates only appear
when staff set a batch/membership and recalculate, or an import/bulk update supplies one.

**Past-date safeguard.** If a batch's rule would put a member's end date already in the past, no
date is set and the result says how many were skipped. Set a date by hand if they should expire.

**Limits.** Lessons are hidden by the database, so a member cannot open them in the app. A video
URL that was already copied somewhere, and was not served through the secure-stream path, cannot be
recalled by this system (see `secure-lesson-video.md`).

## Who a course is open to

A course has three independent rules, and a member must pass **all** of them:

1. **Level** — `audience_all` / `audience_levels` (exact levels).
2. **Membership** — `audience_tiers` (empty = any membership).
3. **Batch** — `audience_batches` (empty = any batch; "all batches" is simply none selected).

Set in the course editor: *Who can enrol* (levels) and *Limit by membership and batch*. Enforced by
`course_audience_block()` and the enrolment trigger; the apps hide or lock courses client-side with
`courseAllowsLevel(course, level, membership)` (a membership that has not loaded yet never blocks).
Staff bypass.

## Import and Add Member

Columns (headers are matched loosely): **Batch** (or Batch No / Cohort), **Membership**
(Membership Type / Package / Tier), **Valid until** (Expiry Date / Access Until), **Validity
months**. Dates accept `2027-03-31`, `31/03/2027`, `31-03-2027`, `31 Mar 2027` — valid through the
end of that day, India time.

* Unknown **membership** → created automatically (option "Create memberships that do not exist yet", on by default) with **no time limit** until staff set its months in Batches & plans. "Platinum Plus", "platinum-plus" and " PLATINUM  PLUS " are one membership. A cell that is not a plausible name (a URL, a number, over 40 characters, no letters) fails its row instead, and there can be at most 25 memberships in total. Switch the option off and an unknown membership fails the row, so a typo cannot start a new one. Each creation is audit-logged and the result lists the new memberships.
* Unknown **batch** → created automatically (option "Create batches that do not exist yet", on by default).
* A "Batch" column that actually holds levels (BOSS/UBM…), or a level column holding Diamond/Gold,
  is detected from the values and mapped correctly.
* **Existing members:** the sheet's values update them; **blank cells keep what is stored** (a blank
  level no longer demotes anyone to BOSS; a blank business name no longer renames the business).

## Changing many members at once

Users screen → select members (or **Select all N matching** the current filters, across pages) →
**Level / Batch / Membership**. Each control starts on "No change". Changes are audit-logged per
member. Filters: batch (incl. "No batch"), membership, LMS access (ended / ends within 30 days /
no limit). The CSV export carries `batch`, `membership_tier`, `valid_until` and can be re-imported.

## Where things live

* SQL: `backend/supabase/migrations/0276`–`0279`
* Edge: `admin-ops` (`batch_*`, `tier_*`, `bulk_update_members`, `create_member`), `admin-import`,
  shared `_shared/membership.ts`
* Web admin: `batches-admin.tsx`, `bulk-members-modal.tsx`, `member-membership-panel.tsx`,
  `course-membership-audience.tsx`, `lib/admin-membership.ts`
* Learner: `lib/my-membership.ts` (web + mobile), `access-ended-notice` (web + mobile)

## Market notes (why it works this way)

* Thinkific / Teachable / LearnWorlds all express access as an expiry date or a duration from
  enrolment. A **bulk enrol that silently overrides an existing expiry** is the classic trap, so
  here a bulk change touches only the fields you pick, and dates you did not touch are kept.
* Cohort platforms treat the *cohort* as the unit of access; individual exceptions are dates on
  the member — which is exactly batch rule + per-member override here.
* Spreadsheet imports: a blank cell should mean "no information", not "erase". That is the rule
  for re-importing existing members.
