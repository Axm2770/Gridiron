import {
  ensureCareerSystems,
  validateCareerSystems,
} from "./career-systems.mjs";
import { ensureRecordBook } from "./records.mjs";
import { repairLiveCall, repairLiveFatigue } from "./play-calling.mjs";
import { newgenIdentity } from "./newgens.mjs";
import { random, clamp } from "../engine/random.mjs";
export const MILLION = 100000000;
export const ROLES = {
  Owner: ["finance", "roster", "coach", "stadium", "league", "media", "scout"],
  GM: ["finance", "roster", "scout", "media"],
  // The head coach runs the whole football operation (no delegation): tactics, training, the
  // roster, contracts and the draft. Stadium projects and league votes stay with the owner.
  HC: ["coach", "media", "roster", "finance", "scout"],
  OC: ["offense", "media"],
  DC: ["defense", "media"],
};
export const ROLE_TITLES = { Owner: "owner", GM: "general manager", HC: "head coach", OC: "offensive coordinator", DC: "defensive coordinator" };
export const POS = [
  "QB",
  "RB",
  "WR",
  "WR",
  "TE",
  "OL",
  "OL",
  "OL",
  "OL",
  "OL",
  "DL",
  "DL",
  "DL",
  "LB",
  "LB",
  "LB",
  "CB",
  "CB",
  "S",
  "S",
  "K",
  "P",
];
// Callers pass consecutive seeds (year * 967 + i). The engine's LCG maps consecutive seeds to
// almost the same first outputs, so every draft class was ~uniform (all 260 prospects within 3 OVR)
// and alternated between weak and strong classes. Scramble the seed first (murmur3 finaliser).
export const mixSeed = (n) => {
  let h = (n >>> 0) ^ 0x9e3779b9;
  h = Math.imul(h ^ (h >>> 16), 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
  return (h ^ (h >>> 16)) >>> 0;
};
export function makePlayer(id, position, seed, rookie = false) {
  let rng = random(mixSeed(seed)),
    r = (a, b) => Math.floor(a + rng() * (b - a + 1)),
    // Draft prospects enter below the veteran range (top picks ~70–78), as in the NFL; a 58–84
    // rookie range made first-rounders instant stars and inflated the league every season.
    ovr = rookie ? r(52, 78) : r(58, 84);
  return {
    id,
    ...newgenIdentity(id, seed, rookie, position),
    pos: position,
    age: rookie ? r(21, 23) : r(23, 32),
    ovr,
    pot: Math.min(99, ovr + r(3, 15)),
    salary: rookie ? 1 : r(9, 19) / 10,
    starter: false,
    injury: 0,
    fitness: 100,
    status: "active",
    morale: r(60, 85),
    persona: {
      money: rng(),
      loyalty: rng(),
      ambition: rng(),
      leadership: rng(),
    },
    wear: { knee: 0, ankle: 0, shoulder: 0, back: 0 },
    stats: {},
  };
}
export function basicContract(p, team, year) {
  let salary = Math.round(p.salary * MILLION),
    bonus = Math.round(salary * 0.6);
  return {
    id: "contract-" + p.id,
    playerId: p.id,
    team,
    start: year,
    years: 3,
    bonus,
    prorate: 3,
    base: [0, 1, 2].map(() => Math.round(salary * 0.8)),
    roster: [0, 0, 0],
    workout: [0, 0, 0],
    guarantees: [Math.round(salary * 0.2), 0, 0],
    incentives: [],
    voidYears: 0,
    noTrade: false,
    transactions: [],
    ended: false,
  };
}
export function migrate(s) {
  if (s.franchise?.version === 1) {
    ensureCareerSystems(s);
    ensureRecordBook(s);
    // 0.28 saves could keep a punt or field goal selected, which repeated on every snap.
    if (s.live) repairLiveCall(s.live);
    if (!s.live || s.live.finished) repairLiveFatigue(s);
    return s;
  }
  let f = {
    version: 1,
    role: "Owner",
    career: {
      origin: "Former Player",
      archetype: "Development Wizard",
      xp: 0,
      skills: { offense: 0, defense: 0, development: 0, cap: 0 },
      reputation: 50,
    },
    clubs: [],
    contracts: {},
    dead: [],
    market: { day: 3, phase: "Open", offers: [], losses: [], gains: [] },
    draft: null,
    waivers: [],
    claims: [],
    reports: {},
    visits: [],
    scoutPoints: 10,
    board: [],
    events: [],
    archive: [],
    awards: [],
    hall: [],
    records: {},
    history: [],
    rules: {
      cap: 255 * MILLION,
      rollover: true,
      active: 53,
      preseason: 90,
      practice: 16,
      elevations: 2,
      protected: 4,
      irWeeks: 4,
      regularGames: 17,
      seasonWeeks: 18,
      overtime: "Sudden death (simulation)",
      compMax: 4,
    },
    rollover: {},
    directives: {
      protectQB: false,
      feedRB: false,
      rookies: false,
      halftime: true,
    },
    preparation: { intensity: 50, familiarity: 50 },
    repairs: { liveFatigue: true },
    calendar: { day: 200, stage: "Regular season", leagueYear: s.year },
    taxRate: Array.from({ length: 32 }, (_, i) => (i % 5) * 0.015),
    debug: false,
  };
  for (let t = 0; t < 32; t++) {
    let players =
      t === s.team
        ? s.roster
        : Array.from({ length: 53 }, (_, i) =>
            makePlayer(
              `club-${t}-${i}`,
              POS[i % POS.length],
              s.year * 919 + t * 131 + i,
            ),
          );
    if (t === s.team) {
      while (players.length < 53) {
        let i = players.length;
        players.push(
          makePlayer(
            `depth-${s.year}-${t}-${i}`,
            POS[i % POS.length],
            s.year * 71 + i,
          ),
        );
      }
    }
    for (let p of players) {
      p.status ??= "active";
      p.morale ??= 75;
      p.persona ??= {
        money: 0.5,
        loyalty: 0.5,
        ambition: 0.5,
        leadership: 0.5,
      };
      p.wear ??= { knee: 0, ankle: 0, shoulder: 0, back: 0 };
      p.stats ??= {};
      f.contracts[p.id] = basicContract(p, t, s.year);
    }
    f.clubs.push({
      id: t,
      players: t === s.team ? [] : players,
      owner: {
        name: "Ownership Group " + (t + 1),
        trait: ["Patient Rebuilder", "Win-Now", "Penny-Pincher", "Meddler"][
          t % 4
        ],
        age: 45 + t,
        patience: 70,
      },
      cash: 650 * MILLION,
      fanApproval: 65,
      attendance: 0.8,
      staff: [
        {
          id: `hc-${t}`,
          name: [
            "Daniel Hayes",
            "Morgan Reed",
            "Taylor Grant",
            "Cameron Brooks",
          ][t % 4],
          role: "HC",
          rating: 70 + (t % 20),
          salary: 5 * MILLION,
          scheme: "Balanced",
          years: 3,
          compEligible: false,
        },
      ],
      stadium: {
        name: "Home Field",
        city: "Home market",
        condition: 75,
        capacity: 65000,
        ticket: 110,
        concessions: 25,
        luxury: 40 * MILLION,
        medical: 1,
        training: 1,
        projects: [],
        relocation: null,
      },
      rebrand: null,
    });
  }
  s.franchise = f;
  for (let p of s.agents) {
    p.status = "free";
    p.stats ??= {};
    p.wear ??= { knee: 0, ankle: 0, shoulder: 0, back: 0 };
    p.fitness ??= 100;
    p.persona ??= { money: 0.5, loyalty: 0.5, ambition: 0.5 };
    p.morale ??= 70;
  }
  ensureCareerSystems(s);
  ensureRecordBook(s);
  return s;
}
export function roster(s, team = s.team) {
  return team === s.team ? s.roster : s.franchise.clubs[team].players;
}
export function active(s, team = s.team) {
  return roster(s, team).filter(
    (p) => p.status === "active" || p.status === "elevated",
  );
}
// A small, serialisable player snapshot for message cards (survives trades and retirements).
export const playerSnap = (p) => (p ? { id: p.id, name: p.name, pos: p.realPosition || p.pos, ovr: p.ovr, age: p.age } : null);
const capM = (n) => `${(Number(n || 0) / 1e6).toFixed(1)}M`;
export const capMillions = capM;
// `data` (optional) is structured detail the inbox renders as a card (ui/message-cards.mjs).
export function log(s, title, body, kind = "club", data = null) {
  s.franchise.events.unshift({
    id: `event-${s.year}-${s.week}-${(s.franchise.eventSerial = (s.franchise.eventSerial || s.franchise.events.length || 0) + 1)}`,
    year: s.year,
    week: s.week,
    title,
    body,
    kind,
    ...(data ? { data } : {}),
  });
  s.franchise.events = s.franchise.events.slice(0, 250);
}
export function allowed(s, area) {
  return s.franchise.debug || ROLES[s.franchise.role]?.includes(area);
}
export function requireRole(s, area) {
  if (!allowed(s, area))
    throw Error(
      `As ${ROLE_TITLES[s.franchise.role] || s.franchise.role}, ${area} decisions are not yours to make. Your career role was set when the career began; start a new career or accept a job offer to take them on.`,
    );
}
// The single proration rule: a bonus of `amount` spread over `term` league years, the remainder
// cents going to the first years.
export function bonusCharge(amount, term, index) {
  if (index < 0 || index >= term) return 0;
  return Math.floor(amount / term) + (index < amount % term ? 1 : 0);
}
// The single dead-money rule (BUG-007). Every path that ends a contract (release, CPU roster
// moves, expiry with void years, retirement, trades, practice-squad poaching) books
// acceleratedDead: the signing bonus and every restructure bonus still to be charged from `year`
// on, plus the remaining guaranteed base unless the path says the guarantee is not owed
// (`guarantees: false` for retirement and a player leaving under a new contract elsewhere).
const bonusesOf = (c) => [{ amount: c.bonus || 0, year: c.start, term: c.prorate || 1 }, ...(c.restructureBonuses || [])];
export function remainingProration(c, year) {
  if (!c) return 0;
  let n = 0;
  for (const b of bonusesOf(c))
    for (let y = Math.max(year, b.year); y < b.year + b.term; y++) n += bonusCharge(b.amount, b.term, y - b.year);
  return n;
}
export function currentProration(c, year) {
  if (!c) return 0;
  return bonusesOf(c).reduce((n, b) => n + bonusCharge(b.amount, b.term, year - b.year), 0);
}
export function remainingGuarantees(c, year) {
  if (!c) return 0;
  return (c.guarantees || []).slice(Math.max(0, year - c.start)).reduce((n, v) => n + v, 0);
}
export function acceleratedDead(c, year, { guarantees = true } = {}) {
  if (!c) return 0;
  return remainingProration(c, year) + (guarantees ? remainingGuarantees(c, year) : 0);
}
// BUG-008: what a traded contract costs each side this league year. The old club keeps every
// remaining bonus charge as dead money and the bonus leaves the contract, so the receiving club
// carries the cap hit minus this year's proration. capDelta (the preview) and executeTrade use it.
export function tradeCapMove(c, year) {
  if (!c || c.ended) return { dead: 0, carried: 0, hit: 0 };
  const hit = capHit(c, year);
  return { hit, dead: remainingProration(c, year), carried: hit - currentProration(c, year) };
}
// BUG-010: the one practice-squad move. Every path (movePlayer, trimRoster, the user's front-office
// upkeep, CPU upkeep and CPU camp cuts) goes through these, so the practice-squad wage replaces
// this league year's base salary whoever makes the move, and a promotion in the same league year
// restores it (BUG-004). The wage never drops below this year's guarantee and never raises a
// salary that was already lower.
export const PRACTICE_WAGE = 0.4 * MILLION;
export function toPracticeSquad(s, p, year = financeYear(s)) {
  p.status = "practice";
  const c = s.franchise.contracts[p.id];
  if (!c || c.ended) return;
  const slot = year - c.start;
  if (slot < 0 || slot >= c.years) return;
  if (c.practiceBase?.year !== year) c.practiceBase = { year, base: c.base[slot] ?? 0, salary: p.salary };
  const wage = Math.min(c.practiceBase.base, Math.max(PRACTICE_WAGE, c.guarantees?.[slot] || 0));
  c.base[slot] = wage;
  p.salary = Math.round(wage / MILLION * 100) / 100;
}
export function fromPracticeSquad(s, p, status = "active", year = financeYear(s)) {
  const c = s.franchise.contracts[p.id];
  if (["practice", "elevated"].includes(p.status) && c?.practiceBase) {
    if (c.practiceBase.year === year && !c.ended) {
      c.base[c.practiceBase.year - c.start] = c.practiceBase.base;
      p.salary = c.practiceBase.salary;
    }
    delete c.practiceBase;
  }
  p.status = status;
}
export function capHit(c, year) {
  if (!c || c.ended) return 0;
  let i = year - c.start;
  if (i < 0 || i >= c.years + c.voidYears) return 0;
  let value =
    i < c.years
      ? (c.base[i] || 0) + (c.roster[i] || 0) + (c.workout[i] || 0)
      : 0;
  for (let b of [
    { amount: c.bonus, year: c.start, term: c.prorate },
    ...(c.restructureBonuses || []),
  ])
    if (year >= b.year && year < b.year + b.term)
      value += bonusCharge(b.amount, b.term, year - b.year);
  for (let v of c.incentives || [])
    if (v.year === year && v.type === "LTBE") value += v.amount;
  return value;
}
// League clock helpers (BUG-002, BUG-003). s.week stops at schedule.length after the last
// regular-season round and stays there through every playoff round and the whole offseason; only
// franchise.postseason.round and the calendar date keep moving. Anything that asks "has a week or
// round passed?" must use these instead of `${s.year}:${s.week}` or s.week alone, or it freezes
// from the wild card round until the next season (BUG-001..003, BUG-005). Regular-season-only
// keys (rivalry previews, halftime adjustments) may still use s.week.
// seasonWeek: a league-year week counter. It equals s.week in the regular season, advances once
// per settled playoff round, and keeps advancing once per calendar week through the offseason
// (BUG-005: it used to fall back to s.week there, i.e. back below the playoff values, so a timer
// started in the playoffs ran backwards). Compare it together with s.year: it restarts at 0 when
// rollSeason starts the next season.
export function seasonWeek(s) {
  const week = s.week || 0;
  if (s.phase === "playoffs") return week + (s.franchise?.postseason?.round || 0);
  if (s.phase === "offseason") {
    const after = week + (s.franchise?.postseason?.round || 0) + 1,
      day = Date.parse((s.franchise?.calendarSim?.date || "") + "T00:00:00Z");
    // Weeks since 1 September of the season year: the championship falls around week 23, so
    // this only takes over once the calendar has moved past the playoffs.
    return Number.isFinite(day) ? Math.max(after, Math.floor((day - Date.UTC(s.year, 8, 1)) / 604800000)) : after;
  }
  return week;
}
// promiseClock (BUG-005): promises carry `dueAt` in seasonWeek units; older ones only have `due`
// in s.week units, which equals seasonWeek in the regular season. `over` is the number of weeks
// past due (a promise from an earlier season is always overdue).
export function promiseClock(s, promise) {
  const now = seasonWeek(s),
    due = promise.dueAt ?? promise.due ?? 0;
  if (promise.year > s.year) return { due: false, over: -1 };
  if (promise.year < s.year) return { due: true, over: Infinity };
  return { due: now >= due, over: now - due };
}
// phaseKey: the slot key for once-per-period effects that used `${year}:${phase}:${week}`
// (reputation, social mood, the arrivals story cap). Regular-season keys keep that exact form so
// existing `seen` lists still dedupe; playoff rounds and offseason weeks use periodKey (BUG-005).
export function phaseKey(s) {
  return s.phase === "playoffs" || s.phase === "offseason" ? `${s.phase}:${periodKey(s)}` : `${s.year}:${s.phase}:${s.week}`;
}
// periodKey: one slot per regular-season week (unchanged "year:week" form, so existing saves keep
// matching), per playoff round, and per calendar week of the offseason.
export function periodKey(s) {
  if (s.phase === "playoffs") return `${s.year}:po${s.franchise?.postseason?.round || 0}`;
  if (s.phase === "offseason") {
    const day = Date.parse((s.franchise?.calendarSim?.date || "") + "T00:00:00Z");
    return `${s.year}:off:${Number.isFinite(day) ? Math.floor(day / 604800000) : s.week}`;
  }
  return `${s.year}:${s.week}`;
}
export function financeYear(s) {
  return s.franchise.calendar.leagueYear || s.year;
}
export function capLedger(s, team = s.team, year = financeYear(s)) {
  let f = s.franchise,
    live = Object.values(f.contracts)
      .filter((c) => c.team === team)
      .reduce((n, c) => n + capHit(c, year), 0),
    dead = f.dead
      .filter((d) => d.team === team && d.year === year)
      .reduce((n, d) => n + d.amount, 0),
    limit =
      f.rules.cap +
      (f.rollover[team]?.year === year ? f.rollover[team].amount : 0);
  let adjustments = (f.capAdjustments || [])
    .filter((a) => a.team === team && a.year === year)
    .reduce((n, a) => n + a.amount, 0);
  return {
    limit,
    live,
    dead,
    adjustments,
    used: live + dead + adjustments,
    room: limit - live - dead - adjustments,
  };
}
// A move breaks the cap only if it leaves the club over the cap and with less room than before:
// a club already over the cap may still release or trade players to dig itself out.
export const capWorse = (after, before) => after < 0 && after < before;
export function gameEligibility(s) {
  let errors = [],
    a = active(s);
  if (a.length > 55)
    errors.push("Game roster exceeds 55, including elevations.");
  if (a.filter((p) => p.status === "active").length > 53)
    errors.push("Active roster exceeds 53.");
  if (a.filter((p) => p.status === "elevated").length > 2)
    errors.push("At most two practice-squad elevations.");
  if (capLedger(s).room < 0 && !s.franchise.debug)
    errors.push("Team is above the salary cap.");
  for (let [pos, min] of Object.entries({
    QB: 1,
    RB: 1,
    WR: 2,
    TE: 1,
    OL: 5,
    DL: 3,
    LB: 2,
    CB: 2,
    S: 2,
    K: 1,
  }))
    if (a.filter((p) => p.pos === pos && !p.injury && !p.holdout).length < min)
      errors.push(
        `Need ${min} healthy ${pos}; injuries and holdouts are unavailable.`,
      );
  return errors;
}
export function validateContract(c) {
  if (
    !c ||
    !Number.isInteger(c.team) ||
    c.team < 0 ||
    c.team > 31 ||
    !c.playerId ||
    !Number.isInteger(c.start) ||
    !Number.isInteger(c.years) ||
    c.years < 1 ||
    c.years > 10 ||
    !Number.isInteger(c.voidYears) ||
    c.voidYears < 0 ||
    c.years + c.voidYears > 12 ||
    !Number.isInteger(c.prorate) ||
    c.prorate < 1 ||
    c.prorate > 5 ||
    c.prorate > c.years + c.voidYears
  )
    throw Error("Invalid contract term or bonus proration.");
  for (const key of ["base", "guarantees", "roster", "workout"])
    if (
      !Array.isArray(c[key]) ||
      c[key].length !== c.years ||
      c[key].some((n) => !Number.isSafeInteger(n) || n < 0)
    )
      throw Error(
        "Contract schedules must contain nonnegative integer cents for every playing year.",
      );
  if (
    !Number.isSafeInteger(c.bonus) ||
    c.bonus < 0 ||
    c.guarantees.some((n, i) => n > c.base[i])
  )
    throw Error("Contract guarantees cannot exceed scheduled base salary.");
  for (const i of c.incentives || [])
    if (
      !["LTBE", "NLTBE"].includes(i.type) ||
      !Number.isSafeInteger(i.amount) ||
      i.amount < 0 ||
      !Number.isInteger(i.year) ||
      i.year < c.start ||
      i.year >= c.start + c.years
    )
      throw Error("Invalid contract incentive schedule.");
  for (const b of c.restructureBonuses || [])
    if (
      !Number.isSafeInteger(b.amount) ||
      b.amount < 0 ||
      !Number.isInteger(b.year) ||
      !Number.isInteger(b.term) ||
      b.term < 1 ||
      b.term > 5 ||
      b.year < c.start ||
      b.year + b.term > c.start + c.years + c.voidYears
    )
      throw Error("Invalid restructured bonus proration.");
  return true;
}
export function validate(s) {
  validateCareerSystems(s);
  let f = s.franchise,
    ids = new Set();
  for (let t = 0; t < 32; t++) {
    let players = roster(s, t);
    for (let p of players) {
      if (!p?.id || ids.has(p.id)) throw Error("Duplicate/missing player ID.");
      ids.add(p.id);
      if (!Number.isFinite(p.ovr) || p.ovr < 0 || p.ovr > 99)
        throw Error("Invalid rating.");
    }
    if (players.filter((p) => p.status === "active").length > f.rules.preseason)
      throw Error("Roster exceeds preseason limit.");
    if (
      players.filter((p) => p.status === "practice").length > f.rules.practice
    )
      throw Error("Practice squad full.");
  }
  if (!Number.isSafeInteger(f.rules.cap) || f.rules.cap <= 0)
    throw Error("Invalid salary cap limit.");
  for (const d of f.dead)
    if (
      !Number.isSafeInteger(d.amount) ||
      d.amount < 0 ||
      !Number.isInteger(d.year)
    )
      throw Error("Invalid dead-cap ledger entry.");
  for (const a of f.capAdjustments || [])
    if (!Number.isSafeInteger(a.amount) || !Number.isInteger(a.year))
      throw Error("Invalid cap adjustment.");
  for (const r of Object.values(f.rollover || {}))
    if (
      !Number.isSafeInteger(r.amount) ||
      r.amount < 0 ||
      !Number.isInteger(r.year)
    )
      throw Error("Invalid cap rollover.");
  for (let c of Object.values(f.contracts)) {
    validateContract(c);
    for (let n of [
      c.bonus,
      ...c.base,
      ...c.guarantees,
      ...c.roster,
      ...c.workout,
      ...(c.incentives || []).map((v) => v.amount),
    ])
      if (!Number.isSafeInteger(n) || n < 0)
        throw Error("Contract amounts must be nonnegative integer cents.");
  }
  return true;
}
export function transact(s, fn) {
  let draft = structuredClone(s);
  fn(draft);
  validate(draft);
  return draft;
}
