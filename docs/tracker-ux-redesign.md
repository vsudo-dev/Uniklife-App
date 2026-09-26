# Tracker UX Redesign — Figma-style plan (2026-09-11)

> Scope: Expo mobile app (`mobile/app/tracker`) and web (`/habits`, `/progress`,
> `/board`) — four sections: **Today** (habits), **90 days** (path), **Program**
> (weekly build tasks), **Ranks** (tracker leaderboard).
> **Status: BUILT, THEN REVERSED — do not re-apply without checking.**
> This plan (hairlines, no mascot, a vertical timeline instead of the path) was
> implemented and then deliberately rolled back: the verdict recorded at the top
> of `frontend/packages/tracker-ui-native/src/primitives.tsx` was that it "read as a
> form". The live direction is the chunky, game-like one described there, and
> the game colours are intentionally off-theme. Kept for the audit in §1 and the
> type/rhythm scale in §2, which are still useful; §§4-6 describe a UI that no
> longer exists.

## 1. What is wrong today (audit)

| Area | Today | 90 days | Program |
|---|---|---|---|
| Hero | Dark-green 28px card, 30px headline, mascot, 3 stats | Dark-green card + 32px title, legend wrap | 120px ring + centered counts |
| Cards | Radius 24, 3–5px bottom border (toy), 48px tiles, 17px/800 titles | Radius 24, 2px active border, 65px day cells with 4px base | Zigzag W-circles 68/86px, gold OPEN border |
| Type | 800/900 everywhere, 12–32px mix | Same | Same |
| Spacing | pad 16, gaps 10–22 mix | pad 16 | pad 16 |
| Signal | No "what next"; proof + freeze compete | No phases; snow = protected; locked unexplained | Path is cute, not scannable; detail far from selection |

Three tabs feel like three apps. Heavy weights shout; thick bases look toy-like;
dark `#173C35` + lime `#C5F277` + gold `#FDE68A` live outside the theme.
Fix: **one skeleton, one type scale, one card language** across all three.

## 2. Design tokens (single source)

- **Type** (from `mobile/lib/design.ts`): title 18 SemiBold, emphasis 16 SemiBold,
  body 14 Regular, rowTitle 14 Medium. Hero figure 28 Bold tabular-nums.
  Eyebrow 12 SemiBold uppercase, tracking 1.2.
- **Rhythm**: screen padH 20, card pad 16, label→list 12, section→section 28.
- **Shape**: cards 18 (continuous), rows/inputs 12–14, pills 999.
  Pill CTA: padH 16 / padV 10, label padH 4, icon gap 0.
- **Elevation**: hairline border + `0 1px 2px rgba(0,0,0,0.06)`. No bottom-thick borders.
- **Color**: theme tokens only (`bg/surface/surfaceAlt/border/text/muted/primary/
  success/warning/danger`). Habit accents kept at 14% tint fills, never full-bleed.
  Icons: nav 24, list 28.
- **Motion**: FadeInDown stagger ≤ 120ms, spring pop on complete, confetti + XP
  only on day-complete. `useReducedMotion` respected. Haptics kept.

## 3. Shared skeleton (all three tabs)

```
[Eyebrow 12]  e.g. TODAY · DAY 12 OF 90
[Title 18]    e.g. What moves today?
[Sub 14 muted] e.g. Fri 11 Sep · 4 of 10 left
[Hero card 18] ring left + headline + subline + meta row
[Section label 12] e.g. UP NEXT · 1   /  BODY · 2/4
[Cards…]
[Footer CTA]
```

Hero card is the same component everywhere: surface, radius 18, ring 84–96px,
headline 16 SemiBold, subline 14 muted, meta hairline row.

## 4. Tab 1 — Today: "do the next thing"

```
Eyebrow: TODAY · DAY 12 OF 90
Title:   What moves today?
Sub:     Fri 11 Sep · 4 of 10 left · streak 6
Hero:    [ring 4/10] Your daily mission | 6 habits left, one at a time.
         meta: streak 6 · best 14 · complete 9 | [Today]
Week strip: [<] [8][9][10][11][12·today] [>]
UP NEXT · 1
  > Next-up card (primary border): Walk 8,000 — 6,412 steps · [Log]
BODY · 2/4
  > Habit row: [tile] Wake before 6 / sub … / [Done pill]
  > Habit row: [tile] Walk 8,000 / 6,412 of 8,000 / [bar + Adjust]
  …
MIND · 1/3 / BUSINESS · 0/3 …
[Send day proof — primary block]  [Streak freeze — ghost]
```

- Boards go compact: steps = bar + count (ring lives only in hero);
  water = single row of 8 dots; workout = minute chips + kind chips;
  read = 10-segment bar; journal = collapsed field + Save pill.
- `CheckOrb` → pill CTA "Mark done / Completed · undo".
- Exemptions collapse into a ghost row, not a competing card.
- First incomplete habit is promoted to Up Next so the screen answers
  "what now?" in one glance.

## 5. Tab 2 — 90 days: "see the road"

```
Eyebrow: THE LONG GAME
Title:   90-day journey
Sub:     Day 12 · Week 2 of 13 · 9 complete
Hero:    [ring 9/90] One day at a time | 6-day streak · best 14
         [bar ————●———— 10%]
Phase label: IGNITE · WEEKS 1–4 · 2/4 WEEKS
  Week card: [flag 28] Week 2 / Days 8–14 · 4 of 7 days [chevron]
    day cells: [8✓][9✓][10✓][11✓][12●][13○][14🔒]  (48h, r12, hairline)
Phase label: BUILD … (collapsed past phases, open current)
Legend (one muted line): ✓ complete · ● today · ❄ protected · 🔒 upcoming
```

