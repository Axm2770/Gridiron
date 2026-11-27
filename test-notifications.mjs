// Notifications (franchise/notify.mjs, notify-ui.mjs): one priority model for every source, one
// message per event (updated in place), auto-close on resolution, quiet mode and category toggles
// that never hide urgent items, badge counts that match the inbox, contextual nudges on the right
// screens, a calendar that pauses only for urgent matters, and preferences that survive a save.
// BUG-028 (stray "high" priority), BUG-029 (duplicates, private news, stale offers), BUG-030
// (routine noise), BUG-031 (ignored pause opt-out), BUG-032 (dead "League" links).
import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";
import * as S from "./dist/franchise/state.mjs";
import * as L from "./dist/franchise/lifecycle.mjs";
import * as W from "./dist/franchise/world.mjs";
import * as DateBook from "./dist/franchise/calendar-core.mjs";
import { processMarketWeek, respondToOffer } from "./dist/franchise/market.mjs";
import { ensureOffice, syncOffice, postMessage, respondMessage, officeCounts, decisionOptions } from "./dist/franchise/newsroom.mjs";
import * as N from "./dist/franchise/notify.mjs";
import { headerIndicator, navChip, screenNotices, inboxAlerts, deskAlerts, settingsNotifications } from "./dist/franchise/notify-ui.mjs";
import { ROUTE_ALIASES, NAV_GROUPS, NAV_TOP } from "./dist/franchise/presentation.mjs";

const ctx = { console, Math, Date, setTimeout() {}, localStorage: { getItem: () => null, setItem() {} }, document: { getElementById: () => ({ innerHTML: "", style: {}, showModal() {}, close() {} }), querySelector: () => ({}), querySelectorAll: () => [] } };
ctx.window = ctx;
ctx.addEventListener = () => {};
vm.createContext(ctx);
vm.runInContext(fs.readFileSync("dist/game.js", "utf8"), ctx);
vm.runInContext(fs.readFileSync("dist/match.js", "utf8"), ctx);
globalThis.clubs = JSON.parse(vm.runInContext("JSON.stringify(clubs)", ctx));
function fresh(team = 12) {
  const s = JSON.parse(vm.runInContext(`JSON.stringify(fresh(${team}))`, ctx));
  s.coach = { name: "Notify QA", style: "Balanced", calling: "Manual" };
  S.migrate(s);
  s.franchise.role = "HC";
  DateBook.ensureCalendar(s);
  syncOffice(s);
  return s;
}
const msgs = (s) => ensureOffice(s).messages;
const byKey = (s, key) => msgs(s).find((m) => m.key === key);
const starter = (s, pos = "QB") => s.roster.find((p) => p.starter && p.pos === pos);

