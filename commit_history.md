# Commit history

A running log of commits made in Claude Code sessions, newest first. Each
entry carries the commit's one-line message plus the detail that doesn't fit
in a subject line.

---

## Apply navy/gold/black-white theme and default to dark mode

**Date:** 2026-11-24
**Scope:** web (`frontend/`) only — mobile untouched this session.

### What changed

- **Color tokens** (`frontend/src/app/globals.css`): light theme moved from a
  navy-tinted off-white to true black/white neutrals; `--brand` deepened to
  `#0f2a52` (light) / `#6fa0d8` (dark); `--gold` to `#9c7312` (light) /
  `#e3c27a` (dark); dark theme ground moved from navy (`#0a1424`) to
  near-black (`#05070c`). The `.ub-action-grad` brand-signature gradient now
  blends navy into gold instead of navy into the old violet/AI accent.
- **Active-nav indicator** (`frontend/src/components/layout/sidebar.tsx`):
  the selected nav item's edge-bar, icon and unread badge render gold instead
  of navy.
- **Stray off-palette colors removed**: a sky/indigo fallback gradient on the
  post-media placeholder (`post-card.tsx`) and a hardcoded stale pre-change
  navy hex (`#14406E`) used as the promo-banner fallback (`promo-banner.tsx`)
  now resolve through the live `--brand`/`--gold`/`--launch` tokens instead of
  a frozen hex value.
- **Dark mode is now the default theme** for first-time visitors with no
  saved preference — `lib/theme.ts` (`DEFAULT_THEME`), the inline boot script
  and the server-rendered `<html data-theme>` in `app/layout.tsx`, and the
  initial icon state in `theme-toggle.tsx` / `account-menu.tsx`. A visitor who
  has already toggled a theme keeps their saved `localStorage["ub-theme"]`
  choice — this only changes the first-ever impression.

### Files touched

```
frontend/src/app/globals.css
frontend/src/app/layout.tsx
frontend/src/lib/theme.ts
frontend/src/components/layout/sidebar.tsx
frontend/src/components/layout/theme-toggle.tsx
frontend/src/components/layout/account-menu.tsx
frontend/src/components/feed/post-card.tsx
frontend/src/components/feed/promo-banner.tsx
```

### Notes / what was deliberately left alone

- Layout and padding (`app-content.tsx`, `home-screen.tsx`) were touched
  earlier in the session as a full-bleed experiment, then explicitly reverted
  at the user's request — this commit is colors and theme-default only, no
  spacing/width changes.
- QR-code module color (`share-sheet.tsx`, `bg-slate-900`) and third-party
  platform brand colors on link previews (Twitter/Instagram/YouTube in
  `link-embed.tsx`) were intentionally left untouched — a QR code must stay
  fixed black-on-white regardless of theme, and platform colors represent
  real external brands, not app theme.
- An earlier, unrelated color pass this same day targeted a dead/unused
  landing-page stylesheet (745 `.lp-*` rules in `globals.css`, referenced by
  zero live components) and was fully reverted before this commit — see
  `CHANGELOG.md` 2026-11-24 for that detail.
