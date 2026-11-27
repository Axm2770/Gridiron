// Regression tests for systems that used s.week as their clock. s.week stops at schedule.length
// after the last regular-season round and stays there through the playoffs and the offseason, so
// anything keyed or timed by it froze from the wild card round until the next season.
//   BUG-002: player meetings were refused for the rest of the playoffs and the whole offseason.
//   BUG-003: the user's injuries never healed in the playoffs, medical decisions were never
//            delegated, and IR stints could not end.
//   BUG-004: demoting a player to the practice squad and promoting him back freed his salary.
import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";
import * as S from "./dist/franchise/state.mjs";
import * as L from "./dist/franchise/lifecycle.mjs";
import * as W from "./dist/franchise/world.mjs";
import * as P from "./dist/franchise/personnel.mjs";
import * as DateBook from "./dist/franchise/calendar-core.mjs";
import { ensureMedical } from "./dist/franchise/medical.mjs";

const ctx = { console, Math, Date, setTimeout() {}, localStorage: { getItem: () => null, setItem() {} }, document: { getElementById: () => ({ innerHTML: "", style: {}, showModal() {}, close() {} }), querySelector: () => ({}), querySelectorAll: () => [] } };
ctx.window = ctx;
ctx.addEventListener = () => {};
vm.createContext(ctx);
vm.runInContext(fs.readFileSync("dist/game.js", "utf8"), ctx);
vm.runInContext(fs.readFileSync("dist/match.js", "utf8"), ctx);
globalThis.clubs = JSON.parse(vm.runInContext("JSON.stringify(clubs)", ctx));
function fresh(role = "HC") {
  const s = JSON.parse(vm.runInContext("JSON.stringify(fresh(12))", ctx));
  s.coach = { name: "Clock QA", style: "Balanced", calling: "Manual" };
  S.migrate(s);
  s.franchise.role = role;
  DateBook.ensureCalendar(s);
  return s;
}
const score = (s, g) => (g.a === s.team ? [24, 17] : g.b === s.team ? [17, 24] : [24, 17]);
const regularRound = (s) => L.finishRound(s, s.schedule[s.week].map((g) => ({ ...g, score: score(s, g) })));
const playoffRound = (s) => L.finishRound(s, s.playoffs.rounds.at(-1).map((g) => ({ ...g, score: score(s, g) })));
const toPlayoffs = (s) => {
  while (s.phase === "season") regularRound(s);
  return s;
};

/* Helpers: a regular-season key is unchanged; playoff rounds and offseason weeks get their own. */
{
  const s = fresh();
  s.week = 5;
  assert.equal(S.periodKey(s), `${s.year}:5`, "regular-season keys keep the old year:week form");
  assert.equal(S.seasonWeek(s), 5);
  toPlayoffs(s);
  const wildCard = S.periodKey(s);
  playoffRound(s);
  assert.notEqual(S.periodKey(s), wildCard, "each playoff round is its own period");
  assert.equal(S.seasonWeek(s), s.week + 1, "seasonWeek advances once per settled playoff round");
}

/* BUG-002: one meeting per player per period, through the playoffs and the offseason. */
{
  const s = toPlayoffs(fresh());
  const id = s.roster[0].id;
  W.meeting(s, id, "Support");
  assert.throws(() => W.meeting(s, id, "Support"), /Already met/, "a second meeting in the same round is still refused");
  playoffRound(s);
  assert.equal(s.phase, "playoffs");
  assert.doesNotThrow(() => W.meeting(s, id, "Support"), "the next playoff round allows a new meeting");
  while (s.phase === "playoffs") playoffRound(s);
  assert.doesNotThrow(() => W.meeting(s, id, "Support"), "the offseason allows a meeting");
  assert.throws(() => W.meeting(s, id, "Support"), /Already met/, "but only one per offseason week");
  const c = DateBook.ensureCalendar(s);
  DateBook.advanceDate(s, DateBook.addDays(c.date, 7));
  assert.doesNotThrow(() => W.meeting(s, id, "Support"), "a week later on the calendar he can be met again");
}

/* BUG-003: the user's injuries heal and medical decisions resolve during the playoffs. */
{
  const s = toPlayoffs(fresh());
  const hurt = s.roster.find((p) => !p.injury && p.status === "active" && !p.starter);
  hurt.injury = 3;
  playoffRound(s); // the medical department opens a case for him
  const m = ensureMedical(s);
  assert(m.cases[hurt.id], "a case was opened");
  const weeks = hurt.injury;
  playoffRound(s);
  assert.notEqual(m.cases[hurt.id].status, "decision", "an undecided case is delegated after a playoff round");
  assert(hurt.injury < weeks || hurt.injury === 0, `the injury heals in the playoffs (${weeks} → ${hurt.injury})`);
}
{
  // Injured reserve: the minimum absence counts playoff rounds.
  const s = fresh("GM");
  for (let i = 0; i < s.schedule.length - 3; i++) regularRound(s);
  const p = s.roster.find((x) => !x.starter && x.status === "active");
  p.injury = 1;
  P.movePlayer(s, p.id, "ir");
  toPlayoffs(s);
  p.injury = 0;
  assert.throws(() => P.movePlayer(s, p.id, "active"), /minimum IR absence/, "the stint has not ended at the wild card round");
  playoffRound(s);
  assert.doesNotThrow(() => P.movePlayer(s, p.id, "active"), "after another playoff round the IR stint is served");
}

/* BUG-004: practice-squad demotion and promotion leaves the cap where it was. */
{
  const s = fresh("GM");
  const year = S.financeYear(s);
  const p = s.roster
    .filter((x) => !x.starter && x.status === "active")
    .sort((a, b) => S.capHit(s.franchise.contracts[b.id], year) - S.capHit(s.franchise.contracts[a.id], year))[0];
  const c = s.franchise.contracts[p.id];
  c.guarantees = c.guarantees.map(() => 0);
  const live = S.capLedger(s).live,
    base = c.base[year - c.start],
    salary = p.salary;
  assert(base > 0.4 * S.MILLION, "the test player earns more than the practice-squad wage");
  P.movePlayer(s, p.id, "practice");
  assert(S.capLedger(s).live < live, "on the practice squad he costs the practice-squad wage");
  P.movePlayer(s, p.id, "active");
  assert.equal(c.base[year - c.start], base, "promotion restores his base salary");
  assert.equal(p.salary, salary);
  assert.equal(S.capLedger(s).live, live, "demote + promote frees no cap room");
  assert.equal(c.practiceBase, undefined);
  S.validate(s);
  // Saves from before the fix (no practiceBase) promote as before.
  P.movePlayer(s, p.id, "practice");
  delete c.practiceBase;
  assert.doesNotThrow(() => P.movePlayer(s, p.id, "active"));
}

console.log("league clock tests passed");
