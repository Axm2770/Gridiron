// Regression tests for systems that used s.week as their clock. s.week stops at schedule.length
// after the last regular-season round and stays there through the playoffs and the offseason, so
// anything keyed or timed by it froze from the wild card round until the next season.
//   BUG-002: player meetings were refused for the rest of the playoffs and the whole offseason.
//   BUG-003: the user's injuries never healed in the playoffs, medical decisions were never
//            delegated, and IR stints could not end.
//   BUG-004: demoting a player to the practice squad and promoting him back freed his salary.
//   BUG-005: reputation, social mood, the arrivals story cap, promises, bulletin-board quotes and
//            re-injury windows were keyed on s.week as well.
import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";
import * as S from "./dist/franchise/state.mjs";
import * as L from "./dist/franchise/lifecycle.mjs";
import * as W from "./dist/franchise/world.mjs";
import * as P from "./dist/franchise/personnel.mjs";
import * as DateBook from "./dist/franchise/calendar-core.mjs";
import { ensureMedical, processMedicalWeek } from "./dist/franchise/medical.mjs";
import { syncReputation } from "./dist/franchise/reputation.mjs";
import { ensureSocial, reactTo } from "./dist/franchise/social-engine.mjs";
import { reviewPromises } from "./dist/franchise/conversations.mjs";
import { callBoardMeeting, cooled, ensureExpectations } from "./dist/franchise/board-meetings.mjs";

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

/* BUG-005: seasonWeek keeps moving from the playoffs into the offseason (it used to drop back). */
{
  const s = toPlayoffs(fresh());
  const seen = [S.seasonWeek(s)];
  while (s.phase === "playoffs") {
    playoffRound(s);
    seen.push(S.seasonWeek(s));
  }
  for (let i = 0; i < 6; i++) {
    DateBook.advanceDate(s, DateBook.addDays(DateBook.ensureCalendar(s).date, 21));
    seen.push(S.seasonWeek(s));
  }
  for (let i = 1; i < seen.length; i++) assert(seen[i] > seen[i - 1], `seasonWeek is strictly increasing: ${seen.join(",")}`);
  const n = fresh();
  n.week = 9;
  assert.equal(S.phaseKey(n), `${n.year}:season:9`, "regular-season phase keys keep the old format");
}

/* BUG-005: reputation, social mood and the arrivals cap get a new period per playoff round and offseason week. */
{
  const s = toPlayoffs(fresh());
  const p = s.roster[0];
  const repKeys = new Set(),
    socialKeys = new Set(),
    arrivalKeys = new Set();
  const sample = () => {
    syncReputation(s);
    repKeys.add(p.reputation.lastKey);
    reactTo(s, `qa-clock:${repKeys.size}:${socialKeys.size}`, { kind: "Trade", headline: "Clock QA trade" });
    socialKeys.add(ensureSocial(s).history[0].key);
    arrivalKeys.add(s.franchise.arrivals?.weekly?.key);
  };
  sample();
  playoffRound(s);
  sample();
  while (s.phase === "playoffs") playoffRound(s);
  sample();
  DateBook.advanceDate(s, DateBook.addDays(DateBook.ensureCalendar(s).date, 7));
  sample();
  assert.equal(repKeys.size, 4, `reputation updates each period: ${[...repKeys]}`);
  assert.equal(socialKeys.size, 4, `social mood has its own key each period: ${[...socialKeys]}`);
  assert.equal(arrivalKeys.size, 4, `the arrivals story cap resets each period: ${[...arrivalKeys]}`);
}

