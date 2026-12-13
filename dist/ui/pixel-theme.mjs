// Pixel theme (on by default): body.gd-pixel switches every screen to hard pixel edges, a readable sans-serif and
// a retro palette (ui/pixel.css), and the 3D stadium to a low-resolution render scaled up crisply.
// Players can switch back to the classic look in Settings → Interface; the choice is per device.
const KEY = "gridiron-pixel";

export function pixelThemeOn() {
  try {
    return localStorage.getItem(KEY) !== "false";
  } catch {
    return true;
  }
}

export function setPixelTheme(on) {
  document.body.classList.toggle("gd-pixel", on);
  try {
    localStorage.setItem(KEY, String(on));
  } catch {}
  if (on) pixelateAll();
  else restoreAll();
}

// Crests and photos as pixel art (BUG-025). The theme used to run images through an SVG mosaic
// filter: it sampled one pixel per 3×3 cell, which broke thin crest outlines into scattered dots,
// and it cannot render inside top-layer dialogs, so the same crest looked mosaic on a page and
// smooth-but-jagged in a dialog. Instead every image is resampled once to a grid of PIXEL×PIXEL
// CSS-pixel blocks (area-averaged, alpha snapped to on/off for a clean sprite edge) and drawn back
// with image-rendering: pixelated, so a crest has the same 2px pixel grid as the frames around it,
// on every screen and in every dialog. Results are cached per source and size.
const PIXEL = 2;
const cache = new Map();
function pixelSource(img) {
  const w = img.offsetWidth,
    nw = img.naturalWidth,
    nh = img.naturalHeight;
  if (!w || !nw || !nh || w < 12) return null;
  const gw = Math.max(6, Math.round(w / PIXEL)),
    gh = Math.max(6, Math.round((gw * nh) / nw));
  if (gw >= nw) return null; // already at or below the pixel grid
  const key = img.currentSrc + "|" + gw + "x" + gh;
  if (cache.has(key)) return cache.get(key);
  const c = document.createElement("canvas");
  c.width = gw;
  c.height = gh;
  const g = c.getContext("2d", { willReadFrequently: true });
  g.imageSmoothingEnabled = true;
  g.imageSmoothingQuality = "high";
  g.drawImage(img, 0, 0, gw, gh);
  const px = g.getImageData(0, 0, gw, gh);
  for (let i = 3; i < px.data.length; i += 4) px.data[i] = px.data[i] >= 110 ? 255 : 0;
  g.putImageData(px, 0, 0);
  const url = c.toDataURL("image/png");
  cache.set(key, url);
  return url;
}
function pixelate(img) {
  if (!document.body.classList.contains("gd-pixel") || img.dataset.px || !img.complete || !img.naturalWidth) return;
  if (/^(data|blob):/.test(img.currentSrc) || img.closest("[data-no-pixelate]")) return;
  let url = null;
  try {
    url = pixelSource(img);
  } catch {
    img.dataset.px = "0"; // cross-origin image: leave it as is
    return;
  }
  if (!url) return;
  img.dataset.px = img.getAttribute("src") || "";
  img.src = url;
}
function pixelateAll(root = document) {
  for (const img of root.querySelectorAll?.("img:not([data-px])") || []) {
    if (img.complete) requestAnimationFrame(() => pixelate(img));
    else img.addEventListener("load", () => requestAnimationFrame(() => pixelate(img)), { once: true });
  }
}
function restoreAll() {
  for (const img of document.querySelectorAll("img[data-px]")) {
    if (img.dataset.px && img.dataset.px !== "0") img.setAttribute("src", img.dataset.px);
    delete img.dataset.px;
  }
}

document.body.classList.toggle("gd-pixel", pixelThemeOn());
if (typeof MutationObserver === "function") {
  new MutationObserver((records) => {
    if (!document.body.classList.contains("gd-pixel")) return;
    for (const r of records) for (const n of r.addedNodes) if (n.nodeType === 1) n.tagName === "IMG" ? pixelateAll(n.parentNode || document) : pixelateAll(n);
  }).observe(document.body, { childList: true, subtree: true });
  pixelateAll();
}
window.PixelTheme = { on: pixelThemeOn, set: setPixelTheme };
