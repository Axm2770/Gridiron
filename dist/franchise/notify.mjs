// Notifications: one priority model for every inbox message, news event and live alert.
//
//   Urgent     blocks progress or will cost you soon: decisions due now, the press conference,
//              cap/roster compliance that stops the next game, a new injury to a starter before
//              a game, a trade offer that expires this round, board ultimatums.
//   Important  significant but not blocking: trade offers, contract and medical decisions,
//              ownership news, your awards, events in the next seven days (deadline, combine,
//              free agency, draft), contracts that end this league year.
//   General    league news, rumours about other clubs, routine reports and your own receipts.
//
// The tables below are the single source of truth (docs/architecture-audit.md, "Notifications").
// Messages keep their legacy `priority` field ("urgent" | "important" | "normal") so older code
// and saves read the same values; this module sets it from the tier. Alerts are derived from the
// live state on every call and are never stored, so they cannot go stale or contradict the game.
// Domain module: no DOM. UI lives in notify-ui.mjs.
import * as S from "./state.mjs";
import { complianceReport } from "./compliance.mjs";
import { medicalBoard } from "./medical.mjs";
import { leagueDates, ensureCalendar, dayNumber } from "./calendar-core.mjs";

export const TIERS = ["urgent", "important", "general"];
export const TIER_INFO = {
  urgent: { label: "Urgent", stored: "urgent", rank: 0, tone: "bad" },
  important: { label: "Important", stored: "important", rank: 1, tone: "warn" },
  general: { label: "General", stored: "normal", rank: 2, tone: "" },
};
// "high" was written by press consequences before this model existed (BUG-028).
export const tierOfPriority = (p) => (p === "urgent" ? "urgent" : p === "important" || p === "high" ? "important" : "general");
const stored = (tier) => TIER_INFO[tier]?.stored || "normal";

// Preference categories (Settings → News & workflow). They mute non-urgent information in the
// inbox; they never hide a decision, a task or an urgent item.
export const PREF_CATEGORIES = [
  ["medical", "Medical updates", "Injury reports, treatment outcomes and returns."],
  ["practice", "Practice reports", "Weekly practice standouts."],
  ["scouting", "Scouting reports", "Formal scout reports and combine results."],
  ["league", "League news", "Season milestones, awards ballots, committee votes and Hall of Fame news."],
  ["receipts", "Your own transactions", "Confirmations of moves you made yourself. They arrive already read."],
  ["career", "Career and reputation", "How the league sees your work as a coach."],
];
export const DEFAULT_PREFERENCES = {
  pauseOnUrgent: true, // legacy; urgent decisions always pause the calendar (BUG-031)
  newsFrequency: "Normal",
  quiet: false,
  nudges: true,
  categories: Object.fromEntries(PREF_CATEGORIES.map(([k]) => [k, true])),
};
export function ensurePreferences(o) {
  const p = (o.preferences = { ...DEFAULT_PREFERENCES, ...(o.preferences || {}) });
  p.categories = { ...DEFAULT_PREFERENCES.categories, ...(p.categories || {}) };
  p.quiet = !!p.quiet;
  p.nudges = p.nudges !== false;
  return p;
}

