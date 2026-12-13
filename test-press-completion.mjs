// BUG-001 regression: a completed press conference must stay completed, and each game's press
// conference must be its own slot. The week number stays at 17 through the playoffs (only
// franchise.postseason.round moves), so playoff press conferences used to collide with the
// regular-season finale's: they were refused as "already complete" while interviewPending stayed
// set, and Continue kept sending the coach back to a press room that would not open.
import assert from "node:assert/strict";
import { createConversation, chooseResponse, sceneChoices, settleInterviewState, conversationKey } from "./dist/franchise/conversations.mjs";
import { ensureSocial } from "./dist/franchise/social-engine.mjs";
import { syncOffice, ensureOffice } from "./dist/franchise/newsroom.mjs";

globalThis.clubs ??= Array.from({ length: 32 }, (_, i) => [`T${i}`, `City ${i}`, `Club${i}`, `Division ${Math.floor(i / 4)}`]);

const player = (id, pos, ovr) => ({ id, name: `${pos} Player ${id}`, pos, ovr, age: 27, morale: 70, coachTrust: 60, injury: 0, starter: true, stats: {}, persona: { leadership: 0.5, ambition: 0.5, loyalty: 0.5 } });
function career() {
  const s = {
    year: 2026,
    week: 17,
    phase: "season",
    team: 0,
    morale: 70,
    mediaTrust: 50,
    coach: { name: "Avery Coach" },
    news: [],
    roster: [player("qb", "QB", 84), player("wr", "WR", 80), player("lb", "LB", 78), player("cb", "CB", 76)],
    teams: Array.from({ length: 32 }, () => ({ w: 10, l: 7, pf: 400, pa: 350 })),
    schedule: Array.from({ length: 17 }, () => [{ a: 0, b: 9, score: [24, 17] }]),
    lastMatch: { a: 0, b: 9, score: [24, 17], stats: [{ turnovers: 0 }, { turnovers: 1 }] },
    live: null,
    interviewPending: { type: "post", year: 2026, week: 17, round: 0 },
    franchise: {
      role: "HC",
      career: { reputation: 55, xp: 0 },
      cinema: { history: [], promises: [], active: null },
      clubs: Array.from({ length: 32 }, (_, id) => ({ id, staff: [], fanApproval: 60, owner: { patience: 60 }, players: [] })),
      office: { stories: [], messages: [], seen: [], rounds: [], step: 0, moodHistory: [] },
      events: [],
    },
  };
  ensureSocial(s);
  return s;
}
// Answer a whole press conference the way the UI does (first choice, then the first follow-up).
function attend(s, type = "post") {
  s.franchise.cinema.active = createConversation(s, type);
  chooseResponse(s, 0);
  const c = s.franchise.cinema.active;
  if (c && !c.complete) chooseResponse(s, Math.max(0, sceneChoices(c).length - 1) && 0);
  return s;
}

// 1. The regular-season finale (week 17, round 0): completing it clears the requirement.
const s = career();
attend(s);
assert.equal(s.interviewPending, null, "completing the press conference clears interviewPending");
assert(s.franchise.cinema.history.some((h) => h.type === "post"), "the completion is recorded");

// 2. Wild card game: still week 17, but a new playoff round. Its press conference must open.
s.franchise.postseason = { round: 1, seeds: [[], []] };
s.lastMatch = { a: 0, b: 12, score: [31, 20], stats: [{ turnovers: 0 }, { turnovers: 2 }] };
s.interviewPending = { type: "post", year: 2026, week: 17, round: 1 };
assert.notEqual(conversationKey(s, "post"), s.franchise.cinema.history[0].key, "a playoff round gets its own slot");
assert.doesNotThrow(() => attend(s), "the playoff press conference is not refused as already complete");
assert.equal(s.interviewPending, null, "and completing it clears the requirement");

// 3. Divisional round too (round 2), still week 17.
s.franchise.postseason.round = 2;
s.interviewPending = { type: "post", year: 2026, week: 17, round: 2 };
assert.doesNotThrow(() => attend(s));
assert.equal(s.interviewPending, null);
assert.equal(new Set(s.franchise.cinema.history.filter((h) => h.type === "post").map((h) => h.key)).size, 3, "three distinct press conferences recorded");

// 4. A completed conference cannot be reopened for the same slot.
s.interviewPending = { type: "post", year: 2026, week: 17, round: 2 };
assert.throws(() => createConversation(s, "post"), /already complete/);

// 5. Repairing saves that are already stuck: the slot is recorded as done, so the flag clears on
//    the next inbox sync (and the press-room reminder closes) instead of trapping Continue.
assert.equal(settleInterviewState(s), true, "a stuck slot is repaired");
assert.equal(s.interviewPending, null);

// 6. A pending postgame interview with no game to talk about can never open, so it clears too.
const t = career();
t.lastMatch = null;
assert.equal(settleInterviewState(t), true);
assert.equal(t.interviewPending, null);

// 7. A genuinely pending conference is left alone by the repair.
const u = career();
assert.equal(settleInterviewState(u), false);
assert(u.interviewPending, "an open press conference stays pending until attended");

// 8. The press-room reminder closes once the conference is done, whatever its read status, and
//    survives a save/load round trip without reappearing.
const v = career();
ensureOffice(v);
syncOffice(v);
const reminder = () => ensureOffice(v).messages.find((m) => m.interview);
assert(reminder(), "the press-room reminder is posted while the conference is pending");
reminder().status = "unread-ish";
attend(v);
syncOffice(v);
assert.equal(reminder().status, "closed", "the reminder closes after the conference");
const reloaded = JSON.parse(JSON.stringify(v));
syncOffice(reloaded);
assert.equal(reloaded.interviewPending, null, "still complete after reload");
assert.equal(ensureOffice(reloaded).messages.filter((m) => m.interview && m.status !== "closed").length, 0, "no reminder comes back after reload");

console.log("PASS: press conference completion — playoff rounds get their own slots, completion clears the requirement, stuck saves repair, reminders close and stay closed after reload.");
