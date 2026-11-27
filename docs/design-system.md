# Design system

Gridiron Director has one visual identity: a dark, retro football-management look with hard pixel frames, a readable pixel face for titles and a clean sans-serif for everything you read closely. The pixel theme is on by default (`body.gd-pixel`). Players can switch to the classic glass look in Settings → Interface.

New screens should follow these rules automatically if they use the tokens and components below.

## Where things live

| File | Role |
| --- | --- |
| `dist/ui/design-system.css` | Tokens (`--gd-*`) and the base components (`gd-card`, `gd-stat`, `gd-tabs`, `gd-chip`, …). |
| `dist/ui/pixel.css` | The pixel theme. It redefines the tokens on `body.gd-pixel` and squares off every surface. It loads last. |
| `dist/ui/kit.mjs` | String-template components that emit design-system markup: `card`, `stat`, `stats`, `tabs`, `chip`, `meter`, `row`, `empty`, `link`. |
| `dist/ui/navigation.css` | Breadcrumbs, related links, tab bars, the player hub and the Transactions log. |
| `dist/ui/tutorial.css` | Guided tours, the Help & tutorials centre and glossary tooltips. |
| `dist/ui/dialogs.css` | Dialogs in the pixel kit: the player profile (`gp-*`), the hover snapshot, plain dialogs framed by `frameDialog()` in `franchise/presentation.mjs` (`gd-dlg-*` header bar, body, sticky action row), the Ctrl+K palette, toast and update banner. |
| `dist/ui/postgame-report.mjs` | The postgame report dialog (pixel scoreboard, quarter line, paired team-stat bars, key plays as tagged cards). It replaces match.js's `postgameReport()` at install time; styles are the `pg-*` block in `dialogs.css`. |
| `dist/ui/message-cards.mjs` / `.css` | Inbox messages as pixel cards (effects, transcripts, injuries, transactions, scouting, targets, meetings, scores, practice). Generators store structured `data` on a message (or pass it as the fifth argument of `S.log`); old messages are parsed from their text and anything else falls back to `message-format.mjs`. Signed numbers are toned by metric, not sign: drama, injury risk, dead money and fatigue going up is bad. |

## Tokens

Use tokens, never hex values, in new CSS.

| Token | Use |
| --- | --- |
| `--gd-bg`, `--gd-bg-2` | Page backgrounds. |
| `--gd-surface`, `--gd-surface-strong` | Cards and panels; dialogs and overlays use the strong one. |
| `--gd-border`, `--gd-border-strong` | Dividers; outlines of interactive or raised elements. |
| `--gd-text`, `--gd-text-2`, `--gd-text-3` | Primary text, secondary text and captions/metadata. |
| `--gd-accent` | The one highlight colour: primary buttons, active tabs, focus rings, progress. |
| `--gd-good`, `--gd-warn`, `--gd-bad` | Status only: positive, needs attention, negative. |
| `--team`, `--team-rgb` | The career club's colour, set per career. |
| `--gd-radius`, `--gd-radius-sm` | Corners (0 in the pixel theme). |
| `--gd-shadow` | Raised surfaces (a hard 4px offset in the pixel theme). |
| `--gd-display` | Titles: `h1`, `h2`, headline numbers. Pixelify Sans in the pixel theme. |
| `--gd-body` | Everything else: body text, tables, labels, buttons. DM Sans. |
| `--gd-fs-*`, `--gd-track-*` | Type scale and tracking (see "Type system"). |
| `--gd-control-*`, `--gd-chip-h`, `--gd-frame*`, `--gd-space-*` | Control heights, chip height, frame widths, spacing (see "Controls"). |

The pixel theme also maps the older variable families (`--bg`, `--panel`, `--line`, `--muted`, `--lime`, `--text`, `--office-*`, `--mint`, `--amber`, `--coral`, …) onto these tokens, so older screens share the palette. Don't add new variable families; add a `--gd-*` token if one is genuinely missing.

## Type system

One product, two faces, nine sizes. The audit behind it (before/after numbers, screenshots and the
browser check) is in [ui-audit.md](ui-audit.md); `test-ui-consistency.mjs` enforces it on every CSS
file and inline style.