/* 1. Priority mapping: every source has a valid tier; every event title and message key maps. */
{
  for (const [id, spec] of Object.entries(N.SOURCES)) assert.ok(typeof spec.tier === "function" || ["urgent", "important", "general", "stored"].includes(spec.tier), `${id} has a tier`);
  const EVENTS = {
    "Contract holdout|drama": "drama",
    "Trade demand|drama": "drama",
    "Locker room leak|drama": "drama",
    "Trade offer received|club": "offer",
    "Medical report|club": "medical.event",
    "Cleared to return|club": "medical.event",
    "Treatment decided|club": "medical.event",
    "Medical staff decision|club": "medical.event",
    "Injury aggravated|club": "medical.setback",
    "Surgical complication|club": "medical.setback",
    "Around the league: trade buzz|media": "rumor",
    "Rumor update|media": "rumor",
    "Holdout confirmed|media": "rumor",
    "A situation settles|club": "rumor",
    "Lineup change|club": "receipt",
    "Offer submitted|club": "receipt",
    "Staff search opened|club": "receipt",
    "Trade agreed|club": "receipt.public",
    "Draft selection|club": "receipt.public",
    "Conversation: Behind closed doors|private": "conversation",
    "Free agent signed elsewhere|club": "market.result",
    "League sanction|sanction": "ownership",
    "Ownership changes hands|ownership": "ownership",
    "Head-coaching interest|club": "career.key",
    "Respect across the league|club": "career",
    "Training camp opens|club": "league.key",
    "The postseason begins|club": "league",
    "Championship decided|club": "league",
  };
  for (const [k, want] of Object.entries(EVENTS)) {
    const [title, kind] = k.split("|");
    assert.equal(N.eventSource({ title, kind }), want, `event "${title}" → ${want}`);
  }
  const KEYS = { "interview-2026-3-r0-post": "interview", "promise-p1-2026-3": "promise", "injury-p1-2026-3-1": "medical.thread", "training-r1": "practice", "expectations-2026-12-x": "board.memo", "checkpoint-plan1": "board.checkpoint", "final-warning-2026-12-1": "board.warning", "combine-2027": "combine", "hof-class-2027": "hof", "honors-2027": "honors", "press-x-callout": "press", "staff-retire-2026-e1": "staff", "coach-growth-2026-12": "career" };
  for (const [key, want] of Object.entries(KEYS)) assert.equal(N.messageSource({ key, title: "x" }), want, `key ${key} → ${want}`);
  const DECISIONS = { expectations: "important", role: "important", leadership: "important", recovery: "important", social: "urgent", team: "urgent", contract: "urgent", boardMeeting: "urgent", teamMeeting: "urgent", seasonReview: "important" };
  const s = fresh();
  for (const [decision, tier] of Object.entries(DECISIONS)) assert.equal(N.tierOf(s, { key: "x-" + decision, decision, priority: "normal" }), tier, `${decision} decisions are ${tier}`);
  // The tier is the floor set by the table; a poster may raise it, never lower it.
  assert.equal(N.tierOf(s, { key: "y", decision: "recovery", priority: "urgent" }), "urgent");
  assert.equal(N.tierOf(s, { key: "y", decision: "social", priority: "normal" }), "urgent");
  // BUG-028: "high" was never a tier; it reads as important.
  assert.equal(N.tierOfPriority("high"), "important");
  // Every postMessage caller in the game uses one of the three stored priorities.
  for (const f of fs.readdirSync("dist/franchise").filter((f) => f.endsWith(".mjs"))) assert.ok(!/priority:\s*[^,\n]*"high"/.test(fs.readFileSync(`dist/franchise/${f}`, "utf8")), `${f} posts no "high" priority`);
  // The interview blocks Continue: urgent. Stamped messages keep the legacy field in step.
  postMessage(s, "interview-2026-0-r0-post", { title: "The press room is ready", interview: true, priority: "important" });
  assert.equal(byKey(s, "interview-2026-0-r0-post").priority, "urgent");
}

/* 2. One message per event, updated in place; private matters stay out of the newspaper. */
{
  const s = fresh(),
    p = starter(s, "WR"),
    count = () => msgs(s).filter((m) => m.playerId === p.id && /^injury-|Medical|Cleared|Treatment/.test(m.key + m.title)).length;
  p.injury = 4;
  p.medical = { diagnosis: "Hamstring strain", bodyPart: "Hamstring" };
  syncOffice(s);
  S.log(s, "Medical report", `${p.name}: Hamstring strain. Estimated 3–5 weeks. A treatment decision is needed.`, "club", { kind: "injury", playerId: p.id, name: p.name });
  S.log(s, "Treatment decided", `${p.name}: Rehabilitation, out 4 weeks.`, "club", { kind: "injury", playerId: p.id, name: p.name });
  syncOffice(s);
  syncOffice(s);
  assert.equal(count(), 1, "one inbox thread for the injury, not a report per event");
  const thread = msgs(s).find((m) => m.playerId === p.id && /^injury-/.test(m.key));
  assert.ok(thread.updates.some((u) => u.title === "Treatment decided"), "the treatment is an update on the thread");
  assert.ok(!ensureOffice(s).stories.some((a) => /^(Medical report|Treatment decided)$/.test(a.title)), "internal medical notes are not news");
  p.injury = 0;
  S.log(s, "Cleared to return", `${p.name} is back.`, "club", { kind: "injury", playerId: p.id, name: p.name });
  syncOffice(s);
  assert.equal(count(), 1, "the return updates the same thread");
  assert.match(thread.title, /^Back in contention/);
  assert.equal(thread.read, false, "and brings it back as unread news");
  assert.equal(msgs(s)[0], thread, "at the top of the inbox");
  // Receipts of the user's own moves arrive read and are not printed as news.
  S.log(s, "Lineup change", "A swaps with B.");
  S.log(s, "Offer submitted", "X is weighing your offer.");
  syncOffice(s);
  for (const t of ["Lineup change", "Offer submitted"]) {
    assert.equal(msgs(s).find((m) => m.title === t).read, true, `${t} arrives read`);
    assert.ok(!ensureOffice(s).stories.some((a) => a.title === t), `${t} is not news`);
  }
  // Rumours about other clubs are news only; about your club they are an answerable inbox item.
  s.franchise.events.unshift({ id: "r-other", year: s.year, week: s.week, title: "Around the league: trade buzz", body: "Someone elsewhere.", kind: "media", ref: { kind: "rumor", id: "rumor-x", team: (s.team + 1) % 32 } });
  s.franchise.events.unshift({ id: "r-own", year: s.year, week: s.week, title: "Around the league: holdout", body: "Your player.", kind: "media", ref: { kind: "rumor", id: "rumor-y", team: s.team } });
  syncOffice(s);
  assert.ok(!msgs(s).some((m) => m.body === "Someone elsewhere."), "other clubs' rumours are not mail");
  assert.ok(ensureOffice(s).stories.some((a) => a.body === "Someone elsewhere."), "but they are news");
  assert.equal(N.tierOf(s, msgs(s).find((m) => m.body === "Your player.")), "important");
}

