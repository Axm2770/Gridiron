// UI consistency (static): the type system in docs/design-system.md ("Type system") holds across every
// stylesheet and inline style. Two faces (--gd-display / --gd-body), sizes only from the --gd-fs-* scale,
// tracking only from the --gd-track-* tokens, no !important type overrides, no Press Start 2P, and
// images pixelated by ui/pixel-theme.mjs rather than the retired SVG mosaic filter. The browser-side
// check (computed styles, overflow, overlaps, image rendering at three window sizes) is described in
// docs/ui-audit.md. BUG-024, BUG-025, BUG-026.
import assert from "node:assert/strict";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join, relative } from "node:path";

const root = new URL(".", import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, "$1");
const dist = join(root, "dist");
const SCALE = { xs: 11, sm: 12, md: 13, lg: 14, xl: 16, "2xl": 20, "3xl": 24, "4xl": 28, "5xl": 40 };
const SCALE_PX = new Set(Object.values(SCALE));

// Documented exceptions (docs/design-system.md "Exceptions"): [file pattern, selector pattern, why].
const SIZE_EXCEPTIONS = [
  [/match\.css$|ui\/pixel\.css$/, /\.athlete|\.yard-line|\.endzone|\.mini-result/, "2D field sprites and the legacy scoreboard draw their own glyph sizes"],
  [/style\.css$|workspace\.css$|ui\/pixel\.css$|presentation\.css$/, /brand|wordmark|\.score\b|player-number/, "the GRIDIRON wordmark and legacy hero numbers"],
  [/design-system\.css$|lineup\.css$/, /sortable|th-sort|lu-face-empty/, "sort-direction arrows and the empty-slot glyph scale with their box (em / cqw)"],
  [/./, /./, "hero display (48px and up) in full-screen scenes", (v) => v >= 48],
];
const TRACK_EXCEPTIONS = /brand|wordmark|logo|crest|\.athlete|masthead|nw-mast|endzone|startup-status|cine-title|bh-banner|legend-picture|calendar-banner-icon|career-home-top|exp-hero|hub-history-card|touch-timeouts|touch-vs|touch-entry-card|touch-field-endzone|touch-attack-direction|lu-endzone|lr-glyph|staff-hero|versus|fixture-vs|fixture-card/;

const files = [];
const walk = (d) => {
  for (const f of readdirSync(d)) {
    const p = join(d, f);
    if (["vendor", "data", "logos", "assets"].includes(f)) continue;
    if (statSync(p).isDirectory()) walk(p);
    else if (/\.(css|mjs|js)$/.test(f)) files.push(p);
  }
};
walk(dist);
const rel = (f) => relative(root, f).replace(/\\/g, "/");
const css = files.filter((f) => f.endsWith(".css") && !/dev-panel\.css$/.test(f)); // the dev panel is a developer tool
const js = files.filter((f) => !f.endsWith(".css"));
assert.ok(css.length > 30, "found the stylesheets");

