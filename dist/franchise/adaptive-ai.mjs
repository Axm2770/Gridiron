// Adaptive opponent coordinators: a scouting memory of the user's tendencies, kept on the match
// object (m.scout) during a game and on franchise.adaptive between games.
//
// Fair by construction. The memory only sees what a real coordinator sees from the sideline or on
// film: the call family the user ran (inside run, quick game, deep shot, ...), the down/distance
// and field zone it came in, the user's defensive look (man, blitz, eight-man box), and how it
// went (a success by down and distance). It never reads the user's call before the snap.
//
// Bounded and gradual. A tendency is only read once it stands out from a league-normal mix (the
// thresholds below sit above what every staff style calls), it needs repeated evidence (no reaction
// before about eight plays of film), each answer is called on at most a share of snaps (DEF_CAP /
// OFF_CAP) with a seeded roll, and old observations decay every snap, so a user who changes what
// he does sees the read fade. The counters are ordinary engine inputs (coverage, front, shell for
// defenses; a call for offenses) that the engine already resolves; nothing changes ratings or
// outcomes directly.
//
// Shared by live coaching (engine-bridge.mjs) and the fast worker (fast-worker.mjs). Every roll is
// snapRoll(m, salt), so a game replays identically from its seed. CPU-vs-CPU games never carry a
// scout and are unaffected.
import { snapRoll } from "./play-calling.mjs";

export const OFF_FAMILIES = ["runIn", "runOut", "quick", "short", "shot", "screen"];
export const DEF_FAMILIES = ["man", "blitz", "box", "twoHigh"];
const BUCKETS = ["early", "thirdShort", "thirdLong", "red"];
const CALL_FAMILY = {
  "Inside run": "runIn",
  "Outside run": "runOut",
  "Quick pass": "quick",
  "Short pass": "short",
  "Deep pass": "shot",
  "Play action": "shot",
  Screen: "screen",
};
export const FAMILY_LABEL = {
  runIn: "Inside runs",
  runOut: "Outside runs",
  quick: "Quick game",
  short: "Intermediate throws",
  shot: "Deep shots and play action",
  screen: "Screens",
  man: "Man coverage",
  blitz: "Blitzes",
  box: "Eight-man boxes",
  twoHigh: "Two-deep zone",
};
// A share above the threshold is a tendency. Each threshold sits above the league-normal share of
// that family for every staff style (Balanced throws the quick game on ~59% of snaps, Run-first
// runs half the time, Vertical takes ~12% shots), so the default staff mixes are not "predictable".
const OFF_THRESHOLD = { runIn: 0.5, runOut: 0.35, quick: 0.62, short: 0.4, shot: 0.3, screen: 0.25 };
// Two-deep zone is every staff defense's base look, so it is never a tendency to attack.
const DEF_THRESHOLD = { man: 0.4, blitz: 0.2, box: 0.45, twoHigh: 1.01 };
export const DECAY = 0.93; // per observed snap of that unit: film from ~14 snaps ago counts half
const SMOOTH = 4; // situation buckets borrow this much weight from the unit's overall mix
export const DEF_CAP = 0.7; // at most this share of the user's snaps meet the counter look
// Per tendency: press man is the engine's harshest answer (it halves quick-game yardage), so it is
// called more sparingly than the two-high shells that only slow deep shots down.
const DEF_CAPS = { runIn: 0.6, runOut: 0.6, quick: 0.5, screen: 0.5, short: 0.6, shot: DEF_CAP };
export const OFF_CAP = 0.4; // at most this share of opponent snaps switch to the counter call
const EVIDENCE_FROM = 4,
  EVIDENCE_SPAN = 10; // the read ramps in from 4 to 14 effective plays of film
const PRIOR_MAX = 8; // a pregame scouting report is worth at most this many plays of film
const r3 = (x) => Math.round(x * 1000) / 1000;
const clamp = (x, lo, hi) => Math.max(lo, Math.min(hi, x));

