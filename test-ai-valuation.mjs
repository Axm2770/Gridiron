// Franchise AI valuation consistency: BUG-009 (the quick trade and the trade desk use one value
// model and one set of windows), BUG-011 (one position age curve for development and the market)
// and BUG-012 (upcoming picks are priced from the real draft order once the playoffs are over).
import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";
import * as S from "./dist/franchise/state.mjs";
import * as C from "./dist/franchise/contracts.mjs";
import { draftOrder } from "./dist/franchise/personnel.mjs";
import { evaluateTrade, tradeBlockers, projectedSlot, ensurePickLedger, ownedPicks, upcomingDraftYear } from "./dist/franchise/market.mjs";
import { PEAK_AGE, yearsPastPeak } from "./dist/franchise/market-profile.mjs";
import { PEAK_AGES, MARKET_PEAK_OFFSET } from "./dist/franchise/age-curve.mjs";
import { ageCurve } from "./dist/franchise/development-ui.mjs";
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
  s.coach = { name: "QA" };
  S.migrate(s);
  s.franchise.role = "Owner";
  ensureCalendar(s);
  return s;
};
const active = (s, t) => S.roster(s, t).filter((p) => (!p.status || p.status === "active") && !s.franchise.contracts[p.id]?.noTrade);

/* BUG-009: the quick trade decides exactly as the trade desk does. */
{
  let agreed = 0,
    refused = 0;
  for (let k = 0; k < 24; k++) {
    const s = fresh(),
      partner = (s.team + 1 + (k % 31)) % 32,
      mine = active(s, s.team).sort((a, b) => b.ovr - a.ovr)[k % 12],
      theirs = active(s, partner).sort((a, b) => b.ovr - a.ovr)[(k * 5) % 14],
      proposal = { partner, give: [mine.id], get: [theirs.id] },
      verdict = evaluateTrade(structuredClone(s), proposal);
    if (verdict.blockers.length) {
      assert.throws(() => C.trade(s, mine.id, partner, theirs.id), "a blocked desk trade is blocked in the quick trade");
      continue;
    }
    const result = C.trade(s, mine.id, partner, theirs.id);
    assert.equal(result, verdict.accept, `quick trade ${mine.name} for ${theirs.name} agrees with the desk`);
    if (result) {
      agreed++;
      assert(s.roster.some((p) => p.id === theirs.id) && S.roster(s, partner).some((p) => p.id === mine.id), "players moved");
    } else refused++;
  }
  assert(agreed > 0 && refused > 0, `both outcomes exercised (${agreed} agreed, ${refused} refused)`);
  // Windows: the desk's rules apply. A live draft closes trading; Tampering does not.
  const s = fresh(),
    partner = (s.team + 1) % 32,
    a = active(s, s.team)[20],
    b = active(s, partner)[20];
  s.live = { finished: false };
  assert.throws(() => C.trade(s, a.id, partner, b.id), /Trading is closed|live/i);
  s.live = null;
  assert.equal(
    tradeBlockers(s, { partner, give: [a.id], get: [b.id] }).length === 0,
    (() => {
      try {
        C.trade(structuredClone(s), a.id, partner, b.id);
        return true;
      } catch {
        return false;
      }
    })(),
    "the quick trade opens and closes with the desk's windows",
  );
}

/* BUG-011: one age curve. The market discounts a player from the first season after his growth
   stops; the development board uses the same peak. */
for (const [pos, peak] of Object.entries(PEAK_AGES)) {
  assert.equal(PEAK_AGE[pos], peak + MARKET_PEAK_OFFSET, `${pos} market peak follows development`);
  assert.equal(ageCurve({ pos, age: peak }).peak, peak, `${pos} development board peak`);
  assert.equal(yearsPastPeak({ pos, age: peak + MARKET_PEAK_OFFSET + 1 }), 1);
}
assert.equal(yearsPastPeak({ pos: "QB", age: 31 }), 1, "a 31-year-old QB is two seasons past his growth and discounted");
assert.equal(yearsPastPeak({ pos: "CB", age: 28 }), 1, "a 28-year-old corner (peak 26) is now discounted too");

/* BUG-012: after the playoffs, upcoming picks are priced at their real draft slot. */
{
  const s = fresh();
  ensurePickLedger(s);
  // A season in the books: the champion has the best record but the clubs it beat went out earlier.
  for (let t = 0; t < 32; t++) Object.assign(s.teams[t], { w: 4 + (t % 10), l: 13 - (t % 10), pf: 300, pa: 300 });
  const champ = 9, // 13-4
    runnerUp = 19; // 13-4 too
  s.playoffs = { rounds: [[{ a: champ, b: 8, score: [30, 10] }, { a: runnerUp, b: 18, score: [24, 20] }], [{ a: champ, b: runnerUp, score: [27, 24] }]] };
  s.phase = "offseason";
  assert.equal(upcomingDraftYear(s), s.year + 1);
  const order = draftOrder(s),
    pickOf = (t) => ownedPicks(s, t).find((p) => p.round === 1 && p.year === upcomingDraftYear(s));
  assert.equal(order.at(-1), champ, "the champion drafts last");
  assert.equal(projectedSlot(s, pickOf(champ)), 32, "the champion's pick is valued at 32");
  assert.equal(projectedSlot(s, pickOf(runnerUp)), 31, "the runner-up's at 31");
  assert.equal(projectedSlot(s, pickOf(order[0])), 1);
  // A 13-4 club that missed the playoffs drafts ahead of the playoff exits.
  const missed = [...Array(32).keys()].find((t) => s.teams[t].w === 13 && ![champ, runnerUp, 8, 18].includes(t));
  assert(projectedSlot(s, pickOf(missed)) < projectedSlot(s, pickOf(8)), "non-playoff clubs pick before playoff exits");
  // In the season the W-L estimate stands in.
  s.phase = "season";
  assert(projectedSlot(s, pickOf(champ)) > 24 && projectedSlot(s, pickOf(champ)) <= 32);
}
console.log("PASS: quick trade uses the trade desk's value model and windows (BUG-009); one age curve for development and market (BUG-011); picks priced from the real draft order after the playoffs (BUG-012).");
