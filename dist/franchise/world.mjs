import {marketCalendarDate} from './calendar-core.mjs';
import {
  advanceCareerTime,
  dialogueFit,
  dialogueConsequences,
  fanReaction,
} from "./career-systems.mjs";
import { voteCommittee, processRumors } from "./world-events.mjs";
import {
  roster,
  active,
  log,
  requireRole,
  MILLION,
  capLedger,
  makePlayer,
  POS,
  basicContract,
  financeYear,
  playerSnap,
  allowed,
  capWorse,
  periodKey,
  acceleratedDead,
  toPracticeSquad,
  fromPracticeSquad,
} from "./state.mjs";
import { hireStaff } from "./staff.mjs";
import { assertCanAdvance } from "./compliance.mjs";
import { random, clamp } from "../engine/random.mjs";
import { offerScore, proposal } from "./contracts.mjs";
import { depthRank, signingEdge } from "./market.mjs";
import { retireRecord } from "./newgens.mjs";
import { releaseSavings, releaseDeadMoney } from "./blockers.mjs";
// In season the calendar moves a round at a time, so free-agent decisions and waiver claims are
// settled with each round (two market days: every offer made that week reaches its deadline).
// Idempotent per round key; the calendar date itself is not moved.
export function settleMarketRound(s, roundKey) {
  const f = s.franchise;
  f.market.settled ??= [];
  if (s.phase === "offseason" || f.market.settled.includes(roundKey)) return;
  f.market.settled.push(roundKey);
  f.market.settled = f.market.settled.slice(-60);
  for (let i = 0; i < 2; i++) marketDay(s, { calendarManaged: true, compliance: false });
  cpuRosterUpkeep(s);
  frontOfficeUpkeep(s);
}
const GAME_MINIMUM = { QB: 1, RB: 1, WR: 2, TE: 1, OL: 5, DL: 3, LB: 2, CB: 2, S: 2, K: 1 };
// Coordinators (OC/DC careers) have no roster authority, so an injury crisis, a full camp roster
// or a cap overage blocked every game with nothing they could do about it (compliance refuses to
// advance). The club's front office makes those moves instead, under the normal cap rules, and
// reports them in the inbox. Users with roster authority still make every move themselves.
export function frontOfficeUpkeep(s) {
  const f = s.franchise;
  if (allowed(s, "roster") || (s.live && !s.live.finished)) return [];
  const year = financeYear(s),
    moves = [],
    gameDay = (p) => p.status === "active" || p.status === "elevated",
    healthy = (pos) => s.roster.filter((p) => p.pos === pos && gameDay(p) && !p.injury && !p.holdout).length,
    activeN = () => s.roster.filter((p) => p.status === "active").length,
    practiceN = () => s.roster.filter((p) => p.status === "practice").length,
    limit = s.phase === "offseason" ? Math.min(90, f.rules.preseason || 90) : Math.min(53, f.rules.active || 53),
    spare = (p) => p.injury || healthy(p.pos) > (GAME_MINIMUM[p.pos] || 0);
  const release = (p) => {
    const c = f.contracts[p.id];
    if (c && !c.ended) {
      const dead = releaseDeadMoney(s, c);
      c.ended = true;
      (c.transactions ??= []).push({ type: "released", year: s.year, frontOffice: true });
      if (dead > 0) f.dead.push({ playerId: p.id, team: s.team, year, amount: dead, reason: "Release" });
    }
    s.roster = s.roster.filter((q) => q.id !== p.id);
    p.status = "free";
    p.starter = false;
    s.agents.push(p);
    moves.push(`released ${p.name} (${p.pos})`);
  };
  // 1. Get under the cap (with room for any depth signings) using the releases that free the most.
  const holes = Object.entries(GAME_MINIMUM).reduce((n, [pos, min]) => n + Math.max(0, min - healthy(pos) - s.roster.filter((p) => p.pos === pos && p.status === "practice" && !p.injury).length), 0);
  for (let guard = 0; guard < 12 && capLedger(s).room < holes * 0.8 * MILLION; guard++) {
    const best = s.roster
      .filter((p) => !p.starter && f.contracts[p.id])
      .map((p) => ({ p, v: releaseSavings(s, f.contracts[p.id]) }))
      .filter((x) => x.v > 0)
      .sort((a, b) => b.v - a.v)[0];
    if (!best) break;
    release(best.p);
  }
  // 2. Down to the active limit: lowest-rated surplus players to the practice squad, then released.
  for (const p of s.roster.filter((p) => p.status === "active").sort((a, b) => a.ovr - b.ovr)) {
    if (activeN() <= limit) break;
    if (!spare(p) || p.starter) continue;
    if (practiceN() < Math.min(16, f.rules.practice || 16) && !p.injury) {
      toPracticeSquad(s, p); // BUG-010
      moves.push(`moved ${p.name} (${p.pos}) to the practice squad`);
    } else if (!capWorse(capLedger(s).room + releaseSavings(s, f.contracts[p.id]), capLedger(s).room)) release(p);
  }
  // 3. Fill match-day holes: practice squad first, then the best healthy free agent, then a reserve.
  for (const [pos, min] of Object.entries(GAME_MINIMUM))
    for (let guard = 0; healthy(pos) < min && guard < 4; guard++) {
      if (activeN() >= limit) {
        const out = s.roster.filter((p) => p.status === "active" && !p.starter && p.pos !== pos && spare(p)).sort((a, b) => a.ovr - b.ovr)[0];
        if (!out) break;
        if (practiceN() < Math.min(16, f.rules.practice || 16) && !out.injury) {
          toPracticeSquad(s, out); // BUG-010
          moves.push(`moved ${out.name} (${out.pos}) to the practice squad`);
        } else release(out);
      }
      const practice = s.roster.filter((p) => p.pos === pos && p.status === "practice" && !p.injury && !p.holdout).sort((a, b) => b.ovr - a.ovr)[0];
      if (practice) {
        fromPracticeSquad(s, practice); // BUG-010
        moves.push(`promoted ${practice.name} (${pos}) from the practice squad`);
        continue;
      }
      if (capLedger(s).room < 0.8 * MILLION) break;
      let p = s.agents.filter((a) => a.pos === pos && !a.injury).sort((a, b) => b.ovr - a.ovr)[0];
      if (p) s.agents = s.agents.filter((a) => a.id !== p.id);
      else {
        const i = (f.spawnSerial = (f.spawnSerial || 0) + 1);
        p = makePlayer(`reserve-${s.year}-${i}`, pos, s.year * 401 + i);
        p.ovr = Math.min(p.ovr, 68);
      }
      if (capLedger(s).room < Math.round((p.salary || 0.8) * MILLION)) p.salary = 0.8;
      Object.assign(p, { status: "active", starter: false, injury: 0, joined: { team: s.team, year: s.year } });
      p.stats ??= {};
      p.wear ??= { knee: 0, ankle: 0, shoulder: 0, back: 0 };
      p.fitness ??= 100;
      s.roster.push(p);
      f.contracts[p.id] = basicContract(p, s.team, year);
      moves.push(`signed ${p.name} (${pos})`);
    }
  if (moves.length)
    log(s, "Front office roster moves", `With roster decisions outside your remit, the general manager ${moves.join("; ")}.`, "club");
  return moves;
}
// Unsigned free agents who drift out of the league when camps open. Without this the pool grew
// by ~250 players a season (1,800+ after six seasons, about a quarter of the save).
export const FREE_AGENT_POOL = 450;
export function pruneFreeAgents(s, year, limit = FREE_AGENT_POOL) {
  if (s.agents.length <= limit) return [];
  const keepIds = new Set([
    ...(s.franchise.office?.scouting?.shortlist || []),
    ...(s.franchise.market?.offers || []).map((o) => o.playerId),
  ]);
  const value = (p) => p.ovr + Math.max(0, (p.pot || p.ovr) - p.ovr) * (p.age <= 25 ? 0.5 : 0) - Math.max(0, p.age - 30) * 1.5;
  const ranked = s.agents.slice().sort((a, b) => value(b) - value(a)),
    keep = new Set(ranked.slice(0, limit).map((p) => p.id));
  const gone = s.agents.filter((p) => !keep.has(p.id) && !keepIds.has(p.id));
  const goneIds = new Set(gone.map((p) => p.id));
  s.agents = s.agents.filter((p) => !goneIds.has(p.id));
  // Anyone with a real career gets a retirement record (records, Hall of Fame ballots).
  for (const p of gone) if (Object.keys(p.stats || {}).length) retireRecord(s, p, -1, year);
  return gone;
}
// Healthy active players a CPU club keeps at each position: the match-day minimums
// (compliance.gameEligibility) plus a backup, so injuries don't leave a club without a QB or kicker.
export const CPU_DEPTH = { QB: 2, RB: 2, WR: 4, TE: 2, OL: 7, DL: 5, LB: 4, CB: 4, S: 3, K: 1, P: 1 };
// CPU general managers fill holes (promote from the practice squad, sign the best healthy free
// agent, or add a fictional reserve) and keep the active roster at 53. Runs after each settled
// round's market days and when training camp opens. Idempotent once the roster is legal.
export function cpuRosterUpkeep(s) {
  const f = s.franchise,
    year = financeYear(s);
  for (let team = 0; team < f.clubs.length; team++) {
    if (team === s.team || !f.clubs[team]) continue;
    const club = f.clubs[team],
      healthy = (pos) =>
        club.players.filter((p) => p.pos === pos && p.status === "active" && !p.injury && !p.holdout).length;
    for (const [pos, min] of Object.entries(CPU_DEPTH)) {
      for (let guard = 0; healthy(pos) < min && guard < min; guard++) {
        const practice = club.players
          .filter((p) => p.pos === pos && p.status === "practice" && !p.injury)
          .sort((a, b) => b.ovr - a.ovr)[0];
        if (practice) {
          fromPracticeSquad(s, practice); // BUG-010
          continue;
        }
        let p = s.agents
          .filter((a) => a.pos === pos && !a.injury)
          .sort((a, b) => b.ovr - a.ovr)[0];
        if (p) {
          s.agents = s.agents.filter((a) => a.id !== p.id);
          // A depth signing is a one-year minimum-style deal when cap room is short.
          if (capLedger(s, team, year).room < Math.round((p.salary || 0.8) * MILLION)) p.salary = 0.8;
          p.joined = { team, year: s.year };
        } else {
          const i = (f.spawnSerial = (f.spawnSerial || 0) + 1);
          p = makePlayer(`depth-${s.year}-${team}-${i}`, pos, s.year * 523 + team * 71 + i);
          p.salary = 0.8;
        }
        p.status = "active";
        p.starter = false;
        p.injury = 0;
        p.stats ??= {};
        p.wear ??= { knee: 0, ankle: 0, shoulder: 0, back: 0 };
        p.fitness ??= 100;
        club.players.push(p);
        f.contracts[p.id] = basicContract(p, team, year);
      }
    }
    // Back to 53: the lowest-rated surplus players go to the practice squad, then are released.
    const counts = () => {
      const n = {};
      for (const p of club.players) if (p.status === "active" && !p.injury) n[p.pos] = (n[p.pos] || 0) + 1;
      return n;
    };
    let active = club.players.filter((p) => p.status === "active");
    if (active.length <= 53) continue;
    const n = counts();
    for (const p of active.slice().sort((a, b) => a.ovr - b.ovr)) {
      if (active.length <= 53) break;
      const spare = p.injury || (n[p.pos] || 0) > (CPU_DEPTH[p.pos] || 0);
      if (!spare) continue;
      if (!p.injury) n[p.pos]--;
      active = active.filter((q) => q !== p);
      if (club.players.filter((q) => q.status === "practice").length < Math.min(16, f.rules.practice || 16)) {
        toPracticeSquad(s, p, year); // BUG-010
        continue;
      }
      const c = f.contracts[p.id];
      if (c && !c.ended) {
        c.ended = true;
        const amount = acceleratedDead(c, year); // BUG-007: the same rule as cut()
        if (amount) f.dead.push({ team, year, amount, reason: "CPU roster move", playerId: p.id });
      }
      club.players = club.players.filter((q) => q.id !== p.id);
      p.status = "free";
      p.starter = false;
      s.agents.push(p);
    }
  }
}
const teamName = (s, t) => s.franchise.clubs[t]?.identity?.name || (typeof clubs !== "undefined" ? clubs : globalThis.clubs)?.[t]?.[2] || `team ${t + 1}`;
export function marketDay(s, {calendarManaged=false, compliance=true}={}) {
  if (compliance) assertCanAdvance(s);
  let f = s.franchise;
  f.market.day++;
  f.calendar.day++;
  if(!calendarManaged)marketCalendarDate(s);
  processRumors(s, `market:${s.year}:${f.market.day}`);
  if (f.market.day >= 3) f.market.phase = "Open";
  if (f.market.day === 3 && s.phase === "offseason") {
    for (let team = 0; team < 32; team++) {
      for (let p of roster(s, team).slice()) {
        let c = f.contracts[p.id];
        if (c && !c.ended && c.start + c.years <= financeYear(s)) {
          c.ended = true;
          // BUG-007: void-year and restructure charges still to come accelerate on expiry.
          let amount = acceleratedDead(c, financeYear(s));
          if (amount)
            f.dead.push({
              team,
              year: financeYear(s),
              amount,
              reason: "Void-year acceleration",
              playerId: p.id,
            });
          if (team === s.team) s.roster = s.roster.filter((x) => x.id !== p.id);
          else
            f.clubs[team].players = f.clubs[team].players.filter(
              (x) => x.id !== p.id,
            );
          p.status = "free";
          p.starter = false;
          s.agents.push(p);
          f.market.losses.push({ team, player: p.id, value: p.salary });
        }
      }
    }
  }
  let rng = random(s.year * 1009 + f.market.day * 31);
  for (let p of s.agents
    .slice()
    .sort((a, b) => b.ovr - a.ovr)
    .slice(0, 12)) {
    let existing = f.market.offers.filter((o) => o.playerId === p.id);
    for (let j = 0; j < 3; j++) {
      let team = Math.floor(rng() * 32);
      if (team === s.team || existing.some((o) => o.team === team)) continue;
      // Clubs don't bid for a player who would be buried on their depth chart.
      if (depthRank(s, p, team) > ({ QB: 3, K: 2, P: 2 }[p.pos] ?? 7)) continue;
      let c = proposal(s, p, {
        annual: Math.max(0.8, p.salary * (0.9 + rng() * 0.5)),
        years: 2 + Math.floor(rng() * 3),
        bonus: p.salary * 0.5,
        guaranteed: p.salary * 0.8,
      });
      c.team = team;
      if (capLedger(s, team).room >= c.base[0] + c.bonus / c.prorate)
        f.market.offers.push({
          id: `cpu-${p.id}-${team}`,
          playerId: p.id,
          team,
          contract: c,
          close: f.market.day + 1,
        });
    }
  }
  if (f.market.phase === "Open") {
    let closing = new Set(
      f.market.offers
        .filter((o) => o.close <= f.market.day)
        .map((o) => o.playerId),
    );
    for (let id of closing) {
      let p = s.agents.find((p) => p.id === id);
      if (!p) continue;
      let offers = f.market.offers
        .filter((o) => o.playerId === id)
        .sort((a, b) => offerScore(s, p, b) - offerScore(s, p, a));
      let winning = offers.find(
        (o) =>
          capLedger(s, o.team).room >=
            o.contract.base[0] + o.contract.bonus / o.contract.prorate &&
          (roster(s, o.team).filter((p) => p.status === "active").length <
            (s.phase === "offseason" ? 90 : 53) ||
            (o.team !== s.team &&
              roster(s, o.team).some((q) => q.status === "active" && !q.starter && q.ovr < p.ovr))),
      );
      if (winning) {
        if (
          winning.team !== s.team &&
          roster(s, winning.team).filter((q) => q.status === "active").length >=
            (s.phase === "offseason" ? 90 : 53)
        ) {
          // The release must open an active-roster spot: cutting a practice-squad or reserve
          // player instead left CPU clubs at 54–57 active players in season.
          let released = roster(s, winning.team)
              .filter((q) => q.status === "active" && !q.starter)
              .sort((a, b) => a.ovr - b.ovr)[0],
            old = f.contracts[released.id];
          f.clubs[winning.team].players = f.clubs[winning.team].players.filter(
            (q) => q.id !== released.id,
          );
          if (old && !old.ended) {
            old.ended = true;
            f.dead.push({
              team: winning.team,
              year: financeYear(s),
              amount: acceleratedDead(old, financeYear(s)), // BUG-007
              reason: "CPU release",
              playerId: released.id,
            });
          }
          released.status = "free";
          s.agents.push(released);
        }
        p.status = "active";
        p.stats ??= {};
        p.wear ??= { knee: 0, ankle: 0, shoulder: 0, back: 0 };
        p.fitness ??= 100;
        p.starter = false;
        p.salary = winning.contract.base[0] / MILLION;
        p.joined = { team: winning.team, year: s.year };
        roster(s, winning.team).push(p);
        f.contracts[id] = winning.contract;
        s.agents = s.agents.filter((x) => x.id !== id);
        f.market.gains.push({
          team: winning.team,
          player: id,
          value: p.salary,
        });
        log(
          s,
          winning.team === s.team
            ? "Free agent signed"
            : "Free agency agreement",
          `${p.name} accepted the ${teamName(s, winning.team)} offer; $${(winning.contract.base[0] / MILLION).toFixed(1)}M annual base.`,
          // Other clubs' signings go to League snapshot → Transactions, not your inbox.
          winning.team === s.team ? "club" : "league-move",
          winning.team === s.team
            ? { kind: "transaction", type: "signing", incoming: [playerSnap(p)], terms: [{ label: "Annual base", value: `${(winning.contract.base[0] / MILLION).toFixed(1)}M` }, { label: "Years", value: String(winning.contract.years ?? winning.contract.base.length) }, ...(winning.contract.bonus ? [{ label: "Signing bonus", value: `${(winning.contract.bonus / MILLION).toFixed(1)}M` }] : [])] }
            : null,
        );
      }
      // Tell the user why their own bid did not land.
      const ours = offers.find((o) => o.team === s.team);
      if (ours && winning?.team !== s.team) {
        const eligible = capLedger(s).room >= ours.contract.base[0] + ours.contract.bonus / ours.contract.prorate && roster(s).filter((q) => q.status === "active").length < (s.phase === "offseason" ? 90 : 53);
        log(s, "Free agent signed elsewhere", !eligible ? `Your offer to ${p.name} lapsed: when he decided you no longer had the cap room or an active-roster spot to sign him.` : winning ? `${p.name} chose the ${teamName(s, winning.team)}. ${(() => { const edge = signingEdge(s, p, winning.team, s.team); return edge.length ? `Beyond the money, what swung it: ${edge.slice(0, 2).join(" and ")}.` : "Their offer was stronger on money and guarantees."; })()} More guaranteed money or a clearer role would have helped.` : `${p.name} turned down every offer for now.`);
      }
      f.market.offers = f.market.offers.filter((o) => o.playerId !== id);
    }
  }
  for (let w of f.waivers.filter((w) => w.day <= f.market.day)) {
    let order = w.claims.sort((a, b) => s.teams[a].w - s.teams[b].w),
      winner = order.find(
        (t) =>
          active(s, t).filter((p) => p.status === "active").length <
            (s.phase === "offseason" ? 90 : 53) &&
          capLedger(s, t).room > w.player.salary * MILLION,
      );
    if (winner !== undefined) {
      w.player.status = "active";
      roster(s, winner).push(w.player);
      f.contracts[w.player.id] = basicContract(
        w.player,
        winner,
        financeYear(s),
      );
      log(
        s,
        "Waiver awarded",
        `${w.player.name} claimed by the ${teamName(s, winner)}.`,
      );
    } else {
      w.player.status = "free";
      s.agents.push(w.player);
    }
    f.waivers = f.waivers.filter((x) => x !== w);
  }
  if(!calendarManaged)for (let c of f.clubs)
    for (let p of c.stadium.projects) {
      p.remaining--;
      if (p.remaining === 0) {
        c.stadium[p.area] = (c.stadium[p.area] || 0) + p.gain;
        log(s, "Facility project completed", p.name);
      }
    }
}
export function meeting(s, id, tone) {
  requireRole(s, "media");
  let p = s.roster.find((p) => p.id === id);
  if (!p) throw Error("Player unavailable.");
  p.meetingWeek ??= "";
  // BUG-002: one meeting per player per week, playoff round or offseason week (not per s.week).
  let key = periodKey(s);
  if (p.meetingWeek === key)
    throw Error("Already met with this player this week.");
  p.meetingWeek = key;
  let delta = dialogueFit(p, tone, { injured: !!p.injury });
  dialogueConsequences(s, {
    person: p,
    tone,
    delta,
    key: `${key}:${id}:meeting`,
  });
  p.morale = clamp(p.morale + delta, 20, 99);
  s.morale = clamp(s.morale + Math.round(delta / 3), 35, 99);
  if (tone === "Support") {
    p.holdout = false;
    if (p.morale >= 55) p.tradeDemand = false;
  }
  log(
    s,
    "Player meeting",
    `${p.name}: ${tone}. Morale ${delta > 0 ? "+" : ""}${delta}.`,
    "club",
    { kind: "effects", lead: `You met ${p.name} one-on-one: ${String(tone).toLowerCase()}.`, groups: [{ name: p.name, playerId: p.id, rows: [{ label: "Morale", delta }, { label: "Team morale", delta: Math.round(delta / 3) }] }] },
  );
}
export function stadiumProject(s, area, funding) {
  requireRole(s, "stadium");
  let c = s.franchise.clubs[s.team],
    stadium = c.stadium,
    cost =
      area === "condition"
        ? 60 * MILLION
        : area === "capacity"
          ? 250 * MILLION
          : 35 * MILLION;
  if (stadium.projects.some((p) => p.remaining > 0))
    throw Error("Complete the current construction project first.");
  if (funding === "Public") {
    if (c.fanApproval < 55 || stadium.condition > 85)
      throw Error(
        "The council rejected public funding. Consider private financing.",
      );
    cost = Math.round(cost * 0.55);
    c.fanApproval -= 5;
  }
  if (c.cash < cost) throw Error("Not enough ownership cash.");
  c.cash -= cost;
  stadium.projects.push({
    name: `${area} upgrade`,
    area,
    gain:
      area === "condition"
        ? 20
        : area === "capacity"
          ? 8000
          : 1,
    remaining: 3,
    cost,
    funding,
  });
  log(
    s,
    "Facility project approved",
    `Construction begins with ${funding.toLowerCase()} funding.`,
  );
}
export function relocate(s, city, name) {
  requireRole(s, "stadium");
  if (s.phase !== "offseason")
    throw Error("Relocation applications are reviewed in the offseason.");
  let c = s.franchise.clubs[s.team];
  if (c.stadium.condition > 50 && c.fanApproval > 45)
    throw Error("The league sees no sufficient case for relocation.");
  if (!city?.trim() || !name?.trim())
    throw Error("Enter a city and team name.");
  if (c.cash < 400 * MILLION)
    throw Error("Relocation requires $400M in available cash.");
  c.cash -= 400 * MILLION;
  c.stadium.capacity = 65000;
  c.stadium.city = city.trim().slice(0, 40);
  c.stadium.name = city.trim() + " Stadium";
  c.stadium.condition = 95;
  c.rebrand = {
    city: city.trim().slice(0, 40),
    name: name.trim().slice(0, 40),
  };
  c.fanApproval = 55;
  log(
    s,
    "Relocation approved",
    `${c.rebrand.name} will play in ${c.rebrand.city}. Division membership is retained pending a league realignment vote.`,
  );
}
export function vote(s, proposal, vote) {
  return voteCommittee(s, proposal, vote);
}
export function forceEvent(s, type) {
  let f = s.franchise,
    c = f.clubs[s.team],
    p = s.roster.slice().sort((a, b) => b.ovr - a.ovr)[0];
  if (["Holdout", "Trade demand"].includes(type) && !p)
    throw Error("No rostered player is available for this event.");
  if (type === "Holdout") {
    p.holdout = true;
    p.morale = 40;
    log(
      s,
      "Contract holdout",
      `${p.name} is unhappy with his contract and will miss preparation until addressed.`,
      "drama",
    );
  } else if (type === "Trade demand") {
    p.tradeDemand = true;
    p.morale -= 10;
    log(
      s,
      "Trade demand",
      `${p.name} requests a move. Meet with him or open trade talks.`,
      "drama",
    );
  } else if (type === "League investigation") {
    c.cash -= 5 * MILLION;
    (f.futurePicks ??= []).push({
      year: s.year + 2,
      team: s.team,
      round: 3,
      forfeited: true,
      source: "Sanction",
    });
    log(
      s,
      "League sanction",
      "A league tampering investigation resulted in a $5M fine and forfeiture of a future third-round pick.",
      "sanction",
    );
  } else if (type === "Ownership sale") {
    c.owner = {
      name: "New Investment Group",
      trait: ["Patient Rebuilder", "Meddler", "Win-Now", "Penny-Pincher"][
        (s.year + s.week) % 4
      ],
      age: 45,
      patience: 50,
    };
    c.cash += 150 * MILLION;
    log(
      s,
      "Ownership changes hands",
      `New ownership brings a ${c.owner.trait} approach.`,
      "ownership",
    );
  } else if (type === "Locker room leak") {
    c.fanApproval -= 5;
    s.morale = Math.max(35, s.morale - 5);
    log(
      s,
      "Locker room leak",
      "An internal disagreement reached the media. A team meeting may restore trust.",
      "drama",
    );
  }
}
export function weekly(s) {
  let f = s.franchise,
    rng = random(s.year * 701 + s.week * 101),
    intensity = f.preparation.intensity / 100,
    c = f.clubs[s.team];
  f.scoutPoints = Math.min(20, (f.scoutPoints || 0) + 5);
  f.preparation.familiarity = clamp(
    f.preparation.familiarity + Math.round(intensity * 5),
    0,
    100,
  );
  for (let p of s.roster) {
    if (p.status === "elevated") p.status = "practice";
    if (p.holdout) continue;
    for (let part of Object.keys(p.wear)) {
      p.wear[part] = clamp(
        p.wear[part] + intensity * 5 - (1 - intensity) * 7 - c.stadium.medical,
        0,
        100,
      );
    }
    p.fitness = clamp((p.fitness || 100) + 20 - intensity * 15, 45, 100);
    if (
      !p.injury &&
      rng() <
        intensity *
          0.025 *
          (p.progression?.load === "Intensive"
            ? 1.6
            : p.progression?.load === "Light"
              ? 0.5
              : 1) *
          (p.progression?.rehab ? 1.4 : 1)
    ) {
      p.injury = 2 + Math.floor(rng() * 3);
      p.medical = {
        bodyPart: ["knee", "ankle", "shoulder", "back"][Math.floor(rng() * 4)],
        diagnosis: "Practice strain",
        weeks: p.injury,
      };
    }
  }
  for (let p of s.roster.filter(
    (p) => p.status === "practice" && !p.protected && p.ovr >= 75,
  )) {
    if (rng() < 0.12) {
      let team = f.clubs.find(
        (t) =>
          t.id !== s.team &&
          t.players.filter((p) => p.status === "active").length <
            (s.phase === "offseason" ? 90 : 53) &&
          capLedger(s, t.id).room > p.salary * MILLION,
      );
      if (team) {
        let old = f.contracts[p.id];
        old.ended = true;
        // BUG-007: he leaves under a new contract, so only bonus charges accelerate.
        let amount = acceleratedDead(old, financeYear(s), { guarantees: false });
        f.dead.push({
          team: s.team,
          year: financeYear(s),
          amount,
          reason: "Practice-squad poaching",
          playerId: p.id,
        });
        s.roster = s.roster.filter((q) => q.id !== p.id);
        p.status = "active";
        team.players.push(p);
        f.contracts[p.id] = basicContract(p, team.id, financeYear(s));
        log(
          s,
          "Practice-squad player signed away",
          p.name + " accepted an active-roster opportunity.",
        );
      }
    }
  }
  for (let p of s.roster) p.protected = false;
  let ticketDemand = clamp(
      1.15 - c.stadium.ticket / 300 + c.fanApproval / 250,
      0.3,
      1,
    ),
    revenue =
      c.stadium.capacity *
      ticketDemand *
      (c.stadium.ticket + c.stadium.concessions * 0.65) *
      100;
  c.cash += Math.round(revenue + c.stadium.luxury / 18) - 4 * MILLION;
  c.attendance = ticketDemand;
  c.stadium.condition = Math.max(1, c.stadium.condition - 0.3);
  if (rng() < 0.18)
    forceEvent(
      s,
      ["Holdout", "Trade demand", "Locker room leak"][Math.floor(rng() * 3)],
    );
  if (c.owner.age > 78 || c.cash < 0) forceEvent(s, "Ownership sale");
  for (let t of f.clubs) t.owner.age += 1 / 52;
  log(
    s,
    "Weekly review",
    `Preparation familiarity ${f.preparation.familiarity}%; attendance ${(ticketDemand * 100).toFixed(0)}%.`,
  );
}
export function hire(s, candidate) {
  if (!candidate) throw Error("Staff candidate unavailable.");
  return hireStaff(s, candidate.role, candidate.id);
}
export function buySkill(s, skill) {
  let c = s.franchise.career;
  if (!Object.hasOwn(c.skills, skill) || c.xp < 100)
    throw Error("A skill point costs 100 XP.");
  c.xp -= 100;
  c.skills[skill]++;
  log(
    s,
    "Career development",
    `${skill} skill improved to level ${c.skills[skill]}.`,
  );
}

export function careerInterview(s) {
  throw Error(
    "Open your career dossier to review invitations and complete an ownership interview.",
  );
}