export const callFamily = (call) => CALL_FAMILY[call] || null;
export function defFamily({ coverage = "", shell = "" } = {}) {
  if (/blitz/i.test(coverage)) return "blitz";
  if (/Man/.test(coverage)) return "man";
  if (shell === "Single-High" || shell === "Zero") return "box";
  return "twoHigh";
}
export function situationBucket(m) {
  if (m.spot >= 80) return "red";
  if (m.down === 3) return m.toGo <= 3 ? "thirdShort" : "thirdLong";
  return "early";
}
// Standard success rate: 40% of the distance on first down, 60% on second, all of it on third/fourth.
export function successful(down, toGo, result) {
  if (result.kind === "touchdown") return true;
  if (["interception", "fumble", "safety"].includes(result.kind)) return false;
  const need = down === 1 ? 0.4 * toGo : down === 2 ? 0.6 * toGo : toGo;
  return result.yards >= need;
}

const blankUnit = (families) => ({
  w: Object.fromEntries(BUCKETS.map((b) => [b, families.map(() => 0)])),
  n: families.map(() => 0),
  s: families.map(() => 0),
  tally: families.map(() => 0),
});
const total = (a) => a.reduce((n, x) => n + x, 0);

/** Start a scouting memory for a game involving the user; CPU-vs-CPU games get none. */
export function initScout(m, userTeam, prior = null) {
  if (!m || m.scout || !Number.isInteger(userTeam) || (m.a !== userTeam && m.b !== userTeam)) return m?.scout || null;
  const sc = {
    v: 1,
    user: userTeam,
    off: blankUnit(OFF_FAMILIES),
    def: blankUnit(DEF_FAMILIES),
    fired: { off: 0, def: 0, byFamily: {} },
    halves: [{}, {}],
    quarters: [],
    notes: [],
    active: {},
    log: [],
    prior: null,
  };
  if (prior && prior.w > 0) {
    // The pregame film goes in as early-down weight; in-game snaps decay it away within a quarter.
    const w = Math.min(PRIOR_MAX, prior.w);
    OFF_FAMILIES.forEach((f, i) => (sc.off.w.early[i] = r3((prior.off?.[i] || 0) * w)));
    DEF_FAMILIES.forEach((f, i) => (sc.def.w.early[i] = r3((prior.def?.[i] || 0) * w)));
    sc.prior = { w: r3(w), meetings: prior.meetings || 0, rival: !!prior.rival };
  }
  m.scout = sc;
  return sc;
}

/** How strongly the opponent reads each family of a unit, overall or in one situation bucket. */
export function unitReads(unit, families, thresholds, bucket = null) {
  const overall = families.map((_, i) => BUCKETS.reduce((n, b) => n + unit.w[b][i], 0)),
    W = total(overall),
    evidence = clamp((W - EVIDENCE_FROM) / EVIDENCE_SPAN, 0, 1),
    wb = bucket ? unit.w[bucket] : overall,
    Wb = total(wb);
  return families.map((fam, i) => {
    const po = W ? overall[i] / W : 0,
      share = bucket ? (wb[i] + SMOOTH * po) / (Wb + SMOOTH) : po,
      th = thresholds[fam],
      excess = th >= 1 ? 0 : Math.max(0, share - th) / (1 - th),
      // Tendencies that keep working draw more attention than ones that are already stopped.
      rate = (unit.s[i] + 0.45 * 2) / (unit.n[i] + 2),
      read = Math.min(1, evidence * excess * (0.75 + 0.5 * rate));
    return { fam, share, excess, rate, read };
  });
}
const top = (reads) => reads.reduce((a, b) => (b.read > a.read ? b : a), reads[0]);
export const offenseReads = (sc, bucket) => unitReads(sc.off, OFF_FAMILIES, OFF_THRESHOLD, bucket);
export const defenseReads = (sc, bucket) => unitReads(sc.def, DEF_FAMILIES, DEF_THRESHOLD, bucket);