/* 3. Trade offers: one message per offer, grouped into one attention item, closed when settled. */
{
  const s = fresh();
  s.franchise.rules.tradeDeadline = 9;
  s.week = 7;
  for (const p of s.roster) p.ovr = Math.max(p.ovr, 70);
  let made = [];
  for (let k = 0; k < 8 && made.length < 2; k++) made = made.concat(processMarketWeek(s, `qa-desk-${k}`));
  assert.ok(made.length >= 2, "the trade desk produced offers");
  syncOffice(s);
  const offerMail = msgs(s).filter((m) => m.nsrc === "offer");
  assert.equal(offerMail.length, made.length, "one inbox message per offer");
  assert.ok(offerMail.every((m) => m.ref?.id && /^Trade offer for /.test(m.title)), "each names its player and links its offer");
  assert.ok(!ensureOffice(s).stories.some((a) => a.title === "Trade offer received"), "private offers are not printed in the newspaper");
  const a = N.attention(s);
  assert.equal(a.items.filter((i) => i.source === "offer").length, 1, "open offers are one attention item");
  assert.equal(N.tierOf(s, offerMail[0]), "important");
  s.week = 8; // the round they expire
  assert.equal(N.tierOf(s, offerMail[0]), "urgent", "an offer that expires this round is urgent");
  s.week = 7;
  respondToOffer(s, made[0].id, false);
  syncOffice(s);
  const declined = offerMail.find((m) => m.ref.id === made[0].id);
  assert.equal(declined.status, "closed");
  assert.match(declined.outcome, /declined/);
  s.week = 9; // deadline passed
  syncOffice(s);
  assert.ok(offerMail.every((m) => m.status === "closed"), "expired offers close");
  assert.deepEqual(N.auditMessages(s).filter((x) => /offer/.test(x)), [], "no open message points at a closed offer");
}

/* 4. Auto-close: holdouts, departed players, finished interviews. */
{
  const s = fresh();
  W.forceEvent(s, "Holdout");
  syncOffice(s);
  const held = s.roster.find((p) => p.holdout),
    m = msgs(s).find((m) => m.decision === "contract" && m.playerId === held.id);
  assert.equal(m.status, "pending");
  held.holdout = false; // signed elsewhere in the UI (an extension)
  syncOffice(s);
  assert.equal(m.status, "closed", "the holdout decision closes when the holdout ends");
  assert.match(m.outcome, /ended his holdout/);
  // A role decision about a player who has since been traded or released.
  const reserve = s.roster.find((p) => !p.starter);
  postMessage(s, "role-qa", { title: `${reserve.name} wants clarity`, decision: "role", playerId: reserve.id, category: "Players" });
  s.roster = s.roster.filter((p) => p.id !== reserve.id);
  syncOffice(s);
  assert.equal(byKey(s, "role-qa").status, "closed", "decisions about departed players close");
  // BUG-001 generalised: the interview reminder closes and is read once the press conference is done.
  s.interviewPending = { type: "post", year: s.year, week: s.week, round: 0 };
  s.lastMatch = { a: s.team, b: (s.team + 1) % 32, score: [20, 17], stats: [{}, {}] };
  syncOffice(s);
  const iv = msgs(s).find((m) => m.interview);
  assert.ok(iv && iv.status !== "closed");
  s.interviewPending = null;
  syncOffice(s);
  assert.equal(iv.status, "closed");
  assert.equal(iv.read, true);
  assert.deepEqual(N.auditMessages(s), [], "no open message names a missing player or a closed offer");
}