/* ------------------------------------------------------------------ sources */
// Every message carries `nsrc`, a key into SOURCES.
//   tier     "urgent" | "important" | "general" | "stored" (the poster decides from the state it
//            just read, e.g. a checkpoint met or missed) | (s, m) => tier
//   pref     preference category that may mute it (null: never muted)
//   mail     event-derived: deliver to the inbox (default true)
//   story    event-derived: publish in the News (default true)
//   filed    arrives already read (receipts of the user's own actions)
//   screens  routes where a contextual nudge may point at it
//   resolve  (s, m) => outcome string once the matter is settled elsewhere (auto-close)
const starterOf = (s, m) => s.roster.find((p) => p.id === m.playerId)?.starter;
const ownPlayer = (s, id) => s.roster.find((p) => p.id === id);
export const SOURCES = {
  // Decisions (status "pending"; auto-answered with option A at the due round if ignored).
  "decision.expectations": { tier: "important", pref: null, screens: [] },
  "decision.role": { tier: "important", pref: null, screens: ["Roster"] },
  "decision.leadership": { tier: "important", pref: null, screens: [] },
  "decision.recovery": { tier: "important", pref: null, screens: ["Medical"] },
  "decision.social": { tier: "urgent", pref: null, screens: [] },
  "decision.team": { tier: "urgent", pref: null, screens: [] },
  "decision.board": { tier: "urgent", pref: null, screens: ["Boardroom"] },
  "decision.teamMeeting": { tier: "urgent", pref: null, screens: ["Locker room"] },
  "decision.seasonReview": { tier: "important", pref: null, screens: ["Boardroom"] },
  // Locker-room drama (holdout, trade demand, leak): urgent decisions that close when the cause ends.
  drama: {
    tier: "urgent",
    pref: null,
    screens: ["Contracts", "Roster"],
    resolve(s, m) {
      const p = m.playerId && ownPlayer(s, m.playerId);
      if (!p) return null;
      if (/holdout/i.test(m.title) && !p.holdout) return `${p.name} has ended his holdout.`;
      if (/trade demand/i.test(m.title) && !p.tradeDemand) return `${p.name} has withdrawn his trade request.`;
      return null;
    },
  },
  // Game-day and promises.
  interview: { tier: "urgent", pref: null, screens: ["Matchday", "Overview"] },
  promise: { tier: "urgent", pref: null, screens: ["Roster"] },
  // Ownership.
  "board.memo": { tier: "important", pref: null, screens: ["Boardroom"] },
  "board.checkpoint": { tier: "stored", pref: null, screens: ["Boardroom"] },
  "board.warning": { tier: "urgent", pref: null, screens: ["Boardroom"] },
  ownership: { tier: "important", pref: null, screens: ["Boardroom"] },
  // Market: AI trade offers expire at the deadline; urgent in the round they expire.
  offer: {
    tier(s, m) {
      const o = offerOf(s, m);
      return o && o.expires - s.week <= 1 ? "urgent" : "important";
    },
    pref: null,
    story: false,
    screens: ["Market"],
    resolve(s, m) {
      const desk = s.franchise.tradeDesk;
      if (!m.ref?.id) return desk?.offers?.some((o) => o.status === "open" && o.expires > s.week && s.phase === "season") ? null : "This offer is no longer open.";
      const o = desk?.offers?.find((x) => x.id === m.ref.id);
      if (o?.status === "accepted") return "You accepted this offer.";
      if (o?.status === "declined") return "You declined this offer.";
      if (!o || s.phase !== "season" || s.week >= o.expires) return "The offer expired at the trade deadline.";
      return null;
    },
  },
  "market.result": { tier: "important", pref: null, story: false, screens: ["Market"] },
  // Media reports: about your club they are important and answerable on the League desk; about
  // other clubs they are news only (no inbox mail).
  rumor: {
    // The opening report and a confirmation about your club are important; denials are news.
    tier: (s, m) => (m.ref?.team === s.team && !/^Rumor update$|^A situation settles$/.test(m.title) ? "important" : "general"),
    pref: null,
    mail: (s, e) => e.ref?.team === s.team || e.ref?.team === undefined,
    screens: ["League desk"],
    resolve(s, m) {
      // Only the opening report waits for an answer; updates and confirmations are news.
      if (!m.ref?.id || m.ref.team !== s.team || !/^Around the league: /.test(m.title)) return null;
      const r = s.franchise.world?.rumors?.find((x) => x.id === m.ref.id);
      if (!r) return null;
      return r.response ? `You responded: ${r.response}.` : ["Denied", "Resolved"].includes(r.status) ? "The report has settled." : null;
    },
  },
  // Medical: one thread per injury, updated in place (see newsroom.syncOffice).
  // Important while a starter is out; the return and depth injuries are general.
  "medical.thread": { tier: (s, m) => (starterOf(s, m) && ownPlayer(s, m.playerId)?.injury > 0 ? "important" : "general"), pref: "medical", screens: ["Medical"] },
  "medical.event": { tier: "general", pref: "medical", story: false, screens: ["Medical"] },
  "medical.setback": { tier: (s, m) => (starterOf(s, m) ? "important" : "general"), pref: "medical", screens: ["Medical"] },
  practice: { tier: "general", pref: "practice", screens: ["Development"] },
  scouting: { tier: "general", pref: "scouting", screens: ["Draft"] },
  combine: { tier: "stored", pref: "scouting", screens: ["Draft"] },
  press: { tier: "stored", pref: null, screens: ["Locker room"] },
  honors: { tier: "important", pref: null, screens: [] },
  hof: { tier: "stored", pref: "league", screens: [] },
  staff: { tier: "important", pref: null, screens: ["Staff"] },
  "career.key": { tier: "important", pref: null, screens: [] },
  career: { tier: "general", pref: "career", screens: [] },
  "league.key": { tier: "important", pref: null, screens: ["Roster"] },
  league: { tier: "general", pref: "league", screens: [] },
  receipt: { tier: "general", pref: "receipts", filed: true, story: false, screens: [] },
  "receipt.public": { tier: "general", pref: "receipts", filed: true, screens: [] },
  conversation: { tier: "general", pref: "receipts", filed: true, screens: [] },
  // Unclassified: keep the poster's own priority (event mail is posted as "normal").
  club: { tier: "stored", pref: null, screens: [] },
  dev: { tier: "stored", pref: null, screens: [] },
};