// The defensive coordinator's answer to each offensive tendency, in engine inputs.
function counterLook(fam, m, r) {
  switch (fam) {
    case "runIn":
      // A safety rotates down for an eight-man box; now and then a run blitz.
      return r < 0.3 ? { coverage: "Zone blitz", front: "4–3 base", shell: "Single-High" } : { coverage: "Cover 3", front: "4–3 base", shell: "Single-High" };
    case "runOut":
      return r < 0.25 ? { coverage: "Zone blitz", front: "4–3 base", shell: "Single-High" } : { coverage: "Cover 3", front: "4–3 base", shell: "Single-High" };
    case "quick":
    case "screen":
      // Press man: jam the quick routes, defenders chase the screen.
      return { coverage: "Man coverage", front: "Nickel", shell: "Single-High" };
    case "short":
      return { coverage: r < 0.5 ? "Cover 2" : "Tampa 2", front: "Nickel", shell: "2-High" };
    case "shot":
      if (m.down === 3 && m.toGo >= 7) return { coverage: "Quarters", front: "Dime", shell: "2-High" };
      return { coverage: r < 0.5 ? "Quarters" : "Cover 2", front: "Nickel", shell: "2-High" };
  }
  return null;
}
// The offensive coordinator's answer to each defensive tendency: a call mix.
const COUNTER_CALLS = {
  man: { "Deep pass": 0.4, "Play action": 0.3, "Short pass": 0.3 },
  blitz: { "Play action": 0.35, "Deep pass": 0.25, "Short pass": 0.25, "Quick pass": 0.15 },
  box: { "Short pass": 0.45, "Quick pass": 0.35, "Play action": 0.2 },
};
const pickCall = (weights, r) => {
  let x = r;
  for (const [k, w] of Object.entries(weights)) if ((x -= w) < 0) return k;
  return Object.keys(weights).at(-1);
};

/** The opponent defense's look for this snap of the user's offense, or null for its base call. */
export function adaptiveDefense(m) {
  const sc = m?.scout;
  if (!sc || m.down === 4) return null;
  const t = top(offenseReads(sc, situationBucket(m)));
  if (!t || t.read < 0.05) return null;
  if (snapRoll(m, 41) >= (DEF_CAPS[t.fam] ?? DEF_CAP) * t.read) return null;
  const look = counterLook(t.fam, m, snapRoll(m, 42));
  return look && { ...look, family: t.fam, read: r3(t.read) };
}
/** The opponent offense's counter call for this snap against the user's defense, or null. */
export function adaptiveOffense(m, call) {
  const sc = m?.scout;
  if (!sc || m.down === 4 || m.spot >= 95 || !CALL_FAMILY[call]) return null;
  const t = top(defenseReads(sc, situationBucket(m)));
  if (!t || t.read < 0.05 || !COUNTER_CALLS[t.fam]) return null;
  if (snapRoll(m, 43) >= OFF_CAP * t.read) return null;
  return { call: pickCall(COUNTER_CALLS[t.fam], snapRoll(m, 44)), family: t.fam, read: r3(t.read) };
}

const NOTE_ON = {
  runIn: "They've loaded the box against your inside runs: a safety is creeping down into an eight-man front.",
  runOut: "They're setting the edge early. The defense has seen the outside runs coming.",
  quick: "They've gone to press man to jam your quick game.",
  short: "They've dropped into Cover 2 and Tampa 2, sitting on your intermediate throws.",
  shot: "The defense is sitting on your deep shots: they've moved to two-high.",
  screen: "They're in man and chasing your screens down before the blockers set up.",
  man: "Their offense has spotted your man coverage and is going over the top.",
  blitz: "They're beating your blitz with hot throws and shots behind it.",
  box: "With your safety in the box, they've started throwing over the top of it.",
};
const NOTE_OFF = {
  off: "Your mix is keeping them honest: the defense has gone back to its base calls.",
  def: "Your changed looks have taken away their counters: they're back to their base offense.",
};
const clockLabel = (m) => `${m.quarter > 4 ? "OT" : "Q" + m.quarter} ${Math.floor(m.clock / 60)}:${String(m.clock % 60).padStart(2, "0")}`;
const NOTE_THRESHOLD = 0.4,
  NOTE_RELEASE = 0.15,
  MAX_NOTES = 8;

