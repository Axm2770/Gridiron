// BUG-019: the update banner's "Reload now" / "Restart now" called api.reload() straight away,
// leaving the last debounced autosave (450 ms) to a pagehide write that may not finish. It now
// waits for the career flush, and does not reload if the save fails.
import assert from "node:assert/strict";
import fs from "node:fs";

// A minimal DOM: one bar element whose buttons are found by data-act.
function fakeDom() {
  const listeners = {};
  const bar = {
    hidden: false,
    dataset: {},
    className: "",
    setAttribute() {},
    set innerHTML(html) {
      this._html = html;
      this.buttons = [...html.matchAll(/data-act="([^"]+)"/g)].map((m) => ({ act: m[1], disabled: false }));
      this.text = { textContent: "" };
    },
    get innerHTML() {
      return this._html;
    },
    querySelector: (sel) => (sel === ".gd-update-text" ? bar.text : null),
    querySelectorAll: () => bar.buttons || [],
    addEventListener: (type, fn) => (listeners[type] = fn),
  };
  globalThis.document = { createElement: () => bar, body: { append() {}, classList: { contains: () => false } } };
  globalThis.window = { addEventListener() {} };
  const click = (act) => listeners.click({ target: { closest: () => ({ dataset: { act } }) } });
  return { bar, click };
}
const { installUpdateBanner } = await import("./dist/ui/update-banner.mjs");
const api = (calls) => ({ status: () => ({ phase: "ready", kind: "content", latest: "9.9.9", message: "Update installed." }), onStatus() {}, reload: () => calls.push("reload"), download() {}, openRelease() {}, check() {} });
const tick = () => new Promise((r) => setTimeout(r, 0));

/* Reload waits for the save. */
{
  const { click } = fakeDom();
  const calls = [];
  let release;
  installUpdateBanner(api(calls), { save: () => new Promise((r) => (release = () => (calls.push("saved"), r()))) });
  click("reload");
  click("reload"); // a double-click does not start a second save or reload
  await tick();
  assert.deepEqual(calls, [], "nothing reloads while the save is in flight");
  release();
  await tick();
  assert.deepEqual(calls, ["saved", "reload"], "the save completes before the reload");
}

/* A failed save keeps the game open and says so. */
{
  const { bar, click } = fakeDom();
  const calls = [];
  installUpdateBanner(api(calls), { save: async () => { throw Error("disk full"); } });
  click("reload");
  await tick();
  await tick();
  assert.deepEqual(calls, [], "no reload after a failed save");
  assert(/couldn't be saved \(disk full\)/.test(bar.text.textContent));
}

/* bootstrap wires the career flush into the banner. */
assert(/installUpdateBanner\(updates, \{ save: saveActiveCareer \}\)/.test(fs.readFileSync("dist/bootstrap.mjs", "utf8")));

console.log("update banner save tests passed");
