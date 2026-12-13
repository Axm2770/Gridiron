# UI consistency audit (0.33, QA phase 3)

Goal: one visual language across every screen, dialog, scene and the match — a disciplined retro
look in the spirit of arcade sports management games, built from the game's own identity (Pixelify
Sans display, DM Sans body, the `--gd-*` palette). The rules that came out of it are in
[design-system.md](design-system.md) ("Type system", "Controls", "Images and pixelation").
Bugs: BUG-024 – BUG-027 in [bug-log.md](bug-log.md).

## How it was measured

A headless Chrome walk (scratchpad `vis/`, summarised below) creates a fresh career and visits, at
**1280×720, 1440×900, 1920×1080 and 390×844**: the career library and the new-career wizard, every
sidebar route (23) and every tab inside them, the player profile, club profile, contract dialog,
help centre, Gridiron Guide, Ctrl+K palette, pregame dialog, a toast and the update loader, then the
pregame press scene, the live match (field, Team lineup, Match centre) and the halftime report. At
each stop an in-page script reads the computed style of every visible text element (family, size,
weight, letter-spacing, case — classified as heading, label, body, number, button or chip), the
heights of single-line text buttons and chips, image rendering, clipped text, interactive elements
covered by other interactive elements, and horizontal scroll.

The static side (`vis/css-scan.mjs`, now `test-ui-consistency.mjs`) inventories every type
declaration in the 39 stylesheets and inline styles.

## Before: what was inconsistent

Static inventory of the CSS before the change:

| | Before |
| --- | --- |
| Distinct px font sizes declared | 49 (incl. 9.5, 10.5, 11.5, 12.5, 13.5, 14.5, 15.5px) |
| Distinct letter-spacing values | 75 (0.01–0.62em, −7px–7px) |
| Faces | 3 + fallbacks: Pixelify Sans, DM Sans, Press Start 2P (+ `monospace` via an invalid shorthand, Barlow in canvas textures) |
| `!important` on type declarations | 351 (dialogs.css 52, fo-pixel.css 48, league.css 34, news.css 27, …) |
| Font weights | 400, 500, 550, 600, 650, 700, 800, 900 |

Findings, by category:

1. **Type system fragmented (BUG-024).** `pixel.css` forced DM Sans on every `span`, `b`, `div`, `small`,
   … with `!important`; every module that wanted the pixel face fought back with `#app … !important`.
   The same role rendered differently per screen: headline numbers were Pixelify on Club overview but
   DM Sans bold on the cap sheet ("$31M ROOM"), Squad ("53 / 53") and Inbox tiles; labels were 10, 10.5,
   11, 11.5 or 12px with 0.04–0.12em tracking; the page title was `clamp(…vw…)` (25.9px at 1440,
   fractional, so Pixelify's pixel grid smeared); the sidebar scaled text continuously (11.4px);
   Press Start 2P appeared only in sidebar counts, news kickers and the scoreboard digits; `kbd` fell
   back to the browser monospace because of an invalid `font` shorthand.
2. **Pixelation inconsistent (BUG-025).** Crests on pages went through an SVG mosaic that broke thin
   outlines into scattered dots; the same crest in a dialog (where the filter can't render) was a
   nearest-neighbour downscale of a 500px PNG. Crops: `before` vs `after` below.
3. **Controls (BUG-026).** Single-line text buttons at 20+ heights (26–40px) with 11–14px labels;
   tabs/segments at 28, 29, 34, 36, 39 and 40px; chips at 16 heights (15–34px).
4. **Font loading (BUG-027, open).** DM Sans comes from Google Fonts; the desktop CSP blocks it.
5. **Pre-existing layout findings (not caused by type):** the live Team lineup panel overflows #app by
   8px at 390 wide (main clips it, no page scroll); the Draft "need" corner badge deliberately sticks
   out of its position button. Both are listed as known in the browser check.

## What changed

- **Tokens** (`ui/design-system.css`): type scale `--gd-fs-xs…5xl` = 11/12/13/14/16/20/24/28/40px,
  tracking `--gd-track-display|label|wide`, control heights `--gd-control-sm|md|lg` (28/34/40),
  `--gd-chip-h`, frame widths, spacing steps.
- **Codemod** (one-off, `vis/codemod.mjs`): 3,023 font sizes, 471 tracking values, 79 literal families
  and 45 stray weights rewritten to tokens (ties snap to the smaller step; 2D field sprites and the
  wordmark exempt). Then all 387 `!important` type declarations removed (`vis/strip-important.mjs`);
  an element-level computed-style diff before/after that removal changed 39 of 4,641 elements, each
  onto a scale step (the title bar size was then fixed explicitly).
- **Roles** (`ui/pixel.css`): body face set once on `body`; display role (titles, stat numbers incl.
  `.office-metrics b`, tabular numerals); label role (eyebrows, kickers, chips, `th`: DM Sans 11px bold
  uppercase 0.06em) — 31 kicker/caption rules that had asked for the pixel face were moved to the label
  role; unstyled `<small>` = 11px; page title a fixed 24px (20px on phones); scaled sizes go through
  `round(down, …, 1px)` with an 11px floor.
- **Press Start 2P retired**; scoreboard digits are Pixelify one step larger (40px) to keep their weight.
- **Controls and chips** (`ui/pixel.css`): one button type (DM Sans 12px bold) at three heights; every
  tab/segment strip at 34px; one chip spec for ~20 chip classes.
- **Images**: SVG mosaic removed; `ui/pixel-theme.mjs` resamples images to a 2px block grid (area
  average, alpha snapped) and renders them nearest-neighbour everywhere, dialogs included; pixel SVG
  crisp-edged; canvases pixelated. Stadium ribbon textures use the theme's display face.
- Classic theme: same tokens and sizes; its display face stays Barlow Condensed.

## Before / after metrics

Same walk, fresh career each run. "Before" is the committed 0.32/QA-phase-2 build served from a copy
of `HEAD`; "after" is this change. Outliers exclude the documented exceptions (field sprites,
wordmark, full-screen scenes, the scaled lineup board and loader).

#### All sizes

| Metric | Before | After |
| --- | --- | --- |
| stops | 265 | 265 |
| text elements | 52026 | 52062 |
| distinct type combinations (family·size·weight·tracking·case) | 274 | 128 |
| distinct rendered font sizes | 56 | 19 |
| … of which off the scale | 47 | 10 |
| font families | 4 (DM Sans 45714, Pixelify Sans 5466, Press Start 2P 617, monospace 229) | 2 (Pixelify Sans 11361, DM Sans 40701) |
| text elements off scale or off family | 12200 | 0 |
| … off-scale size | 11358 | 0 |
| … other family | 842 | 0 |
| clipped text | 0 | 0 |
| overlapping interactive elements | 1 | 1 |
| stops with horizontal scroll | 1 | 1 |
| images not pixelated / filtered | 303 of 1147 | 0 of 1147 |
| single-line button heights | 25 | 19 |
| button height·size·weight variants | 76 | 40 |
| chip heights | 23 | 21 |

#### 1440 px

| Metric | Before | After |
| --- | --- | --- |
| stops | 81 | 79 |
| text elements | 16201 | 15807 |
| distinct type combinations (family·size·weight·tracking·case) | 228 | 93 |
| distinct rendered font sizes | 38 | 9 |
| … of which off the scale | 29 | 0 |
| font families | 4 (DM Sans 14230, Pixelify Sans 1671, Press Start 2P 219, monospace 81) | 2 (Pixelify Sans 3424, DM Sans 12383) |
| text elements off scale or off family | 5080 | 0 |
| … off-scale size | 4781 | 0 |
| … other family | 299 | 0 |
| clipped text | 0 | 0 |
| overlapping interactive elements | 0 | 0 |
| stops with horizontal scroll | 0 | 0 |
| images not pixelated / filtered | 107 of 384 | 0 of 372 |
| single-line button heights | 21 | 15 |
| button height·size·weight variants | 46 | 23 |
| chip heights | 18 | 15 |

#### 390 px

| Metric | Before | After |
| --- | --- | --- |
| stops | 36 | 36 |
| text elements | 6556 | 6592 |
| distinct type combinations (family·size·weight·tracking·case) | 159 | 75 |
| distinct rendered font sizes | 28 | 9 |
| … of which off the scale | 20 | 0 |
| font families | 3 (DM Sans 5765, Pixelify Sans 763, Press Start 2P 28) | 2 (DM Sans 4978, Pixelify Sans 1614) |
| text elements off scale or off family | 1647 | 0 |
| … off-scale size | 1620 | 0 |
| … other family | 27 | 0 |
| clipped text | 0 | 0 |
| overlapping interactive elements | 1 | 1 |
| stops with horizontal scroll | 1 | 1 |
| images not pixelated / filtered | 6 of 153 | 0 of 153 |
| single-line button heights | 20 | 14 |
| button height·size·weight variants | 45 | 22 |
| chip heights | 16 | 14 |

Notes: the static CSS inventory went from 49 px sizes / 75 tracking values / 351 `!important` type
declarations to 9 scale tokens / 3 tracking tokens (+ decorative exceptions) / 0. "Off the scale"
rendered sizes that remain under "All sizes" are the documented exceptions (field sprites, wordmark,
full-screen scene display, the scaled lineup board and loader) and `#app` zoom at 1280×720.
"Images not pixelated / filtered" counts images drawn through the old SVG mosaic or smoothed. The
match stops (pregame scene, halftime) were taken at 1440 before and 1280 after; the live match at
1440 and 390 in both.

## Screenshots

Before | after pairs at 1440×900 (scaled to half) and 390×844, in `docs/ui-audit/`:

- 1440 overview: ![overview](ui-audit/1440-overview.jpg)
- 1440 contracts: ![contracts](ui-audit/1440-contracts.jpg)
- 1440 roster: ![roster](ui-audit/1440-roster.jpg)
- 1440 news: ![news](ui-audit/1440-news.jpg)
- 1440 game-plan: ![game-plan](ui-audit/1440-game-plan.jpg)
- 1440 player-profile: ![player-profile](ui-audit/1440-player-profile.jpg)
- 1440 club-profile: ![club-profile](ui-audit/1440-club-profile.jpg)
- 1440 inbox: ![inbox](ui-audit/1440-inbox.jpg)
- 1440 market: ![market](ui-audit/1440-market.jpg)
- 1440 league-desk: ![league-desk](ui-audit/1440-league-desk.jpg)
- 1440 analysis: ![analysis](ui-audit/1440-analysis.jpg)
- 1440 live-match: ![live-match](ui-audit/1440-live-match.jpg)
- 390 overview: ![overview phone](ui-audit/390-overview.jpg)
- 390 news: ![news phone](ui-audit/390-news.jpg)
- 390 live-match: ![live-match phone](ui-audit/390-live-match.jpg)

Crest rendering, page and dialog, magnified 4× (left: league table crest, right: club-profile crest):
`docs/ui-audit/crest-before.png` (mosaic dots on the page, smooth-jagged in the dialog) and
`docs/ui-audit/crest-after.png` (the same 2px pixel grid in both).

## Automated checks

- **Static — `test-ui-consistency.mjs`** (part of `npm test`): every font size in CSS is a `--gd-fs-*`
  token (or a documented exception), every family is `--gd-display`/`--gd-body`, tracking is a token,
  weights are 400–700, no `!important` on type declarations, inline template styles on the scale,
  no Press Start 2P, no SVG mosaic filter and the pixelation path present. A mutation check (adding a
  15px / Comic Sans / 0.3px / `900 !important` rule) fails it with one message per violation.
- **Browser — `vis/ui-check.mjs`** in the QA scratchpad (one command:
  `node ui-check.mjs <repo> 1280x720,1440x900,390x844`; it serves `dist`, drives headless Chrome over
  CDP with `s-audit.mjs` + `audit-page.js` and exits non-zero on failure). It asserts: computed families
  within {Pixelify Sans, DM Sans}; sizes on the scale; no text clipped without an ellipsis; no button
  text overflowing; no interactive element covered by another; no horizontal page scroll; every
  visible image pixelated with no filter. Known, accepted findings are listed in the script (Draft
  "need" badge, sticky player-profile footer on phones, the 8px lineup-panel overflow at 390, the
  hard-offset shadow under the lineup crest).

Result of the final run (271 stops at 1280×720, 1440×900, 1920×1080 and 390×844; `test-ui-consistency.mjs` passes):

```
271 stops at 1280x720,1440x900,1920x1080,390x844
PASS families within {Pixelify Sans, DM Sans}
PASS font sizes on the scale
PASS no clipped text
PASS no button text overflowing its box (4 known)
PASS no overlapping interactive elements (1 known)
PASS no horizontal page scroll (1 known)
PASS images pixelated, no filters (84 known)
```

## Left to do

- **BUG-027:** bundle DM Sans (OFL) so the desktop app renders the body face it is designed with
  (needs the user's approval to download the font file).
- Card-like buttons (scheme cards, roster rows, inbox rows) keep their own heights by design; a handful
  of rare one-off chip classes still size themselves.
- `#app` zoom (`--ui-scale` 0.96/0.92 on small desktop windows) still scales all text by a non-integer
  factor; switching it to whole-step type sizes would make Pixelify crisp at 1280×720 too.
- The match-intro crests (full-screen intro) are sized by a `clamp()` after load, so they skip the 2px resample and render nearest-neighbour only.
- The 8px internal overflow of the live Team lineup panel on phones (pre-existing).
- Pixelify numerals at 24px+ read "5" close to "S" in a few places; if that bothers players, use DM Sans
  tabular for currency figures only.