/**
 * Record one snap of a game involving the user. `after` is the match returned by applyExecution
 * (its scout is a fresh copy); `before` is the match at the snap. info: { userOffense, call, look,
 * adapt, result }. Returns the note added on this snap, if any.
 */
export function scoutAfterSnap(after, before, { userOffense, call, look = {}, adapt = null, result } = {}) {
  const sc = after?.scout;
  if (!sc || !result) return null;
  // The last counters called, by snap: the report's evidence and the live/sim parity check.
  if (adapt) {
    (sc.log ??= []).push({ play: before.plays, side: userOffense ? "off" : "def", ...adapt });
    if (sc.log.length > 40) sc.log.shift();
  }
  if (before.down === 4) return null;
  const fam = userOffense ? callFamily(call) : defFamily(look);
  if (!fam) return null;
  const side = userOffense ? "off" : "def",
    unit = sc[side],
    families = userOffense ? OFF_FAMILIES : DEF_FAMILIES,
    i = families.indexOf(fam),
    b = situationBucket(before),
    ok = successful(before.down, before.toGo, result);
  for (const k of BUCKETS) unit.w[k] = unit.w[k].map((x) => r3(x * DECAY));
  unit.n = unit.n.map((x) => r3(x * DECAY));
  unit.s = unit.s.map((x) => r3(x * DECAY));
  unit.w[b][i] = r3(unit.w[b][i] + 1);
  unit.n[i] = r3(unit.n[i] + 1);
  if (ok) unit.s[i] = r3(unit.s[i] + 1);
  unit.tally[i]++;
  const half = before.quarter <= 2 ? 0 : 1;
  if (userOffense) {
    const q = before.quarter - 1,
      h = (sc.halves[half][fam] ??= [0, 0, 0]);
    sc.quarters[q] ??= [0, 0];
    sc.quarters[q][0] += result.yards;
    sc.quarters[q][1]++;
    h[0]++;
    h[1] += result.yards;
    if (adapt) h[2]++;
  }
  if (adapt) {
    sc.fired[side]++;
    sc.fired.byFamily[adapt.family] = (sc.fired.byFamily[adapt.family] || 0) + 1;
  }
  // Commentary-grade notes: when a counter first takes hold, and when the user breaks it.
  const reads = userOffense ? offenseReads(sc) : defenseReads(sc),
    lead = top(reads);
  let note = null;
  const activeKey = Object.keys(sc.active).find((k) => k.startsWith(side + ":"));
  if (activeKey) {
    const was = activeKey.slice(side.length + 1),
      r = reads.find((x) => x.fam === was)?.read || 0;
    if (r < NOTE_RELEASE) {
      delete sc.active[activeKey];
      note = { side, fam: was, kind: "off", text: NOTE_OFF[side] };
    }
  } else if (lead.read >= NOTE_THRESHOLD && adapt && adapt.family === lead.fam && NOTE_ON[lead.fam]) {
    sc.active[side + ":" + lead.fam] = true;
    note = { side, fam: lead.fam, kind: "on", text: NOTE_ON[lead.fam] };
  }
  if (note && sc.notes.length < MAX_NOTES) {
    note = { ...note, play: after.plays, time: clockLabel(before), quarter: before.quarter };
    sc.notes.push(note);
    if (Array.isArray(after.events)) {
      after.events.unshift({ text: `Sideline: ${note.text}`, time: note.time, adapt: true });
      if (after.events.length > 200) after.events.length = 200;
    }
    return note;
  }
  return null;
}