// Event titles (S.log) → source. First match wins.
const RECEIPTS_PRIVATE = /^(Lineup change|Offer submitted|Staff search opened|Interview completed|Waiver claim filed|Scout hired|Medical staff hire|Roster designation|Roster trimmed|Contract restructured|Player meeting|Trade proposal rejected|Club responds to speculation|Database imported|Position change|GM depth report|Career development)$/;
const RECEIPTS_PUBLIC = /^(Trade agreed|Draft selection|Draft trade|Contract extension agreed|Coaching appointment|Staff departure|Player waived|Tag applied|Facility project approved|Relocation approved|Fans react)$/;
export const EVENT_RULES = [
  [(e) => e.kind === "drama" && /^(Contract holdout|Trade demand|Locker room leak)$/.test(e.title), "drama"],
  [(e) => e.title === "Trade offer received", "offer"],
  [(e) => /^(Injury aggravated|Surgical complication)$/.test(e.title), "medical.setback"],
  [(e) => /^(Medical report|Cleared to return|Treatment decided|Medical staff decision)$/.test(e.title), "medical.event"],
  [(e) => /^Around the league: |^Rumor update$|^(Holdout|Trade buzz|Coaching hot seat) confirmed$|^A situation settles$/.test(e.title), "rumor"],
  [(e) => RECEIPTS_PRIVATE.test(e.title), "receipt"],
  [(e) => RECEIPTS_PUBLIC.test(e.title), "receipt.public"],
  [(e) => /^Conversation: /.test(e.title), "conversation"],
  [(e) => /^(Free agent signed elsewhere|Practice-squad player signed away|Front office roster moves|Waiver awarded)$/.test(e.title), "market.result"],
  [(e) => /^(League sanction|Ownership changes hands|Ownership: )/.test(e.title), "ownership"],
  [(e) => e.title === "Head-coaching interest", "career.key"],
  [(e) => /^(Respect across the league|A new chapter|A coaching comparison: )|\?$/.test(e.title), "career"],
  [(e) => e.title === "Training camp opens", "league.key"],
  [(e) => /^(The postseason begins|Championship decided|The awards ballot is sealed|Competition Committee vote|NFL roster database loaded|Draft compensation awarded|Coaching retirement|Facility project completed|Bulletin-board material)$/.test(e.title) || e.kind === "league-move", "league"],
];
export function eventSource(e) {
  for (const [test, id] of EVENT_RULES) if (test(e)) return id;
  return "club";
}
const DECISION_SOURCES = { expectations: "decision.expectations", role: "decision.role", leadership: "decision.leadership", recovery: "decision.recovery", social: "decision.social", team: "decision.team", contract: "drama", boardMeeting: "decision.board", teamMeeting: "decision.teamMeeting", seasonReview: "decision.seasonReview" };
const KEY_SOURCES = [
  [/^interview-/, "interview"],
  [/^promise-/, "promise"],
  [/^injury-/, "medical.thread"],
  [/^training-/, "practice"],
  [/^expectations-/, "board.memo"],
  [/^checkpoint-/, "board.checkpoint"],
  [/^final-warning-/, "board.warning"],
  [/^combine-/, "combine"],
  [/^hof-class-/, "hof"],
  [/^honors-/, "honors"],
  [/^press-/, "press"],
  [/^staff-(retire|interim)-/, "staff"],
  [/^coach-growth-/, "career"],
  [/^dev-/, "dev"],
];
// Classify a message (new or from an older save).
export function messageSource(m) {
  if (m.nsrc && SOURCES[m.nsrc]) return m.nsrc;
  const key = String(m.key || "");
  if (/^event-/.test(key)) {
    // Event mail: the drama decision type wins (holdout → contract), otherwise the title rules.
    const id = eventSource({ title: m.title || "", kind: m.decision ? "drama" : "" });
    return id === "club" && m.decision ? DECISION_SOURCES[m.decision] || "club" : id;
  }
  if (m.decision && DECISION_SOURCES[m.decision]) return DECISION_SOURCES[m.decision];
  for (const [re, id] of KEY_SOURCES) if (re.test(key)) return id;
  if (m.interview) return "interview";
  if (m.promiseKey) return "promise";
  if (m.data?.kind === "scouting" || /^Scouting report: /.test(m.title || "")) return "scouting";
  return "club";
}
export const sourceSpec = (m) => SOURCES[messageSource(m)] || SOURCES.club;
function offerOf(s, m) {
  return m.ref?.id ? s.franchise.tradeDesk?.offers?.find((o) => o.id === m.ref.id && o.status === "open") : null;
}
// The source decides the tier; the poster's own priority (kept as `postedTier`) can only raise it,
// e.g. a recovery talk the poster marks urgent. "stored" sources use the posted priority as is.
const higher = (a, b) => (TIER_INFO[a].rank <= TIER_INFO[b].rank ? a : b);
export function tierOf(s, m) {
  const spec = sourceSpec(m),
    t = typeof spec.tier === "function" ? spec.tier(s, m) : spec.tier,
    posted = m.postedTier || tierOfPriority(m.priority);
  return TIERS.includes(t) ? higher(t, posted) : posted;
}

