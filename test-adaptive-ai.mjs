// Adaptive opponent coordinators (dist/franchise/adaptive-ai.mjs): a predictable user loses his
// edge over a game while a varied one does not, the effect is bounded, live coaching and the fast
// worker make the same adaptive decisions, CPU-vs-CPU games are untouched, and the season memory
// of the user's tendencies feeds the next meeting and decays.
import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";
import { fileURLToPath, pathToFileURL } from "node:url";
const dir = fileURLToPath(new URL(".", import.meta.url));
const imp = (p) => import(pathToFileURL(dir + p).href);
const S = await imp("dist/franchise/state.mjs");
const L = await imp("dist/franchise/lifecycle.mjs");
const { roundJob } = await imp("dist/franchise/matchday-sim.mjs");
const { simulateGame } = await imp("dist/franchise/fast-worker.mjs");
const AI = await imp("dist/franchise/adaptive-ai.mjs");
const { applyRealRosters } = await imp("dist/franchise/real-rosters.mjs");
const { configureRatings, ensureCareerRatings } = await imp("dist/franchise/ratings.mjs");
const { postgameModel, postgameHTML } = await imp("dist/ui/postgame-report.mjs");

const store = new Map();
const c = {
  console,
  Math,
  Date,
  setTimeout() {},
  clearTimeout() {},
  setInterval() {},
  clearInterval() {},
  localStorage: { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => store.set(k, String(v)) },
  document: {
    getElementById: () => ({ innerHTML: "", style: {}, showModal() {}, close() {}, querySelector: () => null }),
    querySelector: () => null,
    querySelectorAll: () => [],
  },
};
c.window = c;
c.addEventListener = () => {};
vm.createContext(c);
vm.runInContext(fs.readFileSync(dir + "/dist/game.js", "utf8"), c);
vm.runInContext(fs.readFileSync(dir + "/dist/match.js", "utf8"), c);
configureRatings(JSON.parse(fs.readFileSync(dir + "/dist/data/madden-ratings.json")), JSON.parse(fs.readFileSync(dir + "/dist/data/player-production.json")));
const rosters = JSON.parse(fs.readFileSync(dir + "/dist/data/nfl-rosters.json"));
function career(team = 12, role = "HC") {
  const s = JSON.parse(vm.runInContext(`JSON.stringify(fresh(${team}))`, c));
  s.coach = { name: "Test coach", calling: "Manual", style: "Balanced" };
  S.migrate(s);
  applyRealRosters(s, rosters);
  ensureCareerRatings(s);
  s.franchise.role = role;
  return s;
}
const mean = (x) => (x.length ? x.reduce((a, b) => a + b, 0) / x.length : 0);
const SPECIAL = ["Punt", "Field goal"];

// N games of the user's club against varied opponents. `call` repeats one play on downs 1-3
// ("Repeat selected play"); without it the staff call the game plan.
function series(s, { call = null, adaptive = true, n = 32, plan = null, opponents = null } = {}) {
  const opps = opponents || [...Array(32).keys()].filter((t) => t !== s.team);
  const q = [0, 1, 2, 3].map(() => [0, 0]),
    out = { pts: [], opp: [], win: [], fired: 0, snaps: 0, notes: 0, families: {} };
  for (let i = 0; i < n; i++) {
    const t = opps[i % opps.length],
      g = i % 2 ? { a: t, b: s.team } : { a: s.team, b: t },
      job = { ...roundJob(s, g), seed: (5003 + i * 7919) >>> 0, adaptive };
    if (plan) job.tactics = { ...job.tactics, plan };
    let r;
    if (call) {
      job.tactics = { ...job.tactics, calling: "Manual", style: "Balanced" };
      const start = simulateGame({ ...job, target: "play" }).match;
      start.call = call;
      r = simulateGame({ ...job, live: start });
    } else r = simulateGame(job);
    const k = g.a === s.team ? 0 : 1;
    out.pts.push(r.score[k]);
    out.opp.push(r.score[1 - k]);
    out.win.push(r.score[k] > r.score[1 - k] ? 1 : r.score[k] === r.score[1 - k] ? 0.5 : 0);
    for (const d of r.decisions)
      if (d.team === s.team && !SPECIAL.includes(d.call) && d.quarter <= 4) {
        q[d.quarter - 1][0] += d.yards;
        q[d.quarter - 1][1]++;
        if (d.down < 4) out.snaps++;
      }
    const sc = r.match.scout;
    if (sc) {
      out.fired += sc.fired.off;
      out.notes += sc.notes.length;
      for (const nt of sc.notes) out.families[nt.fam] = (out.families[nt.fam] || 0) + 1;
    }
  }
  const ypp = ([y, p]) => (p ? y / p : 0);
  return {
    ...out,
    points: mean(out.pts),
    against: mean(out.opp),
    winRate: mean(out.win),
    q1: ypp(q[0]),
    q4: ypp(q[3]),
    second: ypp([q[2][0] + q[3][0], q[2][1] + q[3][1]]),
    quarters: q.map(ypp),
  };
}
const f1 = (x) => x.toFixed(1),
  f2 = (x) => x.toFixed(2);