/* ------------------------------------------------------------------ explanations */
export function predictabilityLabel(read) {
  return read >= 0.45 ? "Predictable" : read >= 0.15 ? "Balanced" : "Varied";
}
// Shares → the read a coordinator would have with full evidence (used for the meter and scouting).
function sharesRead(shares, families, thresholds) {
  return families
    .map((fam, i) => {
      const th = thresholds[fam],
        share = shares?.[i] || 0;
      return { fam, share, read: th >= 1 ? 0 : Math.max(0, share - th) / (1 - th) };
    })
    .sort((a, b) => b.read - a.read || b.share - a.share);
}
const DEF_EXPECT = {
  runIn: "an eight-man box and the odd run blitz against your inside runs",
  runOut: "defenders setting the edge against your outside runs",
  quick: "press man coverage against your quick game",
  short: "Cover 2 and Tampa 2 sitting on your intermediate throws",
  shot: "two-high shells against your deep shots",
  screen: "man coverage chasing your screens",
};
const OFF_EXPECT = {
  man: "deep shots and play action against your man coverage",
  blitz: "hot throws and shots behind your blitzes",
  box: "throws over the top of your eight-man boxes",
};

/**
 * Halftime/postgame summary of how the opponent adapted. Null when the game had no scout.
 * `userSide` is 0 when the user is the home side (m.a).
 */
export function adaptationSummary(m) {
  const sc = m?.scout;
  if (!sc) return null;
  const offShares = shares(sc.off.tally),
    defShares = shares(sc.def.tally),
    offTop = sharesRead(offShares, OFF_FAMILIES, OFF_THRESHOLD)[0],
    defTop = sharesRead(defShares, DEF_FAMILIES, DEF_THRESHOLD)[0],
    rows = OFF_FAMILIES.map((fam) => {
      const a = sc.halves[0]?.[fam] || [0, 0, 0],
        b = sc.halves[1]?.[fam] || [0, 0, 0];
      return { fam, label: FAMILY_LABEL[fam], first: a[0] ? a[1] / a[0] : null, firstPlays: a[0], second: b[0] ? b[1] / b[0] : null, secondPlays: b[0], countered: a[2] + b[2] };
    })
      .filter((r) => r.countered >= 2)
      .sort((x, y) => y.countered - x.countered)
      .slice(0, 3);
  const q = (sc.quarters || []).map((x) => (x && x[1] ? { ypp: x[0] / x[1], plays: x[1] } : null));
  return {
    notes: sc.notes.map(({ time, text, kind, side }) => ({ time, text, kind, side })),
    countered: sc.fired.off + sc.fired.def,
    offense: { label: predictabilityLabel(offTop.read), top: offTop.share ? { fam: offTop.fam, label: FAMILY_LABEL[offTop.fam], share: offTop.share } : null, countered: sc.fired.off },
    defense: { label: predictabilityLabel(defTop.read), top: defTop.share ? { fam: defTop.fam, label: FAMILY_LABEL[defTop.fam], share: defTop.share } : null, countered: sc.fired.def },
    rows,
    quarters: q,
    prior: sc.prior,
  };
}
const shares = (tally) => {
  const t = total(tally || []);
  return (tally || []).map((x) => (t ? x / t : 0));
};

/* ------------------------------------------------------------------ season memory */
// franchise.adaptive = { v, league: profile, clubs: { [team]: profile } }, profile =
// { off: [weights], def: [weights], at, meetings }. The league profile is the film every club can
// watch (each of the user's games, at half weight); a club's own profile comes from meeting the
// user. Weights decay by WEEK_DECAY per league week and are re-weighted on read, so nothing needs a
// weekly tick. Added lazily: saves without it simply have no film yet.
export const WEEK_DECAY = 0.82,
  RIVAL_WEEK_DECAY = 0.88; // division rivals remember longer
const GAME_WEIGHT = 10,
  FILM_WEIGHT = 5;