/* 5. Quiet mode and category toggles; urgent items and tasks are never muted. */
{
  const s = fresh(),
    o = ensureOffice(s);
  postMessage(s, "training-qa", { title: "Practice standout: QA", category: "Players" });
  postMessage(s, "league-qa", { title: "QA league note", category: "League", nsrc: "league" });
  postMessage(s, "urgent-qa", { title: "Urgent QA decision", decision: "social", playerId: s.roster[0].id });
  postMessage(s, "important-qa", { title: "Important QA decision", decision: "role", playerId: s.roster[1].id });
  const before = N.attentionCounts(s);
  o.preferences.categories.practice = false;
  assert.ok(N.suppressed(s, byKey(s, "training-qa")), "a muted category hides its reports");
  assert.ok(!N.suppressed(s, byKey(s, "league-qa")));
  o.preferences.quiet = true;
  assert.ok(N.suppressed(s, byKey(s, "league-qa")), "quiet mode files general items");
  assert.ok(!N.suppressed(s, byKey(s, "urgent-qa")) && !N.suppressed(s, byKey(s, "important-qa")), "quiet mode keeps urgent and important decisions");
  const after = N.attentionCounts(s);
  assert.equal(after.urgent, before.urgent, "quiet mode never changes the urgent count");
  assert.equal(after.important, before.important);
  // An urgent item in a muted category still shows (a new injury to a starter before a game).
  o.preferences.categories.medical = false;
  const qb = starter(s);
  qb.injury = 3;
  s.franchise.medical ??= { cases: {} };
  s.franchise.medical.cases ??= {};
  s.franchise.medical.cases[qb.id] = { id: "c-qa", playerId: qb.id, status: "treating", opened: { year: s.year, week: s.week, at: S.seasonWeek(s) } };
  syncOffice(s);
  const st = N.attention(s).items.find((i) => i.source === "starters");
  assert.ok(st && st.tier === "urgent", "a new injury to a starter before a game is urgent, whatever the medical toggle");
  assert.match(st.title, new RegExp(qb.name));
  // Settings explain the rule and list every category.
  const html = settingsNotifications(s);
  assert.match(html, /Urgent items always reach you/);
  for (const [, title] of N.PREF_CATEGORIES) assert.ok(html.includes(title), `settings list ${title}`);
  assert.ok(!/Pause simulations for urgent decisions/.test(fs.readFileSync("dist/franchise/office-ui.mjs", "utf8")), "BUG-031: the opt-out that the calendar ignored is gone");
}

/* 6. Badge counts: the header indicator, the sidebar chip and the desk/inbox counts are one number. */
{
  const s = fresh();
  postMessage(s, "urgent-b", { title: "Urgent B", decision: "team" });
  postMessage(s, "important-b", { title: "Important B", decision: "role", playerId: s.roster[2].id });
  postMessage(s, "general-b", { title: "General B", category: "Team" });
  const a = N.attention(s),
    header = headerIndicator(s),
    chip = navChip(s);
  assert.equal(+header.match(/data-urgent="(\d+)"/)[1], a.urgent);
  assert.equal(+header.match(/data-important="(\d+)"/)[1], a.important);
  assert.equal(+chip.match(/data-count="(\d+)"/)[1], a.urgent + a.important);
  assert.match(header, /has-urgent/);
  // Badges count unread or open urgent/important messages plus live alerts, nothing else.
  const open = N.visibleMessages(s).filter((m) => N.isOpen(m) && N.tierOf(s, m) !== "general");
  assert.equal(a.items.filter((i) => i.kind === "message").length, open.length);
  // The inbox's Urgent/Important groups hold exactly the messages behind those counts.
  const idx = N.attentionIndex(s);
  assert.equal(idx.size, new Set(a.items.filter((i) => i.kind !== "alert").flatMap((i) => i.members || [i.messageId])).size);
  assert.equal([...idx.values()].filter((t) => t === "urgent").length, a.items.filter((i) => i.kind === "message" && i.tier === "urgent").length);
  // Reading an important information message clears it from the count; a decision stays until answered.
  const memo = msgs(s).find((m) => m.nsrc === "board.memo");
  if (memo && !memo.read) {
    const n = N.attentionCounts(s).important;
    memo.read = true;
    assert.equal(N.attentionCounts(s).important, n - 1);
  }
  respondMessage(s, byKey(s, "urgent-b").id, decisionOptions(byKey(s, "urgent-b"))[0].id);
  assert.equal(N.attentionCounts(s).urgent, a.urgent - 1, "answering an urgent decision clears it from the badge");
  assert.equal(officeCounts(s).urgent, msgs(s).filter((m) => m.status === "pending" && m.priority === "urgent").length);
}