// Called by postMessage on every new message: classify, set the stored priority, file receipts.
export function stampMessage(s, m) {
  m.nsrc = messageSource(m);
  m.postedTier = tierOfPriority(m.priority);
  m.priority = stored(tierOf(s, m));
  if (SOURCES[m.nsrc]?.filed) m.read = true;
  return m;
}

/* ------------------------------------------------------------- task state */
export const isTask = (m) => m.status === "pending" || (m.interview && m.status !== "closed") || (m.promiseKey && m.status !== "closed");
// Open: still asks for something (a task) or has not been read, and has not been closed.
export const isOpen = (m) => m.status !== "closed" && (isTask(m) || !m.read);
const office = (s) => s.franchise.office || { messages: [], preferences: {} };

// Muted by preferences? Urgent items and tasks never are.
export function suppressed(s, m) {
  const o = office(s),
    p = o.preferences || {},
    tier = tierOf(s, m);
  if (tier === "urgent" || isTask(m)) return false;
  const pref = sourceSpec(m).pref;
  if (pref && p.categories && p.categories[pref] === false) return true;
  return !!p.quiet && tier === "general";
}
export const visibleMessages = (s) => office(s).messages.filter((m) => m.team === undefined || m.team === s.team).filter((m) => !suppressed(s, m));

// Auto-close, re-tier and migrate. Idempotent; runs at the end of every syncOffice.
export function settleMessages(s) {
  const o = s.franchise.office;
  if (!o) return 0;
  let closed = 0;
  for (const m of o.messages) {
    if (!m.nsrc) m.nsrc = messageSource(m);
    if (!m.postedTier) m.postedTier = tierOfPriority(m.priority); // older saves: their priority is the floor
    const spec = SOURCES[m.nsrc] || SOURCES.club;
    if (m.status !== "closed" && m.team === s.team) {
      let outcome = spec.resolve ? spec.resolve(s, m) : null;
      // A decision about a player who has left the club no longer needs an answer.
      if (!outcome && m.status === "pending" && m.playerId && !ownPlayer(s, m.playerId) && !["decision.expectations", "decision.team", "decision.board", "decision.teamMeeting", "decision.seasonReview"].includes(m.nsrc))
        outcome = "The player has left the club; no response is needed.";
      if (outcome) {
        m.status = "closed";
        m.read = true;
        m.outcome = outcome;
        m.closedStep = o.step;
        closed++;
      }
    }
    m.priority = stored(tierOf(s, m));
  }
  return closed;
}