const division = (t) => Math.floor(t / 4);
export const weekStamp = (s) => (s.year || 0) * 26 + (s.week || 0) + (s.phase === "playoffs" ? s.franchise?.postseason?.round || 0 : 0) + (s.phase === "offseason" ? 4 : 0);
function ensureAdaptive(s) {
  const f = s.franchise;
  if (!f) return null;
  f.adaptive ??= { v: 1, league: null, clubs: {} };
  f.adaptive.clubs ??= {};
  return f.adaptive;
}
function decayed(p, now, rate) {
  if (!p) return null;
  const k = Math.pow(rate, Math.max(0, now - (p.at ?? now)));
  return { off: p.off.map((x) => x * k), def: p.def.map((x) => x * k), meetings: p.meetings || 0, at: now };
}
function addGame(p, now, rate, offT, defT, weight, meeting) {
  const d = decayed(p, now, rate) || { off: OFF_FAMILIES.map(() => 0), def: DEF_FAMILIES.map(() => 0), meetings: 0, at: now },
    so = shares(offT),
    sd = shares(defT);
  return {
    off: d.off.map((x, i) => r3(x + so[i] * (total(offT) ? weight : 0))),
    def: d.def.map((x, i) => r3(x + sd[i] * (total(defT) ? weight : 0))),
    meetings: d.meetings + (meeting ? 1 : 0),
    at: now,
  };
}
/** After a round: the user's game goes on league film, and his opponent keeps its own notes. */
export function recordScouting(s, results) {
  const user = s.team;
  for (const r of results || []) {
    const sc = r?.match?.scout;
    if (!sc || sc.user !== user || (r.a !== user && r.b !== user)) continue;
    const opp = r.a === user ? r.b : r.a,
      ad = ensureAdaptive(s),
      now = weekStamp(s),
      rate = division(opp) === division(user) ? RIVAL_WEEK_DECAY : WEEK_DECAY;
    ad.league = addGame(ad.league, now, WEEK_DECAY, sc.off.tally, sc.def.tally, FILM_WEIGHT, true);
    ad.clubs[opp] = addGame(ad.clubs[opp], now, rate, sc.off.tally, sc.def.tally, GAME_WEIGHT, true);
  }
}
/** The pregame scouting report a club has on the user: shares per family and a film weight. */
export function priorFor(s, opp) {
  const ad = s?.franchise?.adaptive;
  if (!ad || !Number.isInteger(opp) || opp === s.team) return null;
  const now = weekStamp(s),
    rival = division(opp) === division(s.team),
    own = decayed(ad.clubs?.[opp], now, rival ? RIVAL_WEEK_DECAY : WEEK_DECAY),
    film = decayed(ad.league, now, WEEK_DECAY),
    ownW = rival ? 1.25 : 1;
  const off = OFF_FAMILIES.map((_, i) => (own?.off[i] || 0) * ownW + (film?.off[i] || 0)),
    def = DEF_FAMILIES.map((_, i) => (own?.def[i] || 0) * ownW + (film?.def[i] || 0)),
    w = Math.max(total(off), total(def));
  if (w < 0.5) return null;
  return { off: shares(off).map(r3), def: shares(def).map(r3), w: r3(Math.min(PRIOR_MAX, w * 0.6)), weight: r3(w), meetings: own?.meetings || 0, rival };
}
/** Opponent-analysis lines: what this club expects from the user, and the user's own meter. */
export function scoutingView(s, opp) {
  const p = priorFor(s, opp),
    film = decayed(s?.franchise?.adaptive?.league, weekStamp(s), WEEK_DECAY);
  const meter = (unit, families, th) => {
    if (!film || total(film[unit]) < 1) return { label: "No film yet", read: 0, top: null };
    const t = sharesRead(shares(film[unit]), families, th)[0];
    return { label: predictabilityLabel(t.read), read: r3(t.read), top: { fam: t.fam, label: FAMILY_LABEL[t.fam], share: t.share } };
  };
  const out = { offense: meter("off", OFF_FAMILIES, OFF_THRESHOLD), defense: meter("def", DEF_FAMILIES, DEF_THRESHOLD), expect: [], meetings: p?.meetings || 0, rival: !!p?.rival, strength: p ? r3(Math.min(1, p.w / PRIOR_MAX)) : 0 };
  if (!p) return out;
  const o = sharesRead(p.off, OFF_FAMILIES, OFF_THRESHOLD)[0],
    d = sharesRead(p.def, DEF_FAMILIES, DEF_THRESHOLD)[0];
  if (o.read > 0.05 && DEF_EXPECT[o.fam]) out.expect.push(DEF_EXPECT[o.fam]);
  if (d.read > 0.05 && OFF_EXPECT[d.fam]) out.expect.push(OFF_EXPECT[d.fam]);
  return out;
}