const lines = [];

/* 1. A predictable offense loses its edge over the game; a varied one does not. */
const den = career(12);
const deep = { on: series(den, { call: "Deep pass" }), off: series(den, { call: "Deep pass", adaptive: false }) };
const inside = { on: series(den, { call: "Inside run" }), off: series(den, { call: "Inside run", adaptive: false }) };
const quick = { on: series(den, { call: "Quick pass" }), off: series(den, { call: "Quick pass", adaptive: false }) };
const varied = { on: series(den), off: series(den, { adaptive: false }) };
for (const [name, x] of Object.entries({ deep, inside, quick })) {
  // Within the game: the second half is measurably worse than the first quarter...
  assert(x.on.second < x.on.q1 * 0.95, `${name}: second-half ${f2(x.on.second)} vs Q1 ${f2(x.on.q1)} yds/play`);
  // ...and worse than the same calls against coordinators who never adapt.
  assert(x.on.second < x.off.second * 0.95, `${name}: second half ${f2(x.on.second)} vs ${f2(x.off.second)} without adaptation`);
  assert(x.on.points < x.off.points, `${name}: ${f1(x.on.points)} points vs ${f1(x.off.points)} without adaptation`);
  // No reaction to the first few snaps: the first quarter is close to the unadapted game.
  assert(x.on.q1 > x.off.q1 * 0.9, `${name}: Q1 ${f2(x.on.q1)} vs ${f2(x.off.q1)}`);
  assert(x.on.notes >= 16, `${name}: the sideline noticed the counter in most games (${x.on.notes} notes)`);
  lines.push(`${name} every snap: ${f1(x.off.points)} → ${f1(x.on.points)} pts; yds/play Q1 ${f2(x.on.q1)} → 2nd half ${f2(x.on.second)} (no adaptation ${f2(x.off.q1)} → ${f2(x.off.second)})`);
}
assert(deep.on.families.shot >= 16 && inside.on.families.runIn >= 16 && quick.on.families.quick >= 16, "the counter answers the tendency that was shown");
// The staff mix is league-normal: almost no counters, no lasting effect on scoring or efficiency.
assert(Math.abs(varied.on.points - varied.off.points) <= 1, `varied: ${f1(varied.on.points)} vs ${f1(varied.off.points)} points`);
assert(Math.abs(varied.on.second / varied.off.second - 1) <= 0.03, `varied: second half ${f2(varied.on.second)} vs ${f2(varied.off.second)}`);
assert(varied.on.fired / varied.on.pts.length <= 4, `varied: ${varied.on.fired / 32} counters per game`);
assert.equal(varied.on.notes, 0, "a varied offense gives the booth nothing to talk about");
lines.push(`varied staff calls: ${f1(varied.off.points)} → ${f1(varied.on.points)} pts, ${f1(varied.on.fired / 32)} counters a game, 2nd-half yds/play ${f2(varied.off.second)} → ${f2(varied.on.second)}`);