/* ------------------------------------------------------------------ alerts */
// Live alerts, derived from the state each time. `screens` are the routes a contextual nudge
// appears on; `own` are screens that already show the same thing natively (no duplicate strip).
const nameOf = (s, t) => globalThis.clubs?.[t]?.[2] || s.franchise.clubs?.[t]?.identity?.name || `Team ${t + 1}`;
const list = (names, n = 3) => (names.length <= n ? names.join(", ") : `${names.slice(0, n).join(", ")} and ${names.length - n} more`);
const DAY_LABEL = (iso) => new Date(dayNumber(iso) * 86400000).toLocaleDateString("en-US", { timeZone: "UTC", month: "short", day: "numeric" });
function nextGame(s) {
  if (s.phase === "season") return s.schedule?.[s.week]?.find((g) => g.a === s.team || g.b === s.team) || null;
  if (s.phase === "playoffs") return s.playoffs?.rounds?.at(-1)?.find((g) => (g.a === s.team || g.b === s.team) && !g.score) || null;
  return null;
}
export function expiringContracts(s) {
  const contracts = s.franchise.contracts || {};
  return s.roster
    .filter((p) => {
      const c = contracts[p.id];
      return c && !c.ended && c.team === s.team && p.status !== "practice" && c.start + c.years <= s.year + 1;
    })
    .sort((a, b) => (b.ovr ?? 0) - (a.ovr ?? 0));
}
// Calendar dates within the next seven days, as the Calendar shows them.
const DATE_EVENTS = [
  ["combine", "Scouting Combine", "Draft", "draft"],
  ["tampering", "Legal tampering opens", "Market", "market"],
  ["freeAgency", "Free agency opens", "Market", "market"],
  ["draft", "NFL Draft", "Draft", "draft"],
];
export function alerts(s) {
  const out = [],
    add = (a) => out.push({ kind: "alert", blocks: false, screens: [], own: [], ...a });
  // 1. Compliance that stops the next game or the calendar.
  let issues = [];
  try {
    issues = complianceReport(s, { game: s.phase !== "offseason" }).issues;
  } catch {}
  for (const i of issues)
    add({ id: `cmp-${i.code}`, tier: "urgent", blocks: true, source: "compliance", title: i.message, detail: `${i.area}: the calendar stops before your next game until this is fixed.`, route: i.route, screens: [i.route, "Overview", "Matchday"], own: ["Overview", "Calendar"], issue: i });
  // 2. Injured starters before the next game (the depth chart fills in with the next healthy player).
  const game = nextGame(s);
  if (game && !s.live) {
    const out_ = s.roster.filter((p) => p.starter && p.injury > 0 && p.status !== "ir"),
      at = S.seasonWeek(s),
      cases = s.franchise.medical?.cases || {},
      fresh = out_.filter((p) => {
        const c = cases[p.id];
        return c && c.opened && c.opened.year === s.year && (c.opened.at ?? c.opened.week) === at;
      });
    if (out_.length) {
      const opp = game.a === s.team ? game.b : game.a;
      add({
        id: `starters-${s.year}-${at}`,
        tier: fresh.length ? "urgent" : "important",
        source: "starters",
        title: `${out_.length === 1 ? "Injured starter" : `${out_.length} injured starters`} before ${nameOf(s, opp)}: ${list(out_.map((p) => `${p.name} (${p.realPosition || p.pos})`))}`,
        detail: "The next healthy player at each spot starts in his place. Check the depth chart before kickoff.",
        route: "Game plan",
        screens: ["Matchday", "Game plan", "Roster", "Medical", "Overview"],
        players: out_.map((p) => p.id),
      });
    }
  }
  // 3. Treatment decisions the medical staff will make for you after the next round.
  try {
    const decisions = s.franchise.medical ? medicalBoard(s).decisions : [];
    if (decisions.length)
      add({
        id: `medical-${decisions.map((c) => c.playerId).join("-")}`,
        tier: "important",
        source: "medical",
        title: `Treatment ${decisions.length === 1 ? "decision" : "decisions"} needed: ${list(decisions.map((c) => c.player.name))}`,
        detail: "If you do not choose, the medical staff use their recommendation after the next round.",
        route: "Medical",
        screens: ["Medical", "Matchday", "Overview"],
        players: decisions.map((c) => c.playerId),
      });
  } catch {}
  // 4. A locker-room dilemma waits on the Club overview desk (answered there).
  const dilemma = s.franchise.depth?.dilemmas?.find((d) => d.status === "open");
  if (dilemma)
    add({ id: `dilemma-${dilemma.id}`, tier: "important", source: "dilemma", title: `Locker-room decision: ${dilemma.title}`, detail: "Answer it on the Club overview desk.", route: "Overview", screens: [], own: ["Overview"] });
  // 5. Contracts that end this league year (late season, playoffs and the offseason).
  const late = (s.phase === "season" && s.week >= (s.schedule?.length || 18) - 4) || s.phase === "playoffs" || s.phase === "offseason";
  const expiring = late ? expiringContracts(s) : [];
  if (expiring.length)
    add({
      id: `expiring-${s.year}`,
      tier: "important",
      source: "contracts",
      title: `${expiring.length} contract${expiring.length === 1 ? " ends" : "s end"} this league year: ${list(expiring.map((p) => `${p.name} (${p.ovr})`))}`,
      detail: "Extend, tag or plan to replace them before the new league year begins.",
      route: "Contracts",
      screens: ["Contracts", "Market"],
      players: expiring.map((p) => p.id),
    });
  // 6. The trade deadline and the next seven days of the league calendar.
  const deadline = s.franchise.rules?.tradeDeadline || 9;
  if (s.phase === "season" && deadline - s.week === 1)
    add({ id: `deadline-${s.year}`, tier: "important", source: "calendar", title: "Trade deadline: this is the last round to make a trade", detail: `Trading closes after week ${deadline}. Open offers expire then.`, route: "Market", screens: ["Market", "Overview"] });
  if (s.phase === "offseason") {
    try {
      const today = ensureCalendar(s).date,
        dates = leagueDates(s.year, s.schedule?.length || 18);
      for (const [k, label, route] of DATE_EVENTS) {
        const days = dayNumber(dates[k]) - dayNumber(today);
        if (days >= 0 && days <= 7)
          add({ id: `date-${k}-${dates[k]}`, tier: "important", source: "calendar", title: `${label} ${days === 0 ? "today" : days === 1 ? "tomorrow" : `in ${days} days`} (${DAY_LABEL(dates[k])})`, detail: k === "draft" ? "Set your board and scout the prospects you need." : k === "combine" ? "Results reach the Draft room's Combine tab." : "Check your cap room and targets.", route, screens: [route, "Overview"] });
      }
    } catch {}
  }
  return out;
}