/* 7. Contextual nudges appear on the screens they concern, and only there. */
{
  const s = fresh();
  // Late season: expiring contracts show on Contracts.
  s.week = s.schedule.length - 2;
  const p = s.roster.find((p) => p.status !== "practice" && s.franchise.contracts[p.id]);
  const c = s.franchise.contracts[p.id];
  c.start = s.year - c.years + 1;
  syncOffice(s);
  const contracts = N.screenItems(s, "Contracts");
  assert.ok(contracts.some((i) => i.source === "contracts" && i.title.includes(p.name)), "Contracts shows the expiring-deal reminder");
  assert.match(screenNotices(s, "Contracts"), /contract/);
  assert.ok(!N.screenItems(s, "Statistics").length, "nothing on an unrelated screen");
  // Matchday shows an injured starter; Market shows open offers.
  const wr = starter(s, "WR");
  wr.injury = 2;
  assert.ok(N.screenItems(s, "Matchday").some((i) => i.source === "starters"), "Matchday shows the injured starter");
  // Nudges can be switched off; urgent strips cannot.
  ensureOffice(s).preferences.nudges = false;
  postMessage(s, "urgent-n", { title: "Urgent N", decision: "team" });
  assert.equal(screenNotices(s, "Contracts"), "", "no important nudges when reminders are off");
  assert.match(screenNotices(s, "Overview"), /Urgent N/, "the urgent strip stays");
  assert.equal(screenNotices(s, "Inbox"), "", "the inbox has its own list, not a strip");
  assert.match(inboxAlerts(s), /Needs attention now/);
  ensureOffice(s).preferences.nudges = true;
  assert.ok(deskAlerts(s).length > 0, "the Club overview desk lists the live alerts");
  // Upcoming league dates within seven days (offseason calendar).
  const t = fresh();
  t.phase = "offseason";
  const dates = DateBook.leagueDates(t.year, t.schedule.length);
  t.franchise.calendarSim.date = DateBook.addDays(dates.draft, -3);
  const draft = N.screenItems(t, "Draft").find((i) => /NFL Draft/.test(i.title));
  assert.ok(draft && /in 3 days/.test(draft.title) && draft.tier === "important", "the draft is flagged three days out");
  t.franchise.calendarSim.date = DateBook.addDays(dates.draft, -10);
  assert.ok(!N.screenItems(t, "Draft").some((i) => /NFL Draft/.test(i.title)), "but not ten days out");
}

/* 8. The calendar pauses only for urgent matters. */
{
  const s = fresh();
  for (const m of msgs(s)) if (m.status === "pending") m.status = "resolved";
  assert.equal(N.holidayBlocker(s), null);
  postMessage(s, "imp-c", { title: "Important C", decision: "role", playerId: s.roster[3].id });
  assert.equal(N.holidayBlocker(s), null, "an important decision does not pause the calendar");
  postMessage(s, "urg-c", { title: "Urgent C", decision: "social", playerId: s.roster[4].id });
  assert.match(N.holidayBlocker(s).message, /Urgent C/, "an urgent decision does");
  assert.match(N.holidayBlocker(s).message, /inbox/);
  byKey(s, "urg-c").status = "resolved";
  s.interviewPending = { type: "post", year: s.year, week: s.week, round: 0 };
  assert.match(N.holidayBlocker(s).message, /press conference/);
  const src = fs.readFileSync("dist/franchise/calendar-ui.mjs", "utf8");
  assert.match(src, /holidayBlocker\(state\)/, "the calendar holiday asks the notification model");
}