**Faces.** Only two, always through tokens:

| Token | Pixel theme | Classic theme | Used for |
| --- | --- | --- | --- |
| `--gd-display` | Pixelify Sans (bundled, `assets/fonts`) | Barlow Condensed | Page and panel titles, headline and stat numbers, scoreboards, sidebar group headings. |
| `--gd-body` | DM Sans | DM Sans | Everything read closely: body copy, tables, labels, buttons, chips, inputs. |

Press Start 2P was retired in 0.33 (its sidebar counts, news kickers and loader steps now use
Pixelify). Never write a family name in CSS: `font-family: var(--gd-display)` or `var(--gd-body)`.
The pixel theme sets the page face once on `body`; there is no `!important` family override, so a
module only has to name the role it wants.

**Scale.** Every font size is a `--gd-fs-*` token (fixed px, so Pixelify's pixel grid lands on whole
pixels — no `vw`-fluid sizes and no fractional sizes):

| Token | Size | Role |
| --- | --- | --- |
| `--gd-fs-xs` | 11px | Label: uppercase captions, table headers, chips, eyebrows, small meta. The floor: nothing reads smaller. |
| `--gd-fs-sm` | 12px | Meta and controls: secondary lines, buttons, tabs, breadcrumb. |
| `--gd-fs-md` | 13px | Body: table cells, list rows, dialog copy. |
| `--gd-fs-lg` | 14px | Reading: article text, notices, larger list titles. |
| `--gd-fs-xl` | 16px | Panel title (Pixelify, uppercase), small stat numbers, scene copy. |
| `--gd-fs-2xl` | 20px | Section title, dialog title, mid stat numbers. |
| `--gd-fs-3xl` | 24px | Page title (title bar `h1`; 20px under 900px), stat-tile numbers. |
| `--gd-fs-4xl` | 28px | Big numbers (OVR/POT badges, scoreboard), hero titles in scenes. |
| `--gd-fs-5xl` | 40px | Hero numbers (results, ceremony figures). |

**Roles.**

- *Display* (`--gd-display`, 700, `--gd-track-display` 0.02em, uppercase for titles): `h1`, `h2`,
  panel header bars, `.gd-stat b`, `.office-metrics b` and any big number. Numbers use
  `font-variant-numeric: tabular-nums`.
- *Label* (`--gd-body`, 11px, 700, uppercase, `--gd-track-label` 0.06em): `.eyebrow`, `th`,
  chips, kicker lines. `--gd-track-wide` (0.12em) only for kickers and sidebar group headings.
- *Body* (`--gd-body`, 400/500, 12–14px, line-height 1.5, no tracking).
- *Weights*: 400, 500, 600, 700 only (Pixelify tops out at 700).
- Unstyled `<small>` reads at 11px (pixel.css), never the browser's "smaller".

**Exceptions** (listed in `test-ui-consistency.mjs`): 2D field sprites (`.athlete`, yard numbers,
endzones) draw their own glyph sizes; the GRIDIRON wordmark; full-screen scenes (match intro, cinematic
titles, broadcast banners, startup) may use hero sizes of 48px+ or a `clamp()` starting at 40px;
the sidebar (`--nav-scale`), the update loader (`--z`) and the lineup board (`cqw`) scale with their
box but go through `round(down, …, 1px)` with an 11px floor so text stays on whole pixels; sort
arrows are `0.8em` glyphs. Canvas textures (stadium ribbons) pick the face from the theme.

## Controls

- **Buttons**: `<button>` is primary, `class="secondary"` for secondary actions, `class="small"` in
  dense rows, `class="link"` for inline navigation. One primary button per group.
- **Heights**: `--gd-control-sm` 28px (`button.small`, `.gd-btn`: rows, pagers, card actions),
  `--gd-control-md` 34px (tabs, segmented controls, dialog footers, title-bar actions),
  `--gd-control-lg` 40px (header toolbar). Button text is DM Sans 12px bold.
