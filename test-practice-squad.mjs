// BUG-010: the practice-squad wage was applied only by movePlayer. trimRoster, the user's
// front-office upkeep, CPU roster upkeep and CPU camp cuts only flipped `status`, so a demoted
// player kept his full salary on the cap. All of them now use state.toPracticeSquad /
// fromPracticeSquad. Also: promotion used a hard-coded 53-man limit where compliance allows 90 in
// the offseason.
import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";
import * as S from "./dist/franchise/state.mjs";
import * as P from "./dist/franchise/personnel.mjs";
import { cpuRosterUpkeep } from "./dist/franchise/world.mjs";
import { ensureCalendar } from "./dist/franchise/calendar-core.mjs";

const ctx = { console, Math, Date, setTimeout() {}, localStorage: { getItem: () => null, setItem() {} }, document: { getElementById: () => ({ innerHTML: "", style: {} }), querySelectorAll: () => [], querySelector: () => ({}) } };
ctx.window = ctx;
ctx.addEventListener = () => {};
vm.createContext(ctx);
vm.runInContext(fs.readFileSync("dist/game.js", "utf8"), ctx);
vm.runInContext(fs.readFileSync("dist/match.js", "utf8"), ctx);
globalThis.clubs = JSON.parse(vm.runInContext("JSON.stringify(clubs)", ctx));
const fresh = () => {
  const s = JSON.parse(vm.runInContext("JSON.stringify(fresh())", ctx));
  s.coach = { name: "Practice squad QA" };
  S.migrate(s);
  s.franchise.role = "Owner";
  ensureCalendar(s);
  return s;
};
const hit = (s, p) => S.capHit(s.franchise.contracts[p.id], S.financeYear(s));
const slot = (s, p) => S.financeYear(s) - s.franchise.contracts[p.id].start;
// Give a player a salary well above the wage and no guarantee, so the wage is visible.
const priced = (s, p) => {
  const c = s.franchise.contracts[p.id];
  c.base[slot(s, p)] = 3 * S.MILLION;
  c.guarantees[slot(s, p)] = 0;
  return c;
};

/* trimRoster charges the wage, and a promotion the same league year restores the salary. */
{
  const s = fresh();
  // Over 53 active: sign three depth players straight onto the active roster.
  for (let i = 0; i < 3; i++) {
    const p = { ...structuredClone(s.roster.at(-1)), id: `ps-extra-${i}`, ovr: 40, starter: false, status: "active" };
    s.roster.push(p);
    s.franchise.contracts[p.id] = S.basicContract(p, s.team, S.financeYear(s));
  }
  const plan = P.trimPlan(s);
  assert(plan.practice.length > 0, "the trim sends someone to the practice squad");
  const p = plan.practice[0];
  priced(s, p);
  const full = hit(s, p);
  P.trimRoster(s);
  assert.equal(p.status, "practice");
  assert.equal(s.franchise.contracts[p.id].base[slot(s, p)], S.PRACTICE_WAGE, "trimRoster books the practice-squad wage");
  assert.equal(full - hit(s, p), 3 * S.MILLION - S.PRACTICE_WAGE, "the cap hit drops by the replaced base");
  // Make room and promote him: the salary comes back (no demote/promote cap exploit, BUG-004).
  const spare = s.roster.find((q) => q.status === "active" && !q.starter && q.id !== p.id);
  s.roster = s.roster.filter((q) => q !== spare);
  P.movePlayer(s, p.id, "active");
  assert.equal(hit(s, p), full, "promotion restores the full cap hit");
}

/* CPU roster upkeep charges the wage too. */
{
  const s = fresh();
  const team = (s.team + 1) % 32,
    club = s.franchise.clubs[team];
  for (const p of club.players.filter((p) => p.status === "practice")) p.status = "active";
  for (let i = 0; i < 4; i++) {
    const p = { ...structuredClone(club.players.at(-1)), id: `cpu-extra-${i}`, ovr: 40, starter: false, status: "active", injury: 0 };
    club.players.push(p);
    s.franchise.contracts[p.id] = S.basicContract({ ...p, salary: 2 }, team, S.financeYear(s));
  }
  const before = club.players.filter((p) => p.status === "active").map((p) => ({ p, base: s.franchise.contracts[p.id]?.base[slot(s, p)] }));
  cpuRosterUpkeep(s);
  const demoted = before.filter(({ p }) => p.status === "practice" && s.franchise.contracts[p.id]);
  assert(demoted.length > 0, "upkeep demoted someone");
  for (const { p, base } of demoted) {
    const c = s.franchise.contracts[p.id];
    assert.equal(c.base[slot(s, p)], Math.min(base, Math.max(S.PRACTICE_WAGE, c.guarantees[slot(s, p)] || 0)), `${p.name}: wage booked by CPU upkeep`);
    assert.equal(c.practiceBase.base, base, "the replaced base is remembered");
  }
}

/* The wage never drops below this year's guarantee, and never raises a lower salary. */
{
  const s = fresh();
  const [a, b] = s.roster.filter((p) => s.franchise.contracts[p.id] && !p.starter);
  const ca = priced(s, a);
  ca.guarantees[slot(s, a)] = 1 * S.MILLION;
  S.toPracticeSquad(s, a);
  assert.equal(ca.base[slot(s, a)], 1 * S.MILLION, "guaranteed salary stays on the books");
  const cb = s.franchise.contracts[b.id];
  cb.base[slot(s, b)] = 0.3 * S.MILLION;
  cb.guarantees[slot(s, b)] = 0;
  S.toPracticeSquad(s, b);
  assert.equal(cb.base[slot(s, b)], 0.3 * S.MILLION, "a salary below the wage is not raised");
  // Idempotent: demoting twice keeps the original base to restore.
  S.toPracticeSquad(s, a);
  S.fromPracticeSquad(s, a);
  assert.equal(ca.base[slot(s, a)], 3 * S.MILLION);
}

/* Promotion uses the compliance roster limit: 90 in the offseason. */
{
  const s = fresh();
  s.phase = "offseason";
  const p = s.roster.find((q) => s.franchise.contracts[q.id] && !q.starter);
  priced(s, p);
  P.movePlayer(s, p.id, "practice");
  const x = { ...structuredClone(s.roster.at(-1)), id: "ps-offseason", starter: false, status: "active" };
  s.roster.push(x);
  assert.equal(s.roster.filter((q) => q.status === "active").length, 53);
  assert.doesNotThrow(() => P.movePlayer(s, p.id, "active"), "54th active player is fine in the offseason");
}

console.log("practice squad tests passed");