/* 1b. The read fades when the user changes: deep shots in the first half, the staff mix after. */
{
  let stayed = 0,
    changed = 0,
    released = 0;
  const secondHalf = (sc) => Object.values(sc.halves[1]).reduce((n, h) => n + h[2], 0);
  for (let i = 0; i < 12; i++) {
    const t = [...Array(32).keys()].filter((x) => x !== den.team)[i],
      g = { a: den.team, b: t },
      job = { ...roundJob(den, g), seed: (9001 + i * 7919) >>> 0, tactics: { calling: "Manual", style: "Balanced" } },
      start = simulateGame({ ...job, target: "play" }).match;
    start.call = "Deep pass";
    const half = simulateGame({ ...job, live: start, target: "halftime" }).match;
    stayed += secondHalf(simulateGame({ ...job, live: structuredClone(half) }).match.scout);
    const mixed = { ...structuredClone(half), call: null },
      after = simulateGame({ ...job, live: mixed }).match.scout;
    changed += secondHalf(after);
    if (after.notes.some((n) => n.kind === "off" && n.quarter >= 3)) released++;
  }
  assert(changed < stayed * 0.5, `second-half counters: ${changed} after varying vs ${stayed} staying predictable`);
  assert(released >= 6, `the booth notices the defense backing off in ${released} of 12 games`);
  lines.push(`varying at halftime: second-half counters ${stayed} → ${changed} over 12 games; "back to base" noted in ${released}`);
}

/* 2. The opponent's offense attacks a predictable defense; the default staff defense is safe. */
const cover1 = { on: series(den, { plan: { coverage: "Cover 1" } }), off: series(den, { plan: { coverage: "Cover 1" }, adaptive: false }) };
assert(cover1.on.against > cover1.off.against + 2, `Cover 1 every snap: ${f1(cover1.off.against)} → ${f1(cover1.on.against)} points allowed`);
assert(Math.abs(varied.on.against - varied.off.against) <= 1, `staff defense: ${f1(varied.off.against)} vs ${f1(varied.on.against)} allowed`);
lines.push(`Cover 1 man plan: ${f1(cover1.off.against)} → ${f1(cover1.on.against)} points allowed; staff defense ${f1(varied.off.against)} → ${f1(varied.on.against)}`);

/* 3. Bounded: counters never exceed their cap, and a strong club still beats weak ones. */
for (const x of [deep.on, inside.on, quick.on]) assert(x.fired <= AI.DEF_CAP * x.snaps + 5, `counters ${x.fired} of ${x.snaps} snaps`);
{
  const probe = career(12),
    rated = [...Array(32).keys()].sort((a, b) => probe.teams[b].rating - probe.teams[a].rating),
    strong = career(rated[0]),
    weak = rated.slice(-8);
  // Ratings are compressed (best 84, the bottom eight 78-80), so the edge is real but modest.
  for (const call of ["Quick pass", "Inside run", "Deep pass"]) {
    const b = series(strong, { call, opponents: weak, n: 48 }),
      base = series(strong, { call, opponents: weak, n: 48, adaptive: false });
    // BUG-023: deep shots on every snap are no longer a winning plan by themselves (the strongest
    // club wins ~40% of those games against coordinators that never adapt), so for them the bound
    // is on what adaptation costs, not on the win rate.
    if (call === "Deep pass") assert(b.winRate >= base.winRate - 0.15, `strong club, deep pass every snap: win rate ${f2(base.winRate)} → ${f2(b.winRate)}`);
    else assert(b.winRate > 0.5, `strong club, ${call} every snap vs the weakest clubs: ${b.winRate} win rate`);
    assert(b.points >= base.points * 0.75, `${call}: ${f1(base.points)} → ${f1(b.points)} points is a bounded loss`);
    lines.push(`strongest club, ${call.toLowerCase()} every snap vs the 8 weakest: win rate ${f2(base.winRate)} → ${f2(b.winRate)}, ${f1(base.points)} → ${f1(b.points)} pts`);
  }
}