- **Chips** (`.gd-chip` and the per-screen chip classes listed in pixel.css "Controls and chips"):
  11px bold uppercase with label tracking, 20px tall (`--gd-chip-h`), 2px frame in the tone colour.
- **Frames and shadows**: `--gd-frame` 2px for controls and chips, `--gd-frame-strong` 3px for panels
  and dialogs; shadows are hard pixel offsets (`3px 3px 0` controls, `4px 4px 0` panels, `6px 6px 0`
  dialogs) in `--px-ink`. Spacing steps: `--gd-space-1…6` = 4/8/12/16/24/32px.

## Images and pixelation

- Crests and photos (`img`) are resampled by `ui/pixel-theme.mjs` to a grid of 2×2 CSS-pixel blocks
  (area-averaged, alpha snapped on/off) and drawn with `image-rendering: pixelated` — the same grid
  as the 2px frames, on pages and in dialogs alike. Add `data-no-pixelate` to a container to opt out.
- Pixel-art SVG (faces, sidebar icons) renders with `shape-rendering: crispEdges`; canvases (field,
  stadium, loader) scale with `image-rendering: pixelated`.
- No soft `drop-shadow`/blur filters on images in the pixel theme.

## Components

Prefer `kit.mjs` over hand-written markup:

```js
import * as K from "../ui/kit.mjs";
K.card({ title: "Cap position", span: 6, body: K.stats([["Cap room", "$31M"], ["Dead money", "$0M"]]) });
K.tabs([["all", "All"], ["mine", "My club"]], active, "Screen.tab('$id')");
K.chip("Starter", "good");
K.empty("No moves yet.");
```

- **Tabs**: `.segmented` or `K.tabs`, with `role="tab"` and `aria-selected`.
- **Tables**: wrap in `.scroll.f-table`; put numbers in `td.numeric`; highlight your club's row with `tr.me`.
- **Status**: `K.chip(text, "good" | "warn" | "bad")` (classes `gd-chip gd-good` etc.); colour is never the only signal, so always add a word.
- **Empty states** say what will appear and when ("Signings appear here after the first market day").
- **Blocked actions** say why and how to fix it (see `franchise/blockers.mjs`).
- **Notices** (warnings, blockers, errors, hints): use `ui/notice.mjs`, never a long single-weight sentence. `notice({ title, detail, tone, actions, fixes })` renders a bold headline (the problem) over a lighter detail line (the explanation) and buttons; `blockerNotice(b)` / `noticeList(list, { label })` render blockers; `textNotice(err.message)` turns a thrown error into a notice and adds buttons for advice like "in Contracts" or "on the Squad screen". Every proposed fix gets a button: blockers return structured `fixes` (`release`, `restructure`, `practice`, `waive`, `open`, `quicksim`, `matchday`, `dealRemove`, `freeAgents`) that `franchise/fixes.mjs` runs. Costly fixes confirm first with their cap effect (dead money, cap freed) and go through `F.action`, which re-renders so the blocker list updates. Toasts use the same voice (first sentence bold).

## Navigation conventions

