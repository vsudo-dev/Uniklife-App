# "New UI" — the de-genericised token set

A parked design direction for the web app. **Not applied.** `frontend/src/app/globals.css`
is on the original tokens; this is what to change if the direction is ever
wanted, in whole or in part.

Ask for it by name — "apply the New UI" — and this file is the spec.

---

## Why it exists

Every accent in the shipped palette is an unmodified Tailwind ramp value:

| token | value | ramp entry |
| --- | --- | --- |
| `--brand` | `#1d4ed8` | blue-700 |
| `--color-ai` | `#7c3aed` | violet-600 |
| `--color-community` | `#10b981` | emerald-500 |
| `--color-market` | `#f59e0b` | amber-500 |
| `--color-msg` | `#06b6d4` | cyan-500 |
| `--color-analytics` | `#0891b2` | cyan-600 |
| `--color-danger` | `#ef4444` | red-500 |
| `--color-info` | `#0ea5e9` | sky-500 |

Eight tokens, eight untouched defaults — plus violet-as-AI and blue→violet
gradients, the two most repeated visual signals of 2023–25, and a uniform
12–24px corner on everything. That combination is what reads as generated
rather than designed: a person mixes and varies, a generator picks and repeats.

The replacement hues are named for the materials of the trade this platform
serves — indigo (the dye India exported for three centuries), brass
(Moradabad, Rajkot), peacock enamel, neem, mulberry, stamp-paper red — so the
palette has a reason to exist beyond taste.

---

## 1. Palette

### `:root` (light)

```css
--brand: #25417a;                                            /* indigo ink */
--brand-soft: color-mix(in srgb, #25417a 12%, transparent);
--ring: color-mix(in srgb, #2f5296 42%, transparent);
```

### `[data-theme="dark"]`

```css
--brand: #4e78d4;
--brand-soft: color-mix(in srgb, #4e78d4 16%, transparent);
--ring: color-mix(in srgb, #7c9ce8 45%, transparent);
```

### `@theme` module colours

```css
--color-market:    #9c6208;  /* brass */
--color-learn:     #bc3a1f;  /* brick */
--color-ai:        #7a3b63;  /* mulberry ink — deliberately not violet */
--color-community: #0f7355;  /* neem */
--color-msg:       #0d6c82;  /* peacock enamel */
--color-analytics: #17607a;
--color-admin:     #4a5462;
--color-gold:      #9a6a12;  /* struck brass */
--color-success:   #0f7350;
--color-warning:   #a9700d;
--color-danger:    #c7362f;  /* stamp-paper red */
--color-info:      #1a6e9e;
```

`--events` (`#115e56` light / `#0d9488` dark) is unchanged — it was already
deepened deliberately for contrast.

### Contrast, measured

Not a side effect: four of these tokens were being used for small text at
roughly 2:1, which is a live accessibility bug wearing a colour scheme.

| token | before | after | on white |
| --- | --- | --- | --- |
| market | amber-500 | brass | 2.15 → **5.04** |
| msg | cyan-500 | peacock | 2.43 → **6.03** |
| community | emerald-500 | neem | 2.54 → **5.83** |
| gold | amber-500 | struck brass | 2.15 → **4.73** |
| analytics | cyan-600 | — | 3.68 → **7.02** |
| info | sky-500 | — | 2.77 → **5.57** |
| danger | red-500 | stamp red | 3.76 → **5.25** |
| ai | violet-600 | mulberry | 5.70 → **7.97** |
| learn | — | brick | 4.40 → **5.58** |
| brand | blue-700 | indigo ink | 6.70 → **9.93** |

**Known trade-off.** Dark-mode `--brand` does two jobs: the fill behind white
button labels, and accent text on the dark card. Brightening helps one and
hurts the other. blue-500 gave 3.68:1 under white labels (below AA) and 5.31:1
as text; `#4e78d4` gives 4.23:1 and 4.62:1 — the button improves, the text
still clears AA. If buttons ever need the full 4.5:1, split it into
`--brand` (text) and `--brand-solid` (fill) rather than pushing one value
further.

---

## 2. Geometry — a quarter tighter

The `rounded-*` utilities run on **Tailwind's** scale, not on the `--radius-*`
vars in `:root`. Those vars only feed the hand-written `.card` / `.btn` /
`.input` classes. So both need changing, and the `@theme` block is the one that
moves the product — roughly 1,100 utility usages follow it.

Add a `@theme` block:

```css
@theme {
  --radius-xs:  0.125rem;   /* 2px  */
  --radius-sm:  0.1875rem;  /* 3px  */
  --radius-md:  0.3125rem;  /* 5px  */
  --radius-lg:  0.4375rem;  /* 7px  */
  --radius-xl:  0.625rem;   /* 10px */
  --radius-2xl: 0.8125rem;  /* 13px */
  --radius-3xl: 1.125rem;   /* 18px */
  --radius-4xl: 1.5rem;     /* 24px */
}
```

And tighten the `:root` set that drives the component classes:

```css
--radius-sm: 6px;    /* was 8  */
--radius-md: 9px;    /* was 12 */
--radius-lg: 12px;   /* was 16 */
--radius-xl: 14px;   /* was 20 */
--radius-2xl: 17px;  /* was 24 */
```

Cards 16 → 13px, controls 12 → 10px. `rounded-full` is left alone — a chip
should still read as a chip. Side by side the difference is small; across a
screen it is the difference between a tool and a toy.

Roughly 140 hard-coded arbitrary radii (`rounded-[12px]`, `rounded-[14px]` …)
do **not** follow the scale. They are mostly small chrome and were left as-is;
sweeping them is a separate, mechanical job if the direction is adopted.

---

## 3. Motion

```css
--ease-spring: cubic-bezier(0.34, 1.24, 0.5, 1);   /* was 0.34, 1.4, 0.5, 1 */
--animate-sheet: sheet-in 0.26s cubic-bezier(0.34, 1.24, 0.5, 1) both;
```

Overshoot pulled back from 1.4. One element bouncing reads as playful; every
sheet and popover bouncing reads as a template. This still lands with life in
it, then settles — a drawer, not a spring toy.

---

## Applying it

Every change lives in `frontend/src/app/globals.css`. Nothing else was touched, and no
component references a colour outside these tokens.

`new-ui-globals.snapshot.css` beside this file is the full stylesheet exactly
as it stood with the direction applied (30 Jul 2026). Treat it as reference,
not as a file to copy over the top — `globals.css` keeps changing, and a
wholesale restore would drop whatever landed after that date. The token blocks
above are the durable part.