- Weeks grouped by program phase (Ignite/Build/Grow/Lead mapped to day ranges),
  current phase open, past phases show counts.
- Day cells: 48h, radius 12, hairline — done = success tint, today = primary
  outline + dot, exempt = snow + warning text, locked = dimmed lock, no press.
- Tap day → jumps to Today tab with that day (existing `onPickDay` kept).

## 6. Tab 3 — Program: "know this week"

```
Eyebrow: COACHED PROGRAM
Title:   Week 7 · Money
Sub:     Build phase · reflection-free · due Sun
Hero:    [ring 5/14] 5 approved · 2 in review · 1 to redo
         1,250 pts · Builder · 500 to Leader
Timeline (vertical, hairline spine):
  ●── [W7 Money] Build · [In review] "Close one sale…" [selected]
  ○── [W8 Review] Reflect · [Open]
  ✓── [W6 Proof] Build · [Approved]
  🔒── [W9 Scale] Build · [Locked]
Detail card (selected week):
  Week 7: Money — tasks as check rows, coach note callout,
  [Submit Week 7 proof — primary]
```

- Zigzag path → vertical timeline: 32px node (status color + icon), hairline
  spine, content left-aligned. Current = primary border. Locked dimmed.
- Detail sits directly under timeline (same scroll), not a distant card.
- Tasks render as rows (icon + title + description + proof tag), not bullets.
- Status language unified: Open / In review / Approved / To redo / Locked.

## 7. Section 4 — Ranks: "where do I stand" (new)

The tracker had no board: members could not see each other (RLS: own rows or
staff), and the global /leaderboard ranks business reputation, not the
program. A tracker-scoped board now lives in the module, mobile and web.

```
Eyebrow: TRACKER BOARD
Title:   Ranks
Sub:     24 members · points + habits
Hero:    [#7] You're #7 | 1,240 pts · 5 weeks · 132 habits [bar vs leader]
ALL MEMBERS · 24
  [7] [avatar] You / 5 weeks · 132 habits        1,240 PTS
  [1] [avatar] Aarav / 9 weeks · 210 habits      2,460 PTS
  …
Score = approved week points + done habits × habit points.
```

- **Backend** (`backend/supabase/migrations/0214_tracker_leaderboard.sql`):
  `tracker.leaderboard()` SECURITY DEFINER RPC, aggregates only (user id,
  weekly points, approved weeks, done habit logs, score), same-program
  cohort, top 100 by score. The only cross-member read in the module.
- **Data**: `useLeaderboard()` in `tracker-data` (RPC + profile port names),
  dense-ish rank (ties share, next skips).
- **Mobile**: 4th tab "Ranks" in `mobile/app/tracker`; `LeaderboardScreen`
  in `tracker-ui-native` (hero + rank rows, you-row highlighted).
- **Web**: `/board` route + `TrackerTabs` (Today / Program / Ranks) on
  `/habits`, `/progress`, `/board`; `LeaderboardBoard` in `tracker-ui-web`.
- `features.leaderboard` flipped to `true` in both hosts
  (`mobile/lib/tracker.tsx`, `frontend/src/lib/tracker/config.tsx`).

## 8. Accessibility / edge cases

- All interactive cells ≥ 44pt targets; `accessibilityRole/Label/State` kept.
- Tabular-nums for counts; `selectable` on figures and errors.
- Empty: not enrolled → single enroll card (kept, restyled to tokens).
- Loading: one muted line per tab ("Getting your daily mission ready…").
- Errors: inline + "Tap to retry" (existing `refetch` kept).
- Future days/weeks locked with reason; exemptions show review notes.

## 9. Build map (files)

- `frontend/packages/tracker-ui-native/src/primitives.tsx` — add `SectionLabel, HeroCard,
  PillButton, ProgressBar, UpNextCard, TimelineNode`; restyle `Card/Button/Badge`
  to tokens (radius 18, hairline, 14/16/18 type). Old exports kept.
- `…/mission.tsx` — `DailyMission` → TodayHero layout (same props).
- `…/widgets.tsx` — `HabitCard` v2 (44px tile, rowTitle, pill CTA zone);
  compact `StepsBoard/WaterBoard/WorkoutBoard/ReadPages/JournalPad`.
- `…/habit-screen.tsx` — header + hero + Up Next + grouped sections + footer.
- `…/path-screen.tsx` — phase grouping + calm day cells.
- `…/progress-screen.tsx` — timeline + detail card.
- `mobile/app/tracker/index.tsx` — per-tab subtitle in `GlassHeader`, same routing.
- `frontend/packages/tracker-data/src/leaderboard.ts` — `useLeaderboard()` (RPC + profiles).
- `frontend/packages/tracker-ui-native/src/leaderboard-screen.tsx` — `LeaderboardScreen`.
- `frontend/packages/tracker-ui-web/src/leaderboard.tsx` — `LeaderboardBoard`.
- `frontend/src/components/tracker/tracker-tabs.tsx`, `frontend/src/app/(app)/board/page.tsx` —
  web tabs + Board route.
- `backend/supabase/migrations/0214_tracker_leaderboard.sql` — the board RPC (**not
  pushed — run `npm run db:push`**).