/* --------------------------------------------------------------- attention */
// Everything that needs the user, by tier: open urgent/important messages that preferences do not
// mute, plus live alerts. Badges, the header indicator, the desk and the inbox all read this.
export function attention(s) {
  const al = alerts(s),
    claimed = new Set(al.flatMap((a) => a.players || [])),
    msgs = visibleMessages(s)
      .filter(isOpen)
      .map((m) => ({ m, tier: tierOf(s, m) }))
      .filter(({ tier }) => tier !== "general")
      // A live alert about the same player replaces his injury report (one item per matter).
      .filter(({ m }) => !(claimed.has(m.playerId) && /^medical/.test(m.nsrc || messageSource(m))))
      .map(({ m, tier }) => ({ kind: "message", id: m.id, messageId: m.id, tier, title: m.title, detail: m.summary || "", route: m.route || "Inbox", screens: sourceSpec(m).screens || [], own: [], task: isTask(m), due: m.dueStep, source: m.nsrc })),
    grouped = groupItems(s, msgs),
    items = [...al, ...grouped].sort((a, b) => TIER_INFO[a.tier].rank - TIER_INFO[b.tier].rank || (b.kind === "alert") - (a.kind === "alert"));
  return {
    items,
    urgent: items.filter((i) => i.tier === "urgent").length,
    important: items.filter((i) => i.tier === "important").length,
    get total() {
      return this.urgent + this.important;
    },
  };
}
// Several messages about one kind of matter become one item (BUG-029): open trade offers.
function groupItems(s, msgs) {
  const offers = msgs.filter((i) => i.source === "offer");
  if (offers.length < 2) return msgs;
  const deadline = s.franchise.rules?.tradeDeadline || 9,
    tier = offers.some((i) => i.tier === "urgent") ? "urgent" : "important";
  return [
    ...msgs.filter((i) => i.source !== "offer"),
    { ...offers[0], id: "offers-open", messageId: null, kind: "group", tier, title: `${offers.length} trade offers for your players are open`, detail: `They expire at the trade deadline (week ${deadline}). ${offers.map((i) => i.title).slice(0, 3).join("; ")}${offers.length > 3 ? "; …" : ""}`, members: offers.map((i) => i.messageId) },
  ];
}
// messageId → tier for every message the badges count (grouped offers included), so the inbox's
// priority groups hold exactly the messages behind the header number.
export function attentionIndex(s) {
  const map = new Map();
  for (const i of attention(s).items) {
    if (i.messageId) map.set(i.messageId, i.tier);
    for (const id of i.members || []) map.set(id, i.tier);
  }
  return map;
}
export function attentionCounts(s) {
  const a = attention(s);
  return { urgent: a.urgent, important: a.important, total: a.urgent + a.important };
}
// Contextual items for one screen: urgent and important items that point at it, minus those the
// screen already shows natively.
export function screenItems(s, route) {
  return attention(s).items.filter((i) => (route === "Overview" ? i.tier === "urgent" : i.screens.includes(route)) && !i.own.includes(route));
}

