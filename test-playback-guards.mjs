// BUG-018: `animating` stayed true when resolving a snap threw, so Snap, holidays and the match
// commit refused silently until playback was reset. The 2D snap (match.js) now clears it and
// reports the failure; the 3D snap (stadium.js) shares the same handler.
import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";

const toasts = [];
const el = () => ({ innerHTML: "", textContent: "", style: {}, classList: { add() {}, remove() {}, toggle() {} }, showModal() {}, close() {}, querySelector: () => null, querySelectorAll: () => [] });
const ctx = { console: { ...console, error() {} }, Math, Date, JSON, setTimeout: () => 0, clearTimeout() {}, localStorage: { getItem: () => null, setItem() {} }, document: { getElementById: el, querySelector: () => null, querySelectorAll: () => [] } };
ctx.window = ctx;
ctx.addEventListener = () => {};
vm.createContext(ctx);
vm.runInContext(fs.readFileSync("dist/game.js", "utf8"), ctx);
vm.runInContext(fs.readFileSync("dist/match.js", "utf8"), ctx);
vm.runInContext("render = () => {}; save = () => {};", ctx);
ctx.toastSpy = (m) => toasts.push(m);
vm.runInContext("toast = (m) => toastSpy(m);", ctx);

// A live game whose next snap throws inside the play resolver.
vm.runInContext("state.live = { a: 0, b: 1, plays: 3, finished: false, halftime: false }; animating = false; resolveSnap = () => { throw Error('resolver exploded'); };", ctx);
assert.doesNotThrow(() => vm.runInContext("snap()", ctx), "the failure is handled, not thrown into the click handler");
assert.equal(vm.runInContext("animating", ctx), false, "animating is cleared after a failed snap");
assert(toasts.some((m) => /could not be run/.test(m) && /resolver exploded/.test(m)), "the user is told the play failed");

// The next snap works once the resolver does.
vm.runInContext("let resolved = 0; resolveSnap = () => { resolved++; return { text: 'Run for 4' }; }; animatePlay = () => {};", ctx);
vm.runInContext("snap()", ctx);
assert.equal(vm.runInContext("resolved", ctx), 1, "Snap is not stuck");

// The 3D snap uses the same handler (stadium.js needs WebGL, so check its wiring in the source).
const stadium = fs.readFileSync("dist/stadium.js", "utf8");
const snap3d = stadium.slice(stadium.indexOf("snap=function(){"), stadium.indexOf("window.replay3D"));
assert(/try\{render\(\);[^]*last=resolveSnap\(\)[^]*\}catch\(e\)\{snapFailed\(e\);return\}/.test(snap3d), "the 3D snap resolves inside try/catch with snapFailed");
// BUG-016: the instant-replay timer is stored, cleared by finishMatchPlayback and by a new snap,
// and does not start while a simulation is running.
assert(/replayTimer=setTimeout\(/.test(stadium), "the replay timer handle is stored");
assert(/window\.finishMatchPlayback=function\(\)\{clearTimeout\(replayTimer\)/.test(stadium), "finishMatchPlayback cancels a pending replay");
assert(/window\.gridironBusy\?\.\(\)/.test(stadium), "the replay checks the simulation busy flag");

console.log("playback guard tests passed");
