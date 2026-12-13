// BUG-006: round settlement must be atomic. settleRound (commitMatch, the legacy holiday and the
// calendar) used to add the worker's stats, change morale, clear the finished live game and run
// finishRound directly on the global state, so a throw half-way left a half-settled round that
// the next save() persisted. commitRound (matchday-sim.mjs) now settles a clone.
import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";
import * as S from "./dist/franchise/state.mjs";
import * as L from "./dist/franchise/lifecycle.mjs";
import * as DateBook from "./dist/franchise/calendar-core.mjs";
import { commitRound } from "./dist/franchise/matchday-sim.mjs";

const ctx = { console, Math, Date, setTimeout() {}, localStorage: { getItem: () => null, setItem() {} }, document: { getElementById: () => ({ innerHTML: "", style: {}, showModal() {}, close() {} }), querySelector: () => ({}), querySelectorAll: () => [] } };
ctx.window = ctx;
ctx.addEventListener = () => {};
vm.createContext(ctx);
vm.runInContext(fs.readFileSync("dist/game.js", "utf8"), ctx);
vm.runInContext(fs.readFileSync("dist/match.js", "utf8"), ctx);
globalThis.clubs = JSON.parse(vm.runInContext("JSON.stringify(clubs)", ctx));
function fresh() {
  const s = JSON.parse(vm.runInContext("JSON.stringify(fresh(12))", ctx));
  s.coach = { name: "Settlement QA", style: "Balanced", calling: "Manual" };
  S.migrate(s);
  DateBook.ensureCalendar(s);
  return s;
}
// A round as settleRound builds it: the user's finished live game plus worker results with stats.
function round(s) {
  const games = s.schedule[s.week];
  const ours = games.find((g) => g.a === s.team || g.b === s.team);
  const live = { a: ours.a, b: ours.b, score: [27, 20], finished: true, plays: [] };
  s.live = live;
  const qb = S.roster(s, games.find((g) => g !== ours).a).find((p) => p.pos === "QB");
  const simulated = games
    .filter((g) => g !== ours)
    .map((g, i) => ({ a: g.a, b: g.b, score: [24, 10 + i], stats: i ? [] : [{ team: g.a, id: qb.id, passYds: 250 }], decisions: [] }));
  return { live, qb, results: [{ a: ours.a, b: ours.b, score: [...live.score], match: live, stats: [] }, ...simulated], simulated };
}

/* A successful settlement returns the settled clone and leaves the input alone. */
{
  const s = fresh();
  const { live, qb, results, simulated } = round(s);
  const before = JSON.stringify(s);
  const { state: next, ours } = commitRound(s, results, simulated, { live });
  assert.equal(JSON.stringify(s), before, "the caller's state is not mutated");
  assert.equal(next.week, 1, "the round advanced");
  assert.equal(next.live, null, "the finished live game is filed");
  assert.deepEqual(ours.score, [27, 20]);
  assert.equal(S.roster(next, qb.team ?? results[1].a).find((p) => p.id === qb.id).stats[next.year].passYds, 250, "worker stats are added once");
  assert(next.schedule[0].every((g) => g.score), "every fixture of the round has a score");
}

/* A throw inside finishRound leaves everything as it was before the click. */
{
  const s = fresh();
  const { live, results, simulated } = round(s);
  // Corrupt data that makes reviewPromises (late in finishRound, after standings and matchups) throw.
  s.franchise.cinema = { history: [], promises: 5, active: null };
  const before = JSON.stringify(s);
  assert.throws(() => commitRound(s, results, simulated, { live }), TypeError);
  assert.equal(JSON.stringify(s), before, "no stats, standings, morale or log entries were applied");
  assert.equal(s.live, live, "the finished live game is still there to commit again");
  assert.equal(s.week, 0);
  // What the in-place path used to do with the same failure: a half-settled round.
  const half = structuredClone(s);
  assert.throws(() => L.finishRound(half, results));
  assert(half.teams.some((t) => t.w + t.l > 0), "(the old in-place settlement had already written standings)");
  // After repairing the data the same round settles normally, exactly once.
  s.franchise.cinema.promises = [];
  const { state: next } = commitRound(s, results, simulated, { live });
  assert.equal(next.teams.reduce((n, t) => n + t.w + t.l, 0), results.length * 2, "each game counted once");
}

/* The UI paths all settle through commitRound and swap the state only afterwards. */
{
  const ui = fs.readFileSync("dist/franchise/ui.mjs", "utf8");
  const body = ui.slice(ui.indexOf("async function settleRound"), ui.indexOf("F.stopHoliday ="));
  assert(/commitRound\(state, results, simulated, \{ live \}\)/.test(body) && /state = settled\.state;\s*save\(\);/.test(body), "settleRound commits a clone, then saves");
  assert(!/L\.finishRound\(state/.test(ui), "nothing in ui.mjs settles the global state in place");
}

console.log("round settlement tests passed");