/* ---------------------------------------------------------------- calendar */
// The calendar holiday pauses only for urgent matters that need the user's own answer: the press
// conference, a conversation in progress, or an urgent inbox decision. Compliance blockers stop it
// on game days through assertCanAdvance. Important items never pause it.
export function holidayBlocker(s) {
  if (s.interviewPending) return { message: "Your press conference is waiting. Hold it to continue; urgent club matters are listed in your inbox.", route: "Inbox" };
  if (s.franchise.cinema?.active) return { message: "A conversation is in progress. Finish it to continue; your inbox has the details.", route: "Inbox" };
  const m = office(s).messages.find((m) => m.status === "pending" && m.team === s.team && tierOf(s, m) === "urgent");
  if (m) return { message: `An urgent club matter is waiting in your inbox: ${m.title}.`, route: "Inbox", messageId: m.id };
  return null;
}

/* ------------------------------------------------------------ rate limits */
// Routine sources post at most once every `rounds` league rounds.
export function routineAllowed(o, source, rounds) {
  o.notify ??= { last: {} };
  o.notify.last ??= {};
  const last = o.notify.last[source];
  if (Number.isFinite(last) && o.step - last < rounds) return false;
  o.notify.last[source] = o.step;
  return true;
}

/* ---------------------------------------------------------------- accuracy */
// Every open message that names a player, club or route must still resolve. Returns problems.
export function auditMessages(s, routes = null) {
  const o = office(s),
    problems = [];
  for (const m of o.messages) {
    if (m.team !== s.team || m.status === "closed") continue;
    if (!SOURCES[m.nsrc || messageSource(m)]) problems.push(`${m.id}: unknown source`);
    if (m.status === "pending" && m.playerId && !ownPlayer(s, m.playerId)) problems.push(`${m.id}: pending decision names a player who left`);
    if (routes && m.route && !routes.includes(m.route)) problems.push(`${m.id}: route ${m.route} does not exist`);
    if (m.ref?.kind === "offer" && !s.franchise.tradeDesk?.offers?.some((x) => x.id === m.ref.id && x.status === "open")) problems.push(`${m.id}: open offer message for a closed offer`);
  }
  return problems;
}