/* 4. CPU-vs-CPU games are untouched; every result replays from its seed. */
{
  const g = den.schedule[0].find((x) => x.a !== den.team && x.b !== den.team),
    job = roundJob(den, g),
    a = simulateGame(job),
    b = simulateGame({ ...job, adaptive: false });
  assert.deepEqual(a.score, b.score);
  assert.deepEqual(a.decisions, b.decisions);
  assert.equal(a.match.scout, undefined, "no scouting memory in a CPU-vs-CPU game");
  assert.equal(job.scoutPrior, null);
  const u = den.schedule[0].find((x) => x.a === den.team || x.b === den.team),
    uj = { ...roundJob(den, u), tactics: { calling: "Manual", style: "Balanced" } },
    start = simulateGame({ ...uj, target: "play" }).match;
  start.call = "Inside run";
  const one = simulateGame({ ...uj, live: start }),
    two = simulateGame({ ...uj, live: structuredClone(start) });
  assert.deepEqual(one.match.scout, two.match.scout);
  assert.deepEqual(one.score, two.score);
  // Matchday "Next play" continuation with a save/load between every segment matches one run.
  let m = structuredClone(start),
    segments = 0;
  while (!m.finished && segments < 400) {
    const step = simulateGame({ ...uj, live: JSON.parse(JSON.stringify(m)), target: "drive" });
    m = step.match;
    delete m.last?.execution;
    segments++;
  }
  assert.deepEqual(m.score, one.score, "segmented continuation scores like one run");
  assert.deepEqual(m.scout, one.match.scout, "the scouting memory survives save/load and segmenting");
}

/* 5. Live coaching (engine-bridge.mjs) makes the shared module's decision on every snap. */
{
  const s = career(12, "HC");
  c.__s = s;
  vm.runInContext("state = __s", c);
  const g = s.schedule[0].find((x) => x.a === s.team || x.b === s.team);
  Object.assign(globalThis, {
    state: s,
    clubs: vm.runInContext("clubs", c),
    positions: vm.runInContext("positions", c),
    defCalls: vm.runInContext("defCalls", c),
    onOffense: c.onOffense,
    possessionTeam: c.possessionTeam,
    enforcePenalty: (m, type) => ({ text: type }),
    seed: 0,
    view: "Matchday",
    animating: false,
    pauseAuto() {},
    resolveSnap: null,
    matchScreen: () => "",
    animatePlay() {},
    toast() {},
    render() {},
    localStorage: c.localStorage,
    document: { hidden: false, addEventListener() {}, getElementById: () => null, querySelector: () => null },
  });
  globalThis.window = globalThis;
  await imp("dist/engine-bridge.mjs");
  s.coach.calling = "Manual";
  s.live = {
    a: g.a, b: g.b, score: [0, 0], quarter: 1, clock: 900, poss: 0, spot: 25, down: 1, toGo: 10,
    offense: "Shotgun spread", defense: "Nickel", call: "Deep pass", defCall: "Cover 2", tempo: "Normal",
    events: [], plays: 0, timeouts: [3, 3], halftime: false, finished: false, last: null,
    stats: [0, 1].map(() => ({ yards: 0, pass: 0, rush: 0, first: 0, turnovers: 0, plays: 0 })),
    periodScores: [[0, 0], [0, 0], [0, 0], [0, 0]],
  };
  const user = s.team,
    opp = g.a === user ? g.b : g.a;
  let checked = 0,
    counters = 0,
    booth = 0;
  for (let i = 0; i < 400 && !s.live.finished; i++) {
    if (s.live.halftime) Object.assign(s.live, { halftime: false, quarter: 3, clock: 900, poss: g.a === user ? 1 : 0, spot: 25, down: 1, toGo: 10 });
    const pre = structuredClone(s.live);
    AI.initScout(pre, user, AI.priorFor(s, opp));
    globalThis.resolveSnap();
    if (s.live.plays === pre.plays) continue; // a flag: no snap was run
    const own = pre.poss === (pre.a === user ? 0 : 1),
      expected = own ? AI.adaptiveDefense(pre) : AI.adaptiveOffense(pre, "Quick pass"),
      got = s.live.scout.log.find((e) => e.play === pre.plays) || null;
    if (expected) assert.deepEqual({ ...got, play: undefined, side: undefined }, { ...expected, play: undefined, side: undefined }, `snap ${pre.plays}`);
    else assert.equal(got, null, `snap ${pre.plays}: no counter expected`);
    if (got) counters++;
    if (s.live.commentary.some((l) => l.type === "Analysis" && l.id.endsWith(":adapt"))) booth++;
    checked++;
  }
  assert(s.live.finished && checked > 100, `live game played ${checked} snaps`);
  assert(counters >= 10, `live coordinators countered ${counters} deep shots`);
  assert(booth >= 1 && s.live.scout.notes.some((n) => n.fam === "shot"), "the booth calls out the two-high adjustment");
  assert(s.live.events.some((e) => e.adapt && /two-high/.test(e.text)), "the adaptation is in the match log");
  lines.push(`live game, deep shots every snap: ${checked} snaps checked against the shared module, ${counters} counters, notes: ${s.live.scout.notes.map((n) => n.time + " " + n.fam).join(", ")}`);
  // The halftime/postgame report explains it.
  const md = postgameModel(s.live, { user });
  assert(md.adapted && md.adapted.countered === s.live.scout.fired.off + s.live.scout.fired.def);
  const html = postgameHTML(md);
  assert(/How they adapted/.test(html) && /two-high/.test(html) && /Deep shots/.test(html));
  assert.equal(md.adapted.offense.label, "Predictable");
  assert(!/How they adapted/.test(postgameHTML(postgameModel({ ...s.live, scout: undefined }, { user }))), "no box without a scout");
}