// Rules as [file, selector, body, line], comments blanked so they never match.
const rules = [];
for (const f of css) {
  const src = readFileSync(f, "utf8").replace(/\/\*[\s\S]*?\*\//g, (c) => c.replace(/[^\n]/g, " "));
  const re = /([^{}]*)\{([^{}]*)\}/g;
  let m;
  while ((m = re.exec(src))) rules.push([rel(f), m[1].trim().replace(/\s+/g, " "), m[2], src.slice(0, m.index + m[1].length).split("\n").length]);
}

// 1. The scale tokens exist with the documented values.
const ds = readFileSync(join(dist, "ui/design-system.css"), "utf8");
for (const [k, v] of Object.entries(SCALE)) assert.match(ds, new RegExp(`--gd-fs-${k}: ${v}px;`), `--gd-fs-${k} is ${v}px`);
for (const t of ["--gd-track-display", "--gd-track-label", "--gd-track-wide", "--gd-control-sm", "--gd-control-md", "--gd-control-lg", "--gd-chip-h"]) assert.ok(ds.includes(t + ":"), t + " is defined");

const problems = [];
const sizeOk = (file, sel, v) => {
  v = v.trim();
  if (/^var\(--gd-fs-(xs|sm|md|lg|xl|2xl|3xl|4xl|5xl)\)$/.test(v) || v === "0" || v === "inherit" || v === "100%" || v === "1em") return true;
  if (/^round\(down,/.test(v)) return /max\(\s*1[1-3]px|calc\(\d+px \* var\(--[sz]/.test(v) || /brand/.test(sel); // stepped scaling, floored at the caption size
  if (/^clamp\(/.test(v)) return parseFloat(v.slice(6)) >= 40; // hero display only
  const px = v.match(/^(\d+(?:\.\d+)?)px$/);
  if (px && SCALE_PX.has(+px[1])) return true;
  const n = px ? +px[1] : NaN;
  return SIZE_EXCEPTIONS.some(([fp, sp, , test]) => fp.test(file) && sp.test(sel.replace(/:not\([^)]*\)/g, "")) && (!test || test(n)));
};
const familyOk = (f) => /^(var\(--(gd-display|gd-body|px-display|px-body|px-font-display|px-font-body)\b.*\)|inherit)$/.test(f.trim());

for (const [file, sel, body, line] of rules) {
  if (/@font-face/.test(sel)) continue;
  const at = `${file}:${line} ${sel.slice(0, 70)}`;
  for (const [, prop, raw] of body.matchAll(/(?:^|[;\s])(font|font-size|font-family|font-weight|letter-spacing)\s*:\s*([^;]+)/g)) {
    const val = raw.trim();
    // 3. No !important type overrides: the theme sets the face once, so nothing has to fight it.
    if (/!important/.test(val)) problems.push(`!important ${prop}: ${at}`);
    const v = val.replace(/\s*!important/, "");
    if (prop === "font-size" && !sizeOk(file, sel, v)) problems.push(`size ${v}: ${at}`);
    if (prop === "font-family" && !familyOk(v)) problems.push(`family ${v}: ${at}`);
    if (prop === "font-weight" && !/^(400|500|600|700|normal|bold|inherit)$/.test(v)) problems.push(`weight ${v}: ${at}`);
    if (prop === "letter-spacing" && !/^(0|normal|inherit|var\(--gd-track-(display|label|wide)\))$/.test(v) && !TRACK_EXCEPTIONS.test(sel)) problems.push(`tracking ${v}: ${at}`);
    if (prop === "font") {
      const m = v.match(/^(?:(?:italic|normal)\s+)?(?:(\d{3}|bold|normal)\s+)?(var\(--gd-fs-[a-z0-9]+\)|round\(down,.*?\), 1px\)|clamp\([^)]*\)|[\d.]+px|[\d.]+cqw)\s*(?:\/\s*[\d.]+(?:px)?)?\s+(.+)$/);
      if (!m) { if (!/^inherit$/.test(v)) problems.push(`font shorthand not parsed (${v}): ${at}`); continue; }
      if (m[1] && !/^(400|500|600|700|normal|bold)$/.test(m[1])) problems.push(`weight ${m[1]}: ${at}`);
      if (!sizeOk(file, sel, m[2])) problems.push(`size ${m[2]}: ${at}`);
      if (!familyOk(m[3])) problems.push(`family ${m[3]}: ${at}`);
    }
  }
}

// 2. Inline styles in markup templates use the scale too.
for (const f of js) {
  const src = readFileSync(f, "utf8");
  for (const m of src.matchAll(/font-size:\s*(\d+(?:\.\d+)?)px/g)) if (!SCALE_PX.has(+m[1]) && !/match-intro|stadium-pro|cinematics/.test(f)) problems.push(`inline size ${m[1]}px: ${rel(f)}`);
  for (const m of src.matchAll(/font-family\s*:\s*['"]?([A-Z][^;'"`]*)/g)) if (!/match-intro|stadium-pro|cinematics/.test(f)) problems.push(`inline family ${m[1]}: ${rel(f)}`);
}

// 4. Press Start 2P is retired: two faces only.
for (const f of [...css, ...js]) {
  const code = readFileSync(f, "utf8").replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "");
  if (/Press Start 2P/.test(code)) problems.push(`Press Start 2P still referenced: ${rel(f)}`);
}

// 5. Images: no SVG mosaic filter (it broke crest outlines and could not render in dialogs); the theme
//    resamples images to a 2px grid itself and renders them nearest-neighbour everywhere.
const pixelCss = readFileSync(join(dist, "ui/pixel.css"), "utf8");
const theme = readFileSync(join(dist, "ui/pixel-theme.mjs"), "utf8");
assert.ok(!/gd-pixelate/.test(pixelCss + theme), "the SVG mosaic filter is gone");
assert.match(pixelCss, /body\.gd-pixel :is\(img, \.team-logo\) \{ image-rendering: pixelated; filter: none; \}/);
assert.match(theme, /const PIXEL = 2;/);
assert.match(theme, /imageSmoothingQuality = "high"/, "crests are area-averaged before the nearest-neighbour upscale");

// 6. The pixel theme no longer forces a family on every element.
assert.ok(!/font-family: var\(--gd-body\) !important/.test(pixelCss), "no blanket !important font family");

if (problems.length) console.error(problems.slice(0, 80).join("\n"));
assert.equal(problems.length, 0, `${problems.length} type-system violations`);
console.log(`ui consistency: ${rules.length} rules in ${css.length} stylesheets, ${js.length} scripts — type scale, faces, tracking and image rules hold`);