/* 9. Save/load keeps preferences and statuses; older saves migrate additively. */
{
  const s = fresh(),
    o = ensureOffice(s);
  o.preferences.quiet = true;
  o.preferences.nudges = false;
  o.preferences.categories.league = false;
  postMessage(s, "keep-d", { title: "Keep D", decision: "role", playerId: s.roster[5].id });
  const back = JSON.parse(JSON.stringify(s));
  S.migrate(back);
  syncOffice(back);
  const p = ensureOffice(back).preferences;
  assert.equal(p.quiet, true);
  assert.equal(p.nudges, false);
  assert.equal(p.categories.league, false);
  assert.equal(p.categories.medical, true);
  assert.equal(byKey(back, "keep-d").status, "pending");
  assert.deepEqual(N.attentionCounts(back), N.attentionCounts(s));
  // A pre-notification save: no nsrc, no new preferences, a "high" press message.
  const old = fresh(),
    oo = ensureOffice(old);
  oo.preferences = { pauseOnUrgent: false, newsFrequency: "Minimal" };
  oo.messages.unshift({ id: "mail-press-old-callout", key: "press-old-callout", title: "QB reacts to your comments", priority: "high", status: "info", read: false, team: old.team, category: "Interviews" });
  for (const m of oo.messages) delete m.nsrc;
  syncOffice(old);
  assert.equal(oo.preferences.newsFrequency, "Minimal", "existing preferences are kept");
  assert.equal(oo.preferences.quiet, false);
  assert.equal(oo.preferences.nudges, true);
  assert.equal(byKey(old, "press-old-callout").priority, "important");
  assert.ok(oo.messages.every((m) => N.SOURCES[m.nsrc]), "every old message is classified");
  const twice = JSON.stringify(oo);
  syncOffice(old);
  assert.equal(JSON.stringify(oo), twice, "migration is idempotent");
}

/* 10. A simulated season: accurate, bounded and free of duplicates. */
{
  const s = fresh();
  const routes = new Set([...NAV_GROUPS.flatMap(([, items]) => items.map((r) => r[0])), ...NAV_TOP, "Conversations", "Career dossier", "Media room", "Inbox", "Game plan", "Matchday", ...Object.keys(ROUTE_ALIASES)]);
  let peak = 0;
  for (let w = 0; w < s.schedule.length; w++) {
    L.finishRound(s, s.schedule[w].map((g, i) => ({ ...g, score: (g.a * 7 + g.b * 3 + w + i) % 3 ? [27, 20] : [17, 24] })));
    s.interviewPending = null;
    syncOffice(s);
    // Answer urgent decisions the way a player would, so the next round is like real play.
    for (const m of msgs(s).filter((m) => m.status === "pending" && m.priority === "urgent")) respondMessage(s, m.id, decisionOptions(m)[0].id);
    assert.deepEqual(N.auditMessages(s, [...routes]), [], `week ${w + 1}: every open message resolves`);
    for (const a of N.alerts(s)) {
      assert.ok(routes.has(a.route), `alert route ${a.route} exists`);
      for (const id of a.players || []) assert.ok(s.roster.some((p) => p.id === id), "alert players are on the roster");
    }
    peak = Math.max(peak, N.attentionCounts(s).total);
  }
  const o = ensureOffice(s),
    perRound = o.messages.filter((m) => m.year === s.year).length / s.schedule.length;
  assert.ok(perRound <= 6, `about ${perRound.toFixed(1)} inbox messages a round (was ~10 before BUG-029/030)`);
  assert.ok(o.messages.filter((m) => /^Practice standout/.test(m.title)).length <= Math.ceil(s.schedule.length / 2), "practice reports are rate-limited");
  const episodes = Object.values(o.medicalTracking || {}).reduce((n, t) => n + (t.serial || 0), 0);
  assert.ok(o.messages.filter((m) => m.nsrc === "medical.thread").length <= episodes + 1, "one medical thread per injury episode");
  assert.ok(!o.messages.some((m) => /^(Medical report|Cleared to return)$/.test(m.title)), "no duplicate medical event mail");
  assert.ok(!o.stories.some((a) => /^(Trade offer received|Medical report|Medical staff decision|Offer submitted|Lineup change)$/.test(a.title)), "private office matters are not news");
  assert.ok(peak < 25, `the badge stays meaningful (peak ${peak})`);
  if (process.env.NOTIFY_DEBUG) console.log({ perRound, peak, episodes });
  // BUG-032: every route a message or story points at opens a screen.
  for (const x of [...o.messages, ...o.stories]) if (x.route) assert.ok(routes.has(x.route), `${x.title}: route ${x.route} exists`);
}

console.log("PASS: notification priority model, dedupe/update in place, auto-close, quiet mode and categories, badge counts, contextual nudges, urgent-only calendar pauses, save/load and season accuracy.");