/* 6. Season memory: the next opponents expect the user's habits; the film fades over weeks. */
{
  const s = career(12, "HC");
  s.franchise.directives.protectQB = true; // quick passes on every early down: predictable
  for (let w = 0; w < 3; w++) {
    const results = s.schedule[s.week].map((g) => (g.score ? { ...g } : simulateGame(roundJob(s, g))));
    L.finishRound(s, results);
  }
  const ad = s.franchise.adaptive;
  assert(ad?.league && Object.keys(ad.clubs).length === 3, "three opponents have film on the user");
  const next = s.schedule[s.week].find((g) => g.a === s.team || g.b === s.team),
    opp = next.a === s.team ? next.b : next.a,
    view = AI.scoutingView(s, opp);
  assert.equal(view.offense.label, "Predictable");
  assert(view.expect.some((x) => /press man/.test(x)), `expect: ${view.expect}`);
  const prior = AI.priorFor(s, opp);
  assert(prior.w > 0 && prior.off[AI.OFF_FAMILIES.indexOf("quick")] > 0.8);
  // A met opponent (with its own notes) knows more than league film alone.
  const met = Number(Object.keys(ad.clubs)[0]),
    metPrior = AI.priorFor(s, met);
  assert(metPrior.weight > prior.weight || metPrior.meetings === 1, "meetings add to the film");
  // The pregame report makes counters start earlier in the next game.
  const job = roundJob(s, next);
  assert.deepEqual(job.scoutPrior, prior);
  assert(simulateGame(job).match.scout.prior?.w > 0, "the game starts with the film");
  let filmEarly = 0,
    coldEarly = 0;
  const early = (sc) => sc.log.filter((e) => e.play < 30 && e.side === "off").length;
  for (let i = 0; i < 12; i++) {
    const seed = (job.seed + i * 104729) >>> 0;
    filmEarly += early(simulateGame({ ...job, seed }).match.scout);
    coldEarly += early(simulateGame({ ...job, seed, scoutPrior: null }).match.scout);
  }
  assert(filmEarly > coldEarly * 1.5 + 2, `early counters over 12 games: with film ${filmEarly} vs cold ${coldEarly}`);
  // Decay: six quiet weeks later most of the film has faded; next season it is nearly gone.
  const later = structuredClone(s);
  later.week += 6;
  const faded = AI.priorFor(later, opp);
  assert(faded.weight < prior.weight * 0.35, `film weight ${prior.weight} → ${faded.weight} after six weeks`);
  const nextYear = structuredClone(s);
  nextYear.year += 1;
  nextYear.week = 0;
  const gone = AI.priorFor(nextYear, opp);
  assert(!gone || gone.weight < prior.weight * 0.2, "a new season starts almost clean");
  // Division rivals remember longer than other clubs.
  assert(AI.RIVAL_WEEK_DECAY > AI.WEEK_DECAY);
  // Saves round-trip, and older saves without the field work.
  assert.deepEqual(JSON.parse(JSON.stringify(ad)), ad);
  const old = career(12);
  assert.equal(AI.priorFor(old, opp), null);
  assert.equal(AI.scoutingView(old, opp).offense.label, "No film yet");
  lines.push(`season memory: after 3 quick-game weeks the next opponent expects "${view.expect[0]}"; film weight ${f1(prior.weight)} → ${f1(faded.weight)} six weeks later; counters in the first 30 plays of 12 games: ${coldEarly} cold → ${filmEarly} with film`);
}

console.log("PASS: adaptive AI\n  " + lines.join("\n  "));