- Every screen is a route opened with `W.open(route, tab?)`; retired names go in `ROUTE_ALIASES`, and retired screens that now open something else (e.g. "Careers & saves" opens the career library) go in `ROUTE_ACTIONS`.
- **The sidebar is the single way between screens.** Order: Club overview, Inbox, Matchday, News & social (no heading), then the groups Team, Recruitment, Front office and League (`NAV_GROUPS` in `franchise/presentation.mjs`), with Settings pinned at the bottom above the coach card. Do not add tab strips, "Open in …" links or hub tabs that repeat sidebar destinations; sub-tabs are only for views within one screen (Medical | Training, Market's Trade builder | Offers | Free agents, Calendar's Fixtures | Head-to-head | Calendar, Draft room | Scout network | Watchlist pipeline). Club overview is just the dashboard.
- Sidebar look (pixel theme, `ui/pixel.css` "Sidebar" block): 12×12 pixel glyphs from `ui/pixel-icons.mjs` (`pixelIcon(name)`, crisp-edged SVG), Pixelify group headings with a stepped caret and dotted rule, an accent bar plus raised fill on the active entry, and pixel chips for counts (pending inbox decisions, injuries) and LIVE. Labels are one line with an ellipsis and a tooltip.
- **The desktop sidebar never scrolls.** `fitNavigation()` lowers `--nav-scale` (rows, icons, gaps, type; labels never under 11px) until `#nav` fits, then hides the wordmark, and only then folds groups that don't hold the current screen (bottom first; folded state isn't saved). Groups the player folds are remembered (`gridiron-nav-closed`). The dev panel's Checks → Check routes reports "Sidebar fits". The slide-in menu under 900px may scroll.
- Viewport scale: on desktop windows under ~840px tall or ~1380px wide, `#app` is zoomed to `--ui-scale` (0.96, or 0.92 under 780px tall) so dashboards show more at once. Matchday and any screen with a canvas or the 3D stadium are never zoomed.
- The header breadcrumb (club / section / page, with ← Back) is the only "where am I" line. Under it, every screen gets a compact title bar (`#app > .title-row.gd-titlebar`, written by the render wrapper in `franchise/presentation.mjs`): the page name (`h1`, Pixelify, with a club-coloured pixel block) on the left and, on the right, real per-screen actions (e.g. Tactics → "Enter matchday") plus the `?` help button (`W.help()`). Page names come from `descriptions` in that file.
- No eyebrows, taglines, role badges or "Jump to" link rows in the title bar, and no hero banners that repeat the page name or describe the page. A screen starts with its real content (numbers, filters, lists). Explain a mechanic in one short line only where it matters; otherwise use a tooltip, the glossary or the `?` help.
- Moving between screens is the sidebar, ← Back and Ctrl+K search (the breadcrumb's club crumb opens Club overview; its group crumb is plain text); link to a related screen from the panel where the user needs it (e.g. "Inbox →" on a panel header), not from a generic row.
- Layout: `main` clips horizontal overflow (the sidebar is fixed, so a sideways-scrolling page used to slide under it), content is centred at max 1800px on wide screens, and below 900px the sidebar becomes the slide-in menu (`W.mobile()`). Wide tables scroll inside their own panel on phones, never the page.
- Add a line of help for every new route to `SCREEN_HELP` in `ui/tutorial-content.mjs`. `test-tutorials.mjs` fails if a sidebar route has none.
- Player names link to the player hub: `W.player(id, team)`.
- Club names and crests link to the club profile: `W.club(team)` (`franchise/club-profile.mjs`, styles in `club.css`). Logos carry `data-club`, and a crest or a cell whose text is exactly a club name (or its abbreviation beside its logo) is linked automatically outside buttons; inside your own buttons call `W.club(t)` or use `clubLink(t, label)`. Ctrl+K finds clubs by city, nickname or abbreviation.

## Glossary tooltips

Labels whose text matches a term in `GLOSSARY` (`ui/tutorial-content.mjs`) get a dotted underline and a definition on hover or focus. To explain a new term everywhere it appears, add it there rather than writing one-off tooltips.

## News articles

Every Gridiron Journal story opens as a full article (`Office.readStory(id)`; the reader is `franchise/news-article-ui.mjs`, styles in `news.css`, copy and facts in `franchise/news-articles.mjs`). A story may carry `kind` (`match`, `result`, `milestone`, `event`, `injury`, `transaction`, `player`, …) and a small `data` object; stories without them (older saves) are classified from their text, so they still open.

**Feature visuals (hook for other features).** A story posted with `postStory(s, key, { …, feature: { type, data } })` gets a "Feature" badge on the front page. When the article opens, the reader calls `window.GDFeatureVisuals?.[feature.type]` if it is a function, as `fn(feature.data, story)`, and uses the returned HTML string as the article's hero visual; if there is no function, it throws, or it returns nothing, the generic visual for the story is used. Register visuals once at install time, e.g. `(window.GDFeatureVisuals ??= {}).combine = (d, a) => "<div>…</div>"`. Keep the markup pixel-kit (tokens, `pixelFace`, `pixel-chart.mjs`), and keep `feature.data` small and JSON-safe: it is saved with the story. An optional `feature.kicker` replaces the article's kicker label.
