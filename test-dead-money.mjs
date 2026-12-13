// BUG-007 / BUG-008: one dead-money rule and one trade cap rule.
//   BUG-007: expiry, retirement, void-year, CPU-release and draft-room paths used
//            max(0, start + prorate - year) * round(bonus / prorate), dropping restructure bonuses
//            and guarantees, so they disagreed with contracts.cut().
//   BUG-008: the trade preview (capDelta) counted the incoming player's full cap hit, but
//            executeTrade moves the contract without its bonus, so the preview overstated the cost.
import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";
import * as S from "./dist/franchise/state.mjs";
import * as C from "./dist/franchise/contracts.mjs";
import { releaseSavings } from "./dist/franchise/blockers.mjs";
import { deadIfReleased } from "./dist/franchise/cap-sheet.mjs";
import { capDelta, executeTrade } from "./dist/franchise/market.mjs";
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
  s.coach = { name: "Dead money QA" };
  S.migrate(s);
  s.franchise.role = "Owner";
  ensureCalendar(s);
  return s;
};
const deadBooked = (s, team, id) => s.franchise.dead.filter((d) => d.team === team && d.playerId === id).reduce((n, d) => n + d.amount, 0);
// A contract with an odd signing bonus, void years and a restructure: every term the old formula lost.
function shape(s, c) {
  const year = S.financeYear(s);
  Object.assign(c, { start: year, years: 3, voidYears: 2, prorate: 5, bonus: 7 * S.MILLION + 3 });
  c.base = [4 * S.MILLION, 4 * S.MILLION, 4 * S.MILLION];
  c.roster = [0, 0, 0];
  c.workout = [0, 0, 0];
  c.guarantees = [2 * S.MILLION, 1 * S.MILLION, 0];
  c.restructureBonuses = [{ amount: 1.5 * S.MILLION + 1, year, term: 4 }];
  c.ended = false;
  return c;
}

/* BUG-007: cut(), the release blockers, the cap sheet and acceleratedDead agree to the cent. */
{
  const s = fresh();
  const p = s.roster.find((x) => s.franchise.contracts[x.id]);
  const c = shape(s, s.franchise.contracts[p.id]);
  const year = S.financeYear(s);
  const expected = S.acceleratedDead(c, year);
  // The old formula on the same contract (signing bonus only, rounded per year, no guarantees).
  const old = Math.max(0, c.start + c.prorate - year) * Math.round(c.bonus / c.prorate);
  assert(expected > old, `the shared rule counts restructures and guarantees (${expected} vs ${old})`);
  assert.equal(deadIfReleased(c, year), expected, "cap sheet");
  assert.equal(releaseSavings(s, c), S.capHit(c, year) - expected, "release savings");
  const roomBefore = S.capLedger(s).room;
  C.cut(s, p.id);
  assert.equal(deadBooked(s, s.team, p.id), expected, "cut() books the shared amount");
  assert.equal(S.capLedger(s).room, roomBefore + S.capHit({ ...c, ended: false }, year) - expected);
}

/* BUG-007: a CPU roster move books the same dead money as a user release of the same contract. */
{
  const s = fresh();
  const team = (s.team + 1) % 32;
  const club = s.franchise.clubs[team];
  const p = club.players.find((x) => s.franchise.contracts[x.id]);
  const c = shape(s, s.franchise.contracts[p.id]);
  const expected = S.acceleratedDead(c, S.financeYear(s));
  // Overfill the roster so upkeep must release someone, and make him the obvious cut.
  while (club.players.filter((x) => !x.status || x.status === "active").length < 60) club.players.push({ ...structuredClone(p), id: `${p.id}-pad-${club.players.length}`, ovr: 80 });
  // A full practice squad, so the surplus is released rather than demoted.
  for (let i = club.players.filter((x) => x.status === "practice").length; i < 16; i++) club.players.push({ ...structuredClone(p), id: `${p.id}-ps-${i}`, status: "practice" });
  p.ovr = 30;
  p.pot = 30;
  p.age = 34;
  cpuRosterUpkeep(s);
  assert(!club.players.some((x) => x.id === p.id), "the weakest surplus player is released");
  assert.equal(deadBooked(s, team, p.id), expected, "CPU release uses the shared rule");
}

/* BUG-007: expiry with void years and a restructure accelerates every remaining charge. */
{
  const s = fresh();
  const c = shape(s, s.franchise.contracts[s.roster[0].id]);
  const after = c.start + c.years; // first void year
  const remaining = S.acceleratedDead(c, after);
  // Remaining: signing-bonus years 3 and 4 of 5 plus restructure year 3 of 4; no guarantees left.
  assert.equal(remaining, S.bonusCharge(c.bonus, 5, 3) + S.bonusCharge(c.bonus, 5, 4) + S.bonusCharge(c.restructureBonuses[0].amount, 4, 3));
  assert.equal(S.acceleratedDead(c, after, { guarantees: false }), remaining, "nothing guaranteed is left after the last real year");
}

/* BUG-008: the trade preview equals the cap change the trade actually makes, for both clubs. */
{
  let checked = 0;
  for (let k = 1; k <= 6; k++) {
    const s = fresh();
    const partner = (s.team + k) % 32;
    const mine = s.roster.filter((x) => s.franchise.contracts[x.id] && x.ovr < 75).sort((a, b) => b.ovr - a.ovr)[0];
    const theirs = S.roster(s, partner).filter((x) => s.franchise.contracts[x.id] && x.ovr < 72).sort((a, b) => a.ovr - b.ovr)[0];
    if (!mine || !theirs) continue;
    // Give both contracts a bonus with proration this year so the old preview would differ.
    for (const c of [s.franchise.contracts[mine.id], s.franchise.contracts[theirs.id]]) {
      c.bonus = 2 * S.MILLION + 7;
      c.prorate = Math.max(2, Math.min(5, c.years + (c.voidYears || 0)));
      c.start = S.financeYear(s);
      c.restructureBonuses = [];
    }
    const deal = { partner, give: [mine.id], get: [theirs.id] };
    const incoming = s.franchise.contracts[theirs.id],
      year = S.financeYear(s);
    const oldPreview = S.capHit(incoming, year) - S.capHit(s.franchise.contracts[mine.id], year) + S.remainingProration(s.franchise.contracts[mine.id], year);
    const preview = { us: capDelta(s, s.team, [{ kind: "player", id: theirs.id }], [{ kind: "player", id: mine.id }]), them: capDelta(s, partner, [{ kind: "player", id: mine.id }], [{ kind: "player", id: theirs.id }]) };
    assert(preview.us < oldPreview, "the old preview overstated the incoming cap hit");
    const before = { us: S.capLedger(s).used, them: S.capLedger(s, partner).used };
    // Execute regardless of the AI's opinion: the cap arithmetic is what is under test.
    s.franchise.market ??= {};
    try {
      executeTrade(s, deal, { aiOffer: true });
    } catch (e) {
      if (/cap|roster|window|deadline|live/i.test(e.message)) continue;
      throw e;
    }
    assert.equal(S.capLedger(s).used - before.us, preview.us, `our cap change matches the preview (partner ${partner})`);
    assert.equal(S.capLedger(s, partner).used - before.them, preview.them, `their cap change matches the preview (partner ${partner})`);
    checked++;
  }
  assert(checked >= 2, `at least two trades executed and compared (${checked})`);
}

console.log("dead money tests passed");