/* BUG-005: promises made in the playoffs fall due in the playoffs, not at next season's first game. */
{
  const s = toPlayoffs(fresh());
  const [a, b] = s.roster.filter((x) => !x.starter && x.status === "active");
  const at = S.seasonWeek(s);
  s.franchise.cinema ??= { history: [], promises: [], active: null };
  s.franchise.cinema.promises = [
    { playerId: a.id, name: a.name, year: s.year, week: s.week, due: s.week + 1, dueAt: at + 1, type: "Role review", done: false },
    { playerId: b.id, name: b.name, year: s.year, week: s.week, due: s.week + 1, dueAt: at + 1, type: "Playing time", public: true, done: false },
  ];
  const [review, snaps] = s.franchise.cinema.promises;
  reviewPromises(s);
  assert(!review.dueNow && !snaps.dueNow, "not due in the round they were made");
  playoffRound(s);
  assert(review.dueNow && !review.done, "the review falls due the next playoff round");
  playoffRound(s);
  assert(snaps.done && /Broken/.test(snaps.outcome), `an unkept snaps promise is judged in the same postseason (${snaps.outcome})`);
  playoffRound(s);
  assert(review.done && review.outcome === "Review missed", "a missed review is judged in the same postseason");
  // Older promises without dueAt still use `due` (s.week units): the same in the regular season.
  const r = fresh();
  r.week = 4;
  r.franchise.cinema ??= { history: [], promises: [], active: null };
  r.franchise.cinema.promises = [{ playerId: a.id, name: a.name, year: r.year, week: 3, due: 4, type: "Role review", done: false }];
  assert.equal(S.promiseClock(r, r.franchise.cinema.promises[0]).due, true);
  assert.equal(S.promiseClock(r, { year: r.year, due: 5 }).due, false);
  assert.equal(S.promiseClock(r, { year: r.year - 1, due: 30 }).over, Infinity, "a promise from last season is overdue");
}

/* BUG-005: a re-injury window opened late last season does not carry into this season. */
{
  const s = fresh();
  s.week = 2;
  const p = s.roster.find((x) => x.status === "active" && !x.injury);
  const m = ensureMedical(s);
  const recurrences = (year) => {
    let n = 0;
    for (let i = 0; i < 400; i++) {
      p.injury = 0;
      m.cases[p.id] = { id: "c-" + i, playerId: p.id, type: "hamstring", label: "Hamstring strain", tier: "minor", part: "leg", trueWeeks: 3, status: "cleared", treatment: "rehab", opened: { year, week: 15, at: 15 }, reinjuryUntil: 19, reinjuryYear: year, aggravations: 0 };
      processMedicalWeek(s, `re:${year}:${i}`);
      if (p.injury > 0) n++;
    }
    p.injury = 0;
    delete m.cases[p.id];
    return n;
  };
  assert(recurrences(s.year) > 0, "inside this season's window a cleared injury can recur");
  assert.equal(recurrences(s.year - 1), 0, "last season's window has closed");
}

/* BUG-005: a bulletin-board quote from the wild card round does not carry through the postseason. */
{
  const s = toPlayoffs(fresh());
  s.franchise.bulletinBoard = { year: s.year, week: s.week, period: S.periodKey(s), bonus: 1 };
  const before = S.periodKey(s);
  playoffRound(s);
  assert.notEqual(S.periodKey(s), before, "the next playoff round is a new period, so the quote has expired");
}

/* BUG-005: a board meeting held in the wild card round cools down within the postseason/offseason. */
{
  const s = toPlayoffs(fresh());
  callBoardMeeting(s);
  const e = ensureExpectations(s);
  assert.equal(cooled(e, "board", s, 1), false, "not cooled in the same round");
  playoffRound(s);
  assert.equal(cooled(e, "board", s, 1), true, "one playoff round later a 1-round cooldown has passed");
  while (s.phase === "playoffs") playoffRound(s);
  for (let i = 0; i < 4; i++) DateBook.advanceDate(s, DateBook.addDays(DateBook.ensureCalendar(s).date, 7));
  assert.equal(cooled(e, "board", s, 4), true, "the 4-round board cooldown ends in the offseason, not next season");
  // Old entries (no `at`) still compare in s.week units during the regular season.
  const r = fresh();
  r.week = 6;
  const er = ensureExpectations(r);
  er.last.board = { year: r.year, week: 4 };
  assert.equal(cooled(er, "board", r, 4), false);
  r.week = 8;
  assert.equal(cooled(er, "board", r, 4), true);
}

console.log("league clock tests passed");
