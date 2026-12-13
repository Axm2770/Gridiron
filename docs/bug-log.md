# Gridiron Director — bug log

The single reference for every known issue: what it is, how to reproduce it, why it happens, how
it was fixed and which test guards it. Code comments reference these IDs (`BUG-###`).

A bug is only marked **Verified** when its fix is covered by a passing automated test (or, where a
test is not feasible, a documented manual check), and the full suite (`node scripts/test-all.mjs`)
passes.

**Status values:** Open · Investigating · Fixed (untested) · Verified · Won't fix · Deferred
**Severity:** Critical (blocks play or loses data) · High (breaks a feature) · Medium (wrong but
workable) · Low (cosmetic or rare)
**Categories:** Gameplay · AI · Progression · Save/Data · Notifications · UI/UX · Performance

## Summary

| ID | Title | Category | Severity | Status | Test |
|---|---|---|---|---|---|
| BUG-001 | Completed press conference still required (playoffs) | Progression | Critical | Verified | `test-press-completion.mjs` |
| BUG-002 | Player meetings refused for the rest of the playoffs and the whole offseason | Progression | High | Verified | `test-league-clock.mjs` |
| BUG-003 | User injuries frozen in the playoffs; medical decisions never delegated; IR stints never end | Gameplay | High | Verified | `test-league-clock.mjs` |
| BUG-004 | Practice-squad demotion + promotion permanently cuts salary (cap exploit) | Gameplay | High | Verified | `test-league-clock.mjs` |
| BUG-005 | Other s.week-keyed clocks freeze through the playoffs and offseason | Progression | Medium | Verified | `test-league-clock.mjs` |
| BUG-006 | Round settlement is not atomic in commitMatch / legacy holiday | Save/Data | Medium | Verified | `test-round-settlement.mjs` |
| BUG-007 | Dead-money formulas disagree with cut() (expiry, retirement, void years, CPU releases) | Gameplay | Medium | Verified | `test-dead-money.mjs` |
| BUG-008 | Trade preview overstates the incoming player's cap hit | Gameplay | Medium | Verified | `test-dead-money.mjs`, `test-actionable-fixes.mjs` |
| BUG-009 | Quick trade and the trade desk use different value models and windows | AI | Medium | Verified | `test-ai-valuation.mjs` |
| BUG-010 | Practice-squad wage applied only by movePlayer, not by trim/upkeep paths | Gameplay | Medium | Verified | `test-practice-squad.mjs` |
| BUG-011 | Peak-age tables disagree between development and the market | AI | Low | Verified | `test-ai-valuation.mjs`, `test-guide.mjs` |
| BUG-012 | Pick valuation (projectedSlot) ignores playoff exits | AI | Low | Verified | `test-ai-valuation.mjs` |
| BUG-013 | Career.load can interleave with a simulation and is not single-flight | Save/Data | Medium | Verified | browser check (in-flight load refuses a holiday; failed load keeps the career) |
| BUG-014 | Classic draft logs the wrong pick number | UI/UX | Low | Verified | `test-franchise.mjs` |
| BUG-015 | Double-clicking a conversation choice may answer two steps | UI/UX | Low | Verified | browser check (CDP double-click: 2 steps before, 1 after) |
| BUG-016 | Instant-replay timer is not cancellable and ignores busy | UI/UX | Low | Verified | `test-playback-guards.mjs` |
| BUG-017 | Legacy F.holiday / F.stopHoliday live until the calendar UI installs | Progression | Low | Verified | browser check (delayed data: holiday refused until the calendar installs) |
| BUG-018 | `animating` stays true if a snap throws | UI/UX | Low | Verified | `test-playback-guards.mjs` |
| BUG-019 | Update "Reload now" may drop the last debounced autosave | Save/Data | Low | Verified | `test-update-banner-save.mjs` |
| BUG-020 | Unbounded ledgers and quadratic pick-ledger lookups | Performance | Low | Verified (pick ledger) · Deferred (contract pruning) | `test-pick-ledger.mjs` |
| BUG-021 | Expired contracts may be logged as releases | UI/UX | Low | Verified | `test-transactions.mjs` |
| BUG-022 | Live games: the opponent defense lined up in the user's own front and disguise shell | Gameplay | Medium | Verified | `test-adaptive-ai.mjs` |
| BUG-023 | Engine call-vs-coverage matchups are extreme (deep shots ~24 yds/play vs man; one call every snap scored 35–46 points) | Gameplay | Medium | Verified | `test-adaptive-ai.mjs`, `test-match-calibration.mjs`, `test-user-team-scoring.mjs`, `test-tactics-depth.mjs` |
| BUG-024 | Fragmented type system: 49 font sizes, 75 tracking values, 3 faces, 351 `!important` type overrides, fluid fractional titles, invalid font shorthands | UI/UX | Medium | Verified | `test-ui-consistency.mjs` + browser check (docs/ui-audit.md) |
| BUG-025 | Crests pixelated inconsistently: SVG mosaic broke outlines into dots on pages and did not render in dialogs | UI/UX | Medium | Verified | `test-ui-consistency.mjs` + browser check |
| BUG-026 | Buttons, tabs and chips at dozens of different heights and fonts across screens | UI/UX | Low | Fixed (partly) · remainder Deferred | browser check (button/chip height histograms) |
| BUG-027 | DM Sans and Barlow are loaded from Google Fonts; the desktop CSP blocks them, so the shipped app reads in the system font | UI/UX | Medium | Open | — |
| BUG-028 | No single priority model: "high" priority outside the tiers, decisions of equal weight at different priorities, badges counting different things | Notifications | Medium | Verified | `test-notifications.mjs` |
| BUG-029 | Duplicate, stale and private notifications: 3–5 messages per injury, trade offers left open after they closed, private office matters printed as news | Notifications | Medium | Verified | `test-notifications.mjs`, `test-newsroom-analysis.mjs` |
| BUG-030 | Routine noise: ~10 inbox messages a round, rumours about other clubs, weekly practice reports, a rehab talk every third round | Notifications | Low | Verified | `test-notifications.mjs` |
| BUG-031 | "Pause simulations for urgent decisions" could be switched off but the calendar ignored it | Notifications | Low | Verified | `test-notifications.mjs` |
| BUG-032 | Inbox and news links to "League", "Transfers" and "Draft room" open no screen (render throws) | Notifications | Medium | Verified | `test-notifications.mjs` |
| BUG-033 | "Sim to next drive" from halftime made no progress when the home team had the ball at the half | Progression | Medium | Verified | `test-matchday-sim.mjs` |

## Bugs

### BUG-001 — Completed press conference still shows as required

- **System:** Progression · press conferences (`franchise/conversations.mjs`, `franchise/press-consequences.mjs`, `franchise/newsroom.mjs`, `franchise/ui.mjs` `commitMatch`)
- **Severity / priority:** Critical / P0. It traps the player: Continue keeps opening a press room that refuses to start.
- **Description:** After a press conference was completed, the game kept showing the "Press conference" requirement. The top-bar button and the inbox reminder stayed, and Continue sent the coach back to the press room. Trying to attend failed with "This conversation is already complete for this week."
- **Steps to reproduce (before the fix):**
  1. Finish the regular season (week 17) with a live game and attend its postgame press conference.
  2. Reach the playoffs and play the wild-card game live.
  3. Click Press conference or Continue.
- **Expected:** a new postgame press conference for the playoff game opens, and completing it clears the requirement.
- **Actual:** "This conversation is already complete for this week." `interviewPending` stays set, so Continue loops back to the press room.
- **Root cause:** Conversations are recorded as complete under the key `year:week:type:id`. The week number stays at 17 through the playoffs; only `franchise.postseason.round` changes. So every playoff press conference had the same key as the regular-season finale's. `createConversation` refused it as already complete, but nothing cleared `interviewPending`. Two smaller faults made it worse:
  - A pre/post conversation without press data (for example one started before 0.29) never cleared its slot.
  - The inbox reminder only closed if its status was exactly `info`.
- **Fix:**
  - `conversationKey()` includes the playoff round.
  - `interviewPending` and completion records carry `round`.
  - Every pre/post conversation closes its slot.
  - The reminder closes whatever its status, and its key includes the round.
  - New `settleInterviewState()` runs on every inbox sync. It repairs saves that are already stuck by clearing a slot that is recorded as complete, or a postgame slot with no game. It leaves a genuinely pending conference alone.
- **Feasibility / risk:** Low risk. Old history keys simply don't match the new format, which is harmless.
- **Status:** Verified. Reproduced against v0.32.0 (`main`), and the same scenario passes with the fix. Full suite: 74/75; the one failure is the local-only `test-desktop` symlink EPERM.
- **Tests:** `test-press-completion.mjs` covers:
  - the finale and two playoff rounds in week 17;
  - completion clearing the flag;
  - a completed slot that can't be reopened;
  - stuck-save repair;
  - a missing game;
  - a genuinely pending conference left alone;
  - the reminder closing and staying closed after a JSON save/load round trip.

### BUG-002 — Player meetings refused for the rest of the playoffs and the whole offseason

- **System:** Progression · player meetings (`franchise/world.mjs` `meeting`, `franchise/conversations.mjs` player conversations, `reviewPromises`)
- **Severity / priority:** High / P1. Meetings are how holdouts, trade demands and morale problems are handled. One meeting during the playoffs locked that player out for about seven months.
- **Category:** Progression
- **Description:** A meeting records `player.meetingWeek = "year:week"`, and a second meeting with the same key is refused. After the last regular-season round `s.week` stays at `schedule.length` through every playoff round and the whole offseason. So once you met a player in the wild-card week, every later attempt that year said "Already met with this player this week."
- **Steps to reproduce (before the fix):**
  1. Finish the regular season.
  2. Meet a player during the wild-card week.
  3. Play the round, then try to meet him again in the divisional week, or at any time in the offseason.
- **Expected:** one meeting per player per week, per playoff round, or per offseason calendar week.
- **Actual:** refused until the next season's week 1.
- **Root cause (confirmed):** the meeting key was `year:week`, and the week is frozen outside the regular season. This is the same class of bug as BUG-001.
- **Fix:**
  - New `S.periodKey(s)` in `state.mjs`. It returns `year:week` in the regular season (the same format as before, so existing saves still match), `year:poN` per playoff round, and `year:off:<calendar week>` in the offseason.
  - It is used by `world.meeting`, the player conversation and the role-review promise check.
- **Feasibility / risk:** Low. Old keys still compare correctly.
- **Status:** Verified. Reproduced with a node harness on the unfixed code. `test-league-clock.mjs` passes. Full suite: 75/76, the only failure being the local-only `test-desktop` EPERM.
- **Tests:** `test-league-clock.mjs`. A second meeting in the same round is still refused; the next playoff round, the offseason and the next calendar week each allow one.

### BUG-003 — User injuries frozen in the playoffs; medical decisions never delegated; IR stints never end

- **System:** Gameplay · injuries and medical (`franchise/lifecycle.mjs` `finishRound`, `franchise/medical.mjs`, `franchise/personnel.mjs` `movePlayer`, `franchise/medical-ui.mjs`)
- **Severity / priority:** High / P1. An injured player on the user's club missed the entire postseason, while CPU players healed.
- **Category:** Gameplay
- **Description:** There were three faults:
  - Injury weeks for the user's roster only went down in the regular-season branch of `finishRound`. CPU rosters heal in `development.mjs` every round.
  - An undecided medical case is delegated to staff when `c.opened.week !== s.week`, which is never true while the week is frozen. So the case stayed waiting for a decision through the playoffs.
  - IR return checks compared `irReturnWeek` with `s.week`. A player placed on IR late in the season could not come back in the playoffs.
- **Steps to reproduce (before the fix):** In the playoffs, give a user player a 2-week injury and play two rounds. The harness showed the injury stayed at 7 weeks, because the case opened at 7 and was never delegated. A CPU player in the same situation healed to 0.
- **Expected:** injuries heal one week per playoff round, and undecided cases resolve after a round. A served IR stint can end in the playoffs.
- **Root cause (confirmed):** the `s.week` clock is frozen outside the regular season.
- **Fix:**
  - The playoff branch of `finishRound` heals the user roster.
  - Medical cases record `opened.at = S.seasonWeek(s)`, a week counter that also advances once per playoff round. Delegation, re-injury windows and IR return weeks use `seasonWeek`.
  - Cases without `at` (older saves) fall back to `opened.week`, so a stuck playoff case resolves after the next round.
- **Feasibility / risk:** Low. Regular-season behaviour is unchanged, since `seasonWeek` equals `s.week` there.
- **Status:** Verified. Reproduced on the unfixed code. `test-league-clock.mjs` and the full suite pass.
- **Tests:** `test-league-clock.mjs`. A case is delegated and healed in the playoffs, and an IR stint ends after a playoff round.

### BUG-004 — Practice-squad demotion and promotion permanently cuts the player's salary

- **System:** Gameplay · roster and cap (`franchise/personnel.mjs` `movePlayer`)
- **Severity / priority:** High / P1. This was a cap exploit. Moving a $18.9M non-guaranteed backup to the practice squad and straight back freed $14.7M of cap room this year.
- **Category:** Gameplay
- **Description:** Moving a player to the practice squad overwrote this league year's `base` with the $0.4M practice-squad wage. Promoting him back never restored it.
- **Steps to reproduce (before the fix):** As GM, move a non-starter with no guarantee to the practice squad, then back to active. Compare `capLedger(s).live` before and after.
- **Expected:** no change in cap.
- **Actual:** the cap fell by his base salary minus $0.4M.
- **Root cause (confirmed):** a one-way write to `contract.base[year]`.
- **Fix:**
  - Demotion stores `contract.practiceBase = { year, base, salary }`. It is kept from the first demotion in a league year.
  - Promotion to active (from practice or elevated) restores both values in the same league year, then removes the field.
  - Saves without the field behave as before.
- **Feasibility / risk:** Low. The change is additive, and `validate()` passes.
- **Status:** Verified. Reproduced on the unfixed code. `test-league-clock.mjs` and the full suite pass.
- **Tests:** `test-league-clock.mjs`. After demote and promote, the cap, base and salary are unchanged; a save without `practiceBase` still promotes.
- **Related:** BUG-010. The other practice-squad paths don't apply the wage at all.

### BUG-005 — Other s.week-keyed clocks freeze through the playoffs and offseason

- **System:** Progression and narrative. The affected sites:
  - `reputation.mjs` `syncReputation`, keyed `year:phase:week`;
  - `social-engine.mjs` social round key and fan reaction, keyed `social:year:phase:week`, plus the rivalry preview `preview:year:week`;
  - `arrivals.mjs`, where the weekly league-story cap is keyed `year:phase:week`;
  - `board-meetings.mjs`, where the `cooled()` cooldown counts `s.week`;
  - `conversations.reviewPromises` and `press-consequences` promises, with `due: s.week + 1`;
  - `medical.mjs`, where `reinjuryUntil` has no year;
  - `market.mjs`, where the trade fan reaction is keyed `trade:year:week:partner:give`.
- **Severity / priority:** Medium / P2.
- **Category:** Progression
- **Description:** These are the same root cause as BUG-001 to BUG-003, in lower-impact places:
  - Player reputation does not update between playoff rounds.
  - Fan reactions to social mood happen once for the whole postseason.
  - League arrival stories are capped at 8 for the entire offseason, which is when most signings happen.
  - A board meeting held in the playoffs cools down only at the next season.
  - A promise made in the playoffs never comes due until next season's first round. It is then judged "Review missed" or "Broken" without the player ever having a due week.
  - A re-injury window opened late in the season carries into the next season's early weeks.
- **Steps to reproduce:** confirmed with a harness for reputation. Two playoff rounds leave `player.reputation.lastKey` at `2026:playoffs:17`. The others were confirmed by reading the key expressions listed above.
- **Expected:** each playoff round and offseason week is its own period.
- **Root cause (confirmed):** keys and timers use `s.week`.
- **Proposed solution:**
  - Switch each site to `S.periodKey(s)` (slot keys) or `S.seasonWeek(s)` (counters).
  - Store `year` alongside `reinjuryUntil`.
  - Give promises a `dueAt` in `seasonWeek` units, falling back to the old fields.
- **Feasibility:** High. Each change is small. Do them one at a time, each with a harness assertion.
- **Dependencies / risks:**
  - Changing reputation or social keys alters how often effects apply in the playoffs, so check the fan and drama balance.
  - Keep the regular-season keys identical so existing `seen` lists still dedupe.
- **Fix (Phase 5):**
  - `state.seasonWeek` keeps counting through the offseason (weeks since 1 September of the season year, never below the last playoff value), so no timer runs backwards between the championship and the next season; `state.phaseKey` gives `year:phase:week` in the regular season (old `seen` lists still match) and `periodKey`-based keys in the playoffs and offseason.
  - Reputation (`syncReputation`), the social round key, the arrivals story cap and the trade fan reaction/social keys use `phaseKey`/`periodKey`.
  - Board and team meetings: the cooldown counts `seasonWeek` (entries store `at`; old entries fall back to `week`), and meeting message ids get a per-period suffix in the playoffs/offseason so a second meeting is not swallowed as a duplicate.
  - Promises carry `dueAt` in `seasonWeek` units; `state.promiseClock` judges them (old promises fall back to `due`, which equals `seasonWeek` in the regular season; a promise from an earlier season is overdue). Press claims and "latest press" use `at`.
  - Re-injury windows store `reinjuryYear` and close at the end of their season.
  - Bulletin-board quotes store `period` (live bridge checks it; old saves keep the year/week match).
  - The rivalry preview key stays `preview:year:week`: previews only fire in the regular season.
- **Status:** Verified. `test-league-clock.mjs`: seasonWeek strictly increases from the wild card round through six offseason steps; reputation, social and arrivals keys change every playoff round and offseason week; promises made in the playoffs fall due and are judged in the same postseason; old promises still work; last season's re-injury window is closed; a board meeting held in the wild card round cools down within the postseason/offseason and old cooldown entries still work.

### BUG-006 — Round settlement is not atomic in commitMatch and the legacy holiday

- **System:** Save/Data · `franchise/ui.mjs` `settleRound`, `commitMatch`, legacy `F.holiday`
- **Severity / priority:** Medium / P2. Impact is high when triggered, but no current trigger is known.
- **Category:** Save/Data
- **Description:** After the worker returns, `settleRound` mutates the global state in place, in this order: other games' stats, morale, the log, `state.live = null`, then `L.finishRound`. If anything inside `finishRound` throws, the round is half settled:
  - the user's finished live game is gone;
  - stats are already added, so a retry re-simulates and double-counts them;
  - the next `save()` persists the result.

  The calendar holiday (`calendar-ui.mjs`) restores a `structuredClone` on failure. `commitMatch` and the ui.mjs `F.holiday` do not.
- **Steps to reproduce:** confirmed by code inspection. A harness would need `finishRound` to throw, for example by stubbing a round processor.
- **Expected:** a failed settlement leaves the save as it was before the click.
- **Proposed solution:** in `commitMatch` (and the legacy `F.holiday`), take `const before = structuredClone(state)` before `settleRound`, and restore it in the catch. That matches the calendar path. Alternatively, build the round on a clone and commit through `S.transact`.
- **Feasibility:** High. The change is about four lines. Cloning costs about 30–80 ms on long careers, which the calendar path already pays.
- **Dependencies / risks:** `interviewPending` and `postgameReport()` must run only after a successful settlement.
- **Fix (Phase 5):** `matchday-sim.commitRound(s, results, simulated, { live })` applies the worker stats and decision logs, morale, the result log, `live = null`, `finishRound` and the calendar stage to a `structuredClone` and returns it. `ui.mjs settleRound` (used by commitMatch, the legacy holiday and the calendar) swaps `state` only after it returns, then saves. `interviewPending` and the postgame report still run only after a successful settlement.
- **Status:** Verified. `test-round-settlement.mjs`: a successful settlement leaves the input untouched and adds stats once; a throw inside `finishRound` (corrupt promise list) leaves state, live game, week, standings and log exactly as before, while the old in-place path had already written standings; after repair the round settles once.

### BUG-007 — Dead-money formulas disagree with cut()

- **System:** Gameplay · cap (`world.mjs` market day 3 expiry, `frontOfficeUpkeep`/`cpuRosterUpkeep`, CPU FA releases and practice-squad poaching; `lifecycle.mjs` retirement, void years and camp cuts; `personnel.ensureDraftRoom`)
- **Severity / priority:** Medium / P2.
- **Category:** Gameplay
- **Description:**
  - `contracts.cut()`, `blockers.mjs`, `market.remainingBonus` and `cap-sheet.deadIfReleased` prorate with `bonusCharge` over the signing bonus plus `restructureBonuses`, plus remaining guarantees.
  - About seven other paths compute `max(0, start + prorate − year) × round(bonus / prorate)`. That ignores restructure bonuses, ignores guarantees, and rounds per year instead of using `bonusCharge`'s exact remainder split.
  - As a result, a restructured contract that expires or is retired drops its remaining restructure charges, so the cap is understated.
- **Steps to reproduce:** confirmed by code inspection. Suggested harness: restructure a contract with void years, finish the season and run market day 3. `capLedger(s, team, year).dead` is lower than `cut()` would book for the same contract.
- **Expected:** one dead-money rule.
- **Proposed solution:** add `acceleratedDead(c, year)` to `state.mjs`, with the same loop as `cut()`, and call it from every listed path. Keep any intentional differences, such as "guarantees not owed on expiry", as explicit parameters.
- **Feasibility:** Medium. There are several call sites, and CPU cap balance shifts slightly. Rerun `test-market-realism` and `test-bughunt-sim`.
- **Fix (Phase 5):** `state.acceleratedDead(c, year, { guarantees })` (= `remainingProration` + `remainingGuarantees`) is the one rule. `cut()`, `blockers.releaseSavings`, `cap-sheet.deadIfReleased`, `market.remainingBonus`, the draft-room release, CPU roster upkeep, CPU free-agency releases, camp cuts and expiry use it; retirement and practice-squad poaching pass `guarantees: false` (the player leaves under no obligation / a new contract), as before. CPU releases now also book remaining guarantees, like a user release.
- **Status:** Verified. `test-dead-money.mjs`: on a contract with an odd bonus, void years, a restructure and guarantees, `cut()`, the cap sheet, release savings and `acceleratedDead` agree to the cent (and exceed the old formula); a CPU roster release books the same amount; expiry accelerates the remaining signing and restructure charges. `test-market-realism` and `test-bughunt-sim` pass.

### BUG-008 — Trade preview overstates the incoming player's cap hit

- **System:** Gameplay · `market.mjs` `capDelta` (used by `tradeBlockers` and `evaluateTrade.capAfter`) and `executeTrade`
- **Severity / priority:** Medium / P2. It can block a trade that would fit, or show the wrong room afterwards.
- **Category:** Gameplay
- **Description:**
  - `capDelta` adds the incoming contract's full `capHit`, including this year's bonus proration.
  - `executeTrade` books the remaining bonus as dead money for the old club and zeroes `bonus` and `restructureBonuses` on the moved contract. The receiving club therefore carries base salary only.
- **Steps to reproduce:** in the harness, one partner player had a hit of $1.9M including $0.38M of proration. The preview counts $1.9M; after the trade the user's ledger carries $1.52M.
- **Proposed solution:** in `capDelta`, count incoming players as `capHit − current bonus proration`, using a helper shared with `executeTrade.move`.
- **Feasibility:** High.
- **Fix (Phase 5):** `state.tradeCapMove(c, year)` returns the hit, the dead money the sending club keeps (every remaining bonus charge) and what the receiver carries (hit − this year's proration). `market.capDelta` (preview, blockers, `capAfter`) and `executeTrade` both use it.
- **Status:** Verified. `test-dead-money.mjs` executes several player-for-player trades with prorated bonuses on both sides and checks that each club's ledger change equals the preview (and is below the old preview). `test-actionable-fixes.mjs` builds its "cap short" case from the carried amount (expectation updated: the old case relied on the overstated preview).

### BUG-009 — Quick trade and the trade desk disagree on value and windows

- **System:** AI · `contracts.mjs` `trade` (reached via `F.action('trade')` from `expansion-ui.mjs:904` and `ui.mjs:405`) vs `market.mjs` `evaluateTrade`/`tradeBlockers`/`executeTrade`
- **Severity / priority:** Medium / P2.
- **Category:** AI
- **Description:**
  - **Value:** the quick trade values players as `ovr + (29 − age) × 0.8`. The desk uses the full factor model (age against position peak, need, mode, contract, character).
  - **Windows:** the quick trade blocks Tampering but allows trades during a live draft. `marketWindows` allows Tampering and blocks the live draft.
  - The same one-for-one swap can be accepted by one path and refused by the other.
- **Steps to reproduce:** confirmed by code inspection. In the offseason with `market.phase = "Tampering"`, `C.trade` throws while `tradeBlockers` reports the window as open.
- **Proposed solution:** make `contracts.trade` a thin adapter that builds a proposal and calls `market.executeTrade`, which already applies `evaluateTrade` and `tradeBlockers`. Keep its error messages.
- **Feasibility:** Medium. The quick-trade UI expects one-for-one; check `test-roster-trades` and `test-transactions`.
- **Fix (Phase 2):** `contracts.trade` is now a thin adapter. It builds `{ partner, give: [id], get: [targetId] }`, asks `market.evaluateTrade` (full factor model and `tradeBlockers` windows, cap and roster checks), throws the first blocker's reason, logs a refusal with the desk's reason (plus the 7-day contact cooldown and the fan reaction, as before) and otherwise calls `market.executeTrade`. The obsolete boardroom permit call was dropped (permits are no longer issued).
- **Status:** Verified. `test-ai-valuation.mjs`: across 24 one-for-one swaps the quick trade accepts, refuses or blocks exactly when the desk does, a live game closes both, and the windows match. `test-roster-trades`, `test-transactions`, `test-expansion-ui` and `test-market-realism` pass.

### BUG-010 — Practice-squad wage applied only by movePlayer

- **System:** Gameplay · `personnel.trimRoster`, `world.frontOfficeUpkeep`/`cpuRosterUpkeep`, CPU camp trims in `lifecycle.mjs`
- **Severity / priority:** Medium / P3.
- **Category:** Gameplay
- **Description:**
  - `movePlayer(…, "practice")` charges the $0.4M wage (see BUG-004). Every automatic path only flips `status`, so the full salary stays on the cap.
  - `movePlayer` also hard-codes a 53-man limit for promotion, where compliance allows 90 in the offseason.
- **Steps to reproduce:** confirmed by code inspection (`trimRoster` lines 374–377 only set `status`).
- **Proposed solution:** move "demote to practice" into one helper (status, wage, `practiceBase`) used by all four paths, and use the compliance roster limit for promotion.
- **Feasibility:** Medium. CPU cap room rises at camp, which feeds free agency. Rebalance with `test-market-realism`.
- **Fix (Phase 5):** `state.toPracticeSquad(s, p, year)` / `fromPracticeSquad(s, p, status, year)` are the one move: the wage replaces this league year's base (never below this year's guarantee, never raising a lower salary), the replaced base is remembered and restored by a promotion in the same league year. `movePlayer`, `trimRoster`, the user's front-office upkeep (demotions and promotions), CPU roster upkeep and CPU camp cuts use them. Promotion checks the compliance roster limit (`blockers.rosterLimit`: 90 in the offseason) instead of a hard-coded 53.
- **Status:** Verified. `test-practice-squad.mjs` (trim books the wage and a promotion restores the full hit; CPU upkeep books the wage and remembers the base; guarantee floor and no raise; idempotent; 54th active player allowed in the offseason). `test-league-clock.mjs` (BUG-004 exploit) and `test-market-realism` pass.

### BUG-011 — Peak-age tables disagree

- **System:** AI · `development.mjs`/`ratings.mjs`/`development-ui.mjs` (QB 29, RB 25, …) vs `market-profile.mjs` `PEAK_AGE` (QB 31, RB 26, …)
- **Severity / priority:** Low / P3.
- **Category:** AI
- **Description:** A 30-year-old QB is past peak for development but carries no age penalty in the market. CPU valuations therefore drift from how players actually develop.
- **Fix (Phase 2):** new `franchise/age-curve.mjs` holds the one table (`PEAK_AGES`: QB 29, RB 25, WR 27, TE 28, OL 29, DL 28, LB 27, CB 26, S 28, K/P 32). `development.mjs`, `ratings.mjs` and `development-ui.mjs` read it; `market-profile.PEAK_AGE` is derived as peak + `MARKET_PEAK_OFFSET` (1): the market discounts a player from the first season he can no longer improve. Market peaks moved by at most one year (QB 31→30, CB 28→27, TE/DL 28→29, K/P 34→33; the rest unchanged).
- **Status:** Verified. `test-ai-valuation.mjs` (every position: market peak = development peak + 1; development board peak); `test-guide.mjs` now reads the shared table; `test-market-realism` and `test-coach-development` pass.

### BUG-012 — Pick valuation ignores playoff exits

- **System:** AI · `market.mjs` `projectedSlot` vs `personnel.mjs` draft order
- **Severity / priority:** Low / P3.
- **Category:** AI
- **Description:** `projectedSlot` orders clubs by W–L and rating. The real draft order puts playoff exits first, with the champion at 32. Upcoming picks of playoff teams are mispriced in trades.
- **Fix (Phase 2):** `draftOrder` moved to `franchise/draft-order.mjs` (re-exported by `personnel.mjs`). `projectedSlot` uses it in the offseason before that year's draft, once the playoffs are complete; in season the W–L estimate stays.
- **Status:** Verified. `test-ai-valuation.mjs`: a 13–4 champion's pick is valued at slot 32 and the runner-up's at 31, a 13–4 non-playoff club picks before playoff exits, and the in-season estimate is unchanged. `test-ops-systems` and `test-bughunt-sim` (NFL draft order) pass.

### BUG-013 — Career.load can interleave with a simulation and is not single-flight

- **System:** Save/Data · `career-manager.mjs` `Career.load`
- **Severity / priority:** Medium / P2 if reachable.
- **Category:** Save/Data
- **Description:**
  - `safe()` is checked once at entry, and `switching = true` is set only after several awaits (flush, get).
  - During that window the Ctrl+K palette can start a holiday. `state = candidate` would then land under a running `settleRound`.
  - `load` is not in the `singleFlight` list (`begin`, `confirmBranch`, … are).
  - A failure after `state = candidate` leaves `currentId` and `currentMeta` from different careers.
- **Steps to reproduce:** not yet reproduced. It needs a large save, so the flush is slow, then Load immediately followed by Ctrl+K "Simulate to the next game".
- **Proposed solution:**
  - Set `switching = true` before the first await, and have `isBusy()` include `switching`.
  - Wrap `load` with `singleFlight`.
  - Restore the previous state, id and metadata if the load fails.
- **Fix (Phase 5):** `Career.load` sets the game's busy flag (new `setBusy` passed by ui.mjs) from its first await, so the holiday, calendar and match commit refuse while a load is in flight; it is wrapped in `singleFlight`; if anything fails after the swap, the previous state, id, metadata, payload and league are restored (and the store's active id put back). The busy flag is cleared and the view re-rendered in a `finally`.
- **Reproduction:** not reproduced with a real slow flush (needs a very large save). Browser check instead: `Career.load('no-such-career')` immediately followed by `F.holiday(1)` → the holiday is refused ("Finish the current play…") while the load is in flight, the load fails with "Career not found", the state object is unchanged, and a later calendar sim runs normally.
- **Status:** Verified (browser check; no unit harness for the career manager).

### BUG-014 — Classic draft logs the wrong pick number

- **System:** UI/UX · `personnel.mjs` `draftPick`
- **Severity / priority:** Low / P4.
- **Category:** UI/UX
- **Description:** The log card reads `#${d.cursor}` after `d.cursor++` and `advanceCpuDraft`, which runs the CPU picks up to the user's next pick. The inbox shows the next user pick's number, not the one just made. `draft-room.makeUserPick` is correct.
- **Fix (Phase 5):** `draftPick` reads `overall = d.cursor + 1` before the CPU picks advance the cursor.
- **Status:** Verified. `test-franchise.mjs` checks every user pick's log card in a full sanctioned draft.

### BUG-015 — Double-clicking a conversation choice may answer two steps

- **System:** UI/UX · `career-scenes.mjs` choice handler
- **Severity / priority:** Low / P3.
- **Description:** After a choice, `CI.scene()` re-renders synchronously with the next step's options in the same place. The keyboard path ignores repeats, but mouse clicks have no guard.
- **Reproduction (Phase 5):** confirmed in headless Chrome: a CDP double-click (mousePressed/Released with clickCount 1 then 2) on the first choice answered both steps and closed the conversation.
- **Fix:** `CI.choose` ignores a second choice within 300 ms.
- **Status:** Verified. Same browser check after the fix: one step answered (`choicesMade` 0 → 1, step 1), the conversation stays open.

### BUG-016 — Instant-replay timer is not cancellable and ignores busy

- **System:** UI/UX · `stadium.js` replay `setTimeout(…, 650)`
- **Severity / priority:** Low / P4.
- **Description:** The timer handle is not stored, so `finishMatchPlayback` cannot cancel it, and it does not check `isBusy()`. A quick sim started within 650 ms of a big play can start a replay mid-sim, and "Postgame report" then waits silently until the replay ends.
- **Reproduction:** not reproduced (needs a 3D big play and a quick sim inside 650 ms); confirmed by code inspection.
- **Fix (Phase 5, defensive):** the handle is stored (`replayTimer`), cleared by `finishMatchPlayback` and by the next snap, and the callback returns while `window.gridironBusy()` (ui.mjs busy flag) is true.
- **Status:** Verified. `test-playback-guards.mjs` checks the wiring in stadium.js (WebGL can't run under Node).

### BUG-017 — Legacy F.holiday / F.stopHoliday live until the calendar UI installs

- **System:** Progression · `ui.mjs` `F.holiday`/`F.stopHoliday` vs `calendar-ui.mjs`
- **Severity / priority:** Low / P4.
- **Description:** `installCalendarUI` runs after the asynchronous presentation fetches. A holiday started before then runs the legacy loop. After the install, Stop sets the calendar's flag instead, so the legacy loop runs to the offseason.
- **Reproduction (Phase 5):** headless Chrome with the ratings/production data delayed by 4 s: before the fix `F.holiday(1)` ran the legacy loop during that window.
- **Fix:** the legacy `F.holiday` refuses ("The season calendar is still loading. Try again in a moment.") until `installCalendarUI` has replaced it; if the presentation fails to load, the flag clears and the legacy loop stays as the fallback.
- **Status:** Verified. Browser check: during the delay the holiday is refused; after the install `F.stopHoliday === Calendar.stop`.

### BUG-018 — `animating` stays true if a snap throws

- **System:** UI/UX · `match.js` / `stadium.js` snap
- **Severity / priority:** Low / P4.
- **Description:** `animating = true` is set before `resolveSnap()` with no try/finally. An exception leaves Snap, holidays and `commitMatch` refusing silently until playback is reset.
- **Reproduction:** no natural throw is known; reproduced with a resolver that throws.
- **Fix (Phase 5, defensive):** the 2D snap (match.js) and the 3D snap (stadium.js) resolve inside try/catch; `snapFailed` clears `animating`, logs, toasts "That play could not be run: …" and re-renders.
- **Status:** Verified. `test-playback-guards.mjs`: a throwing resolver leaves `animating` false and a toast; the next snap runs.

### BUG-019 — Update "Reload now" may drop the last debounced autosave

- **System:** Save/Data · `ui/update-banner.mjs` / `update-loader.mjs` → `updates:reload` → `mainWindow.reload()`
- **Severity / priority:** Low / P3.
- **Description:** Autosave is debounced by 450 ms. Reload relies on `pagehide` starting an IndexedDB write that may not complete before the page unloads.
- **Reproduction:** not reproduced on a desktop build (needs a pending update); confirmed by code inspection (the startup loader already saved first; the banner did not).
- **Fix (Phase 5, defensive):** `installUpdateBanner(api, { save })` awaits the career flush (bootstrap's `saveActiveCareer`: autosave + `Career.flush`) before `api.reload()`, disables the buttons meanwhile, and if the save fails it keeps the game open and says so.
- **Status:** Verified. `test-update-banner-save.mjs` (reload waits for the save, a double-click doesn't reload twice, a failed save doesn't reload, bootstrap wiring). `test-update-loader` passes.

### BUG-020 — Unbounded ledgers and quadratic pick-ledger lookups

- **System:** Performance · `f.contracts` (never pruned), `f.dead`, `f.capAdjustments`, `matchups.games`; `market.ensurePickLedger` (448 × `some()` per call, called per pick inside `evaluateTrade`/`suggestPackage`)
- **Severity / priority:** Low / P3. It grows with career length.
- **Category:** Performance
- **Description:** `capLedger` scans every contract ever signed, and it is called per team in market loops and in every `validate()`.
- **Proposed solution:**
  - Index the pick ledger by id once per call.
  - Prune ended contracts older than their last dead-money year at `rollSeason`.
  - Measure first: count contracts after 5 seasons and time `transact` before and after.
- **Measured (Phase 5):** new career: 1,696 contracts; `ensurePickLedger` 0.37 ms per call, `evaluateTrade` with 8 picks 4.4 ms. With 5× the contracts (8,480, as after several seasons) and 2,000 dead-money rows: `capLedger` 0.97 ms per call, `transact` 31 ms.
- **Fix:** `ensurePickLedger` indexes ids in a Set once per call and only rebuilds the array when a past draft needs pruning: 0.37 → 0.04 ms per call; `evaluateTrade` 4.4 → 1.5 ms.
- **Deferred:** pruning ended contracts. `capLedger` at ~1 ms per call is acceptable, and ended contracts are still read by contract history, transactions and dead-money explanations; pruning them safely needs an audit of those readers. Proposed: an index of live contracts per team maintained by the contract functions, if long careers show it is needed.
- **Status:** Verified (pick ledger, `test-pick-ledger.mjs`); contract pruning Deferred.

### BUG-021 — Expired contracts may be logged as releases

- **System:** UI/UX · `transactions.mjs` (`deal.start + deal.years <= s.year`)
- **Severity / priority:** Low / P4.
- **Description:** Expiry runs on offseason market day 3, when `financeYear(s)` is `s.year + 1`. The "expired" test uses `s.year`, so deals ending that league year may be classified as releases.
- **Reproduction (Phase 5):** confirmed: offseason with `leagueYear = year + 1` and a deal whose last season was the one just played (`start + years = year + 1`) moved to free agency is classified "released".
- **Fix:** compare with `financeYear(s)`.
- **Status:** Verified. `test-transactions.mjs` (the real expiry case).

### BUG-022 — Live games: the opponent defense lined up in the user's own front and shell

- **System:** Gameplay · `engine-bridge.mjs` `resolveSnap` (live coaching)
- **Severity / priority:** Medium / P2. Live and simulated games are meant to score alike.
- **Category:** Gameplay
- **Description:** On the user's offensive snaps the live bridge passed `front: m.defense` and `shell: m.shell` to the engine. Those are the user's own defensive front and "Disguise shell" settings, so the opponent's defense mirrored the user's defensive choices. The fast worker answers the user's personnel instead (`matchPersonnel`: base fronts against heavy sets, nickel against 11, dime against empty).
- **Steps to reproduce (before the fix):** start a live game, set the disguise shell to Zero, call an inside run: the opponent defends with a zero-safety shell it never chose.
- **Root cause (confirmed):** the same match fields were used for both sides of the ball.
- **Fix:** on the user's offense the base look is `{ coverage, ...matchPersonnel(m.offense, m.personnel) }`, as in the fast worker; the adaptive layer can replace it with a counter look (`adaptive-ai.mjs`). The live coverage roll (four looks) is unchanged.
- **Status:** Verified. `test-adaptive-ai.mjs` drives the real `engine-bridge.mjs` `resolveSnap` for a full game; all suites pass.
- **Note:** the pre-snap formation drawing (`executionFormation`) still uses `m.defense`; it is presentation only.

### BUG-023 — Engine call-vs-coverage matchups are extreme

- **System:** Gameplay · `engine/execution.mjs`, `engine/rules.mjs`, `franchise/fast-worker.mjs`, `engine-bridge.mjs`
- **Severity / priority:** Medium / P3 (balance).
- **Category:** Gameplay
- **Description:** Measured with the real engine (480 snaps per cell, four real-roster matchups, spot 35): a deep pass averages 9.5 yds against any zone and 20.9 against man coverage; play action 10.4 / 15.7; the quick game 6.7 against Cover 3 but 3.2 against man; a screen 6.4 against zone and −0.1 (5% success) against man. A user who calls "Deep pass" on every snap with "Repeat selected play" averaged 41–44 points a game against coordinators that never adapt.
- **Mitigation (Phase 2):** the adaptive coordinators answer repeated deep shots with two-deep zone shells, which removes the man-coverage snaps the shots feed on: 41.0 → 37.7 points and 12.4 → 10.5 yds/play from Q1 to the second half (`test-adaptive-ai.mjs`). Deep shots cannot be pushed below ~9.5 yds/play without engine changes.
- **Root cause (Phase 5, measured with a scratch harness: 512 engine snaps per call × coverage, four real-roster matchups, spot 35; and 32 fast-worker games of Denver against varied opponents per call, the user calling one play on downs 1–3):**
  - Man defenders steered at the receiver's current spot, so on every vertical route they trailed by ~3 yards; a caught deep ball then ran ~28 yards after the catch against man (vs ~3.5 against zone).
  - Deep completion was 59% at ~17 air yards and short completion 82%: higher than NFL rates at those depths.
  - Play-action fakes pulled linebackers up 65% of the time even when the offense never ran.
- **Fix (targeted):**
  1. A man defender who reads a vertical stem (receiver faster than 4.5 yd/s upfield) or a route past 6 yards stacks 1.5 yards on top of it; short routes are still played tight, so press man keeps beating the quick game (the adaptive counter relies on that).
  2. Deep catch penalty 0.22 → 0.32 and a 0.10 penalty for "Short pass" (completion 59% → 49% deep, 82% → 72% short).
  3. A deep ball is caught at half speed (adjusting to it), so trailing defenders close.
  4. Play-action bite rate = 65% × (run share / 0.45), clamped 0.15–1.15. `rules.runShare` counts the offense's called runs and dropbacks this game (new `runs`/`dropbacks` counters on match stats, shrunk toward 45%); the fast worker and the live bridge pass it as `runShare`. The staff mix (≈45% runs) keeps the old rate.
  - Tried and dropped: a Cover 1 free safety that stays deep (it removed the underneath double that makes press man beat the quick game), a constant man cushion (same problem), a time-based cushion (too late on deep routes), interception odds scaled by flight time (no benefit, more deep INTs).
- **Before → after (yds/play; man coverage column):** deep pass 23.7 → 9.9 (zone 12.2 → 9.4); play action 22.3 → 11.5 (zone 13.5 → 10.4); short pass 12.1 → 7.5 (zone 8.6 → 7.6); quick pass 3.8 → 3.9; screen 0.7 → 1.5 (zone 6.3, unchanged); runs unchanged.
- **Before → after (points a game, one call every snap, adaptive coordinators on / off):** deep pass 37.7 / 41.0 → 25.3 / 25.7; play action 45.8 / 48.5 → 28.4 / 29.4; short pass 35.3 / 38.3 → 26.9 / 27.8; quick pass 20.5 / 24.3 → 20.9 / 23.7; inside run 16.8 / 23.9 → 17.3 / 24.0; staff mix 22.5 / 22.9 → 22.4 / 22.1. Games with 40+ points under deep-shot spam: 47% → 6%.
- **League scoring:** CPU v CPU (48 games) 21.5 → 20.0 points per team (median 21 both, max 42 → 35, INT rate 1.9% → 1.8%); `test-match-calibration` 19.9 → 18.7; `test-user-team-scoring` season 21.0 → 19.8 points per team (max 49 → 45). The drop comes from the deep catch rate; it stays in the calibrated ranges and the median team still scores 21.
- **Test expectations changed (intended):** `test-adaptive-ai` "strong club, deep pass every snap wins > 50%" now bounds what adaptation costs (win rate within 0.15 of the unadapted games): deep-shot spam no longer wins by itself (strongest club vs the 8 weakest: 0.40 win rate without adaptation, 0.33 with). Every other assertion in the four guards is unchanged and passes.
- **Remaining:** the strongest club calling play action every snap against the 8 weakest clubs still scores ~35 a game (its staff mix scores ~22 against them); screens against man still gain ~1.5 yds. Proposed follow-up: a pass-rush pass (engine sack rate is ~1% of dropbacks against ~6.5% in the NFL, so long-developing play action is nearly risk-free) and screen blocking against man.
- **Status:** Verified. `test-match-calibration.mjs`, `test-user-team-scoring.mjs`, `test-tactics-depth.mjs`, `test-adaptive-ai.mjs` and the full suite pass.
### BUG-024 — Fragmented type system (sizes, tracking, faces and `!important` fights)

- **System:** UI/UX · every stylesheet in `dist/`, `ui/pixel.css` typography block
- **Severity / priority:** Medium / P2 (the whole game reads as several products).
- **Category:** UI/UX
- **Description:** The CSS declared 49 distinct px font sizes (including 10.5, 11.5, 12.5, 13.5px), 75 letter-spacing values and three faces (Pixelify Sans, DM Sans, Press Start 2P). `ui/pixel.css` forced DM Sans on every `span`/`b`/`div`/… with `!important`, so screens that wanted the display face fought back with `#app … !important` (351 `!important` type declarations). The same kind of number rendered in DM Sans on one screen and Pixelify on the next ("$31M" on the cap sheet vs the overview tiles); the page title used a `vw`-fluid size (25.9px at 1440 wide), which puts Pixelify's pixel grid on fractional pixels; the sidebar scaled text continuously (11.4px labels); two `font` shorthands were invalid and silently dropped (`kbd` fell back to the browser's monospace).
- **Measured:** 198 distinct (family, size, weight, tracking, case) combinations and 5,079 off-scale or off-family text elements over 74 stops at 1440×900 (docs/ui-audit.md).
- **Fix:** a token layer in `ui/design-system.css` (`--gd-fs-xs…5xl` = 11/12/13/14/16/20/24/28/40px, `--gd-track-display|label|wide`, control heights, frames, spacing); a one-off codemod snapped every size, tracking value, family and stray weight to the tokens; `pixel.css` now sets the body face once on `body` and defines display/label roles without `!important`, and all 387 `!important` type declarations were removed (an element-level computed-style diff before/after the removal changed 39 of 4,641 text elements, all onto scale steps). Page titles are a fixed 24px (20px on phones); scaled sizes (sidebar, loader, lineup board) go through `round(down, …, 1px)` with an 11px floor; Press Start 2P is retired; stadium textures pick the theme's display face; invalid shorthands fixed.
- **Status:** Verified. `test-ui-consistency.mjs` rejects any size, face, tracking, weight or `!important` type declaration outside the system; the browser check finds 0 off-scale text in normal screens (docs/ui-audit.md).

### BUG-025 — Crests pixelated inconsistently (mosaic dots on pages, smooth-jagged in dialogs)

- **System:** UI/UX · `ui/pixel-theme.mjs`, `ui/pixel.css` image rules
- **Severity / priority:** Medium / P3.
- **Category:** UI/UX
- **Description:** In the pixel theme every `img` went through an SVG filter that kept one sample per 3×3 cell and dilated it. On crests with thin outlines (Bills, Chargers) this produced scattered dots rather than pixel art. SVG filters don't render inside top-layer dialogs, so dialogs turned the filter off and showed the 500px PNG nearest-neighbour-downscaled instead: the same crest looked different on the league table and in the club profile.
- **Fix:** the filter is gone. `pixel-theme.mjs` resamples each image once to a grid of 2×2 CSS-pixel blocks (area-averaged with high-quality smoothing, alpha snapped on/off), caches the result per source and size, and the image is drawn with `image-rendering: pixelated` — the same grid as the 2px frames, on pages and in dialogs. Switching to the classic theme restores the original sources. Cross-origin images are left as they are.
- **Status:** Verified. `test-ui-consistency.mjs` (no mosaic filter, pixelation path present) and the browser check (every visible `img` renders pixelated with no filter; before/after crops in docs/ui-audit.md).

### BUG-026 — Buttons, tabs and chips at many heights

- **System:** UI/UX · per-screen stylesheets; shared rule in `ui/pixel.css` "Controls and chips"
- **Severity / priority:** Low / P4.
- **Category:** UI/UX
- **Description:** Single-line text buttons came in 26–40px heights with 11–14px labels (e.g. Inbox categories 29px, News segments 28px, Analysis tabs 39px, Tactics tabs 40px); chips in 16 heights from 15 to 34px across ~20 chip classes.
- **Fix:** three control heights (`--gd-control-sm` 28, `-md` 34, `-lg` 40) applied to `button.small`/`.gd-btn`, every tab and segmented strip, dialog footers and the header toolbar, all with 12px bold labels; one chip spec (11px bold uppercase, label tracking, 20px tall, 2px frame) shared by the common chip classes.
- **Status:** Fixed (partly). Card-like buttons (scheme cards, roster rows) keep their own heights by design; a few rare one-off chips remain. Remaining heights are listed in docs/ui-audit.md.
- **Phase 5:** remainder Deferred. The last ~14 button and chip heights are one-off classes on rare screens; finishing them needs the audit tooling run per screen, which was not cheap within this pass. No change.

### BUG-027 — Body face depends on Google Fonts, which the desktop app blocks

- **System:** UI/UX · `dist/style.css` (`@import` of fonts.googleapis.com), `desktop/protocol.cjs` CSP
- **Severity / priority:** Medium / P2.
- **Category:** UI/UX
- **Description:** DM Sans (body) and Barlow Condensed (classic display) are not bundled; `style.css` imports them from fonts.googleapis.com. The desktop protocol serves every page with `style-src 'self' 'unsafe-inline'; font-src 'self' data:`, which blocks that stylesheet and its fonts, so the shipped desktop game renders body text in the fallback (Segoe UI on Windows, the system UI font on macOS), and the browser build does the same offline. Screenshots taken in a browser with network access show DM Sans, so the desktop app does not match them. Pixelify Sans is bundled and unaffected.
- **Proposed fix:** bundle DM Sans (SIL OFL 1.1, variable TTF/WOFF2, ~100 KB) in `dist/assets/fonts` with its licence, declare it with `@font-face` next to Pixelify in `ui/pixel.css`/`design-system.css`, and drop the Google Fonts `@import`. Not done in this pass: it means downloading a third-party font file, which needs the user's go-ahead.
- **Status:** Open.

### BUG-028 — No single notification priority model

- **System:** Notifications · `newsroom.mjs` and every `postMessage` caller; header bell (`office-ui.mjs`), sidebar chip (`presentation.mjs`), desk (`dashboard-ui.mjs`)
- **Severity / priority:** Medium / P2.
- **Category:** Notifications
- **Description:** Priority was chosen ad hoc by each poster. Press consequences wrote `"high"`, which the inbox does not know, so a player calling the coach out showed no priority at all. Comparable decisions differed ("sets an example" was normal, "wants clarity" important). The press-conference reminder, which blocks Continue, was only "important". The header bell counted every unread message (156 after one simulated season), the sidebar chip counted pending decisions and the desk showed three other numbers, so no badge meant "this needs you".
- **Fix:** `franchise/notify.mjs` defines the tiers (Urgent, Important, General) and a data table that maps every source (decision type, message key, event title) to a tier, preference category, nudge screens and an auto-close rule. Posters may raise a tier, never lower it; older saves are classified on load. `attention()` is the one count behind the bell, sidebar chip, inbox tiles and groups, and the desk.
- **Status:** Verified. `test-notifications.mjs` (mapping for every source, "high" absent from the code, badge counts equal the inbox groups).

### BUG-029 — Duplicate, stale and private notifications

- **System:** Notifications · `newsroom.syncOffice`, `market.processMarketWeek`, `world-events.mjs`
- **Severity / priority:** Medium / P2.
- **Category:** Notifications
- **Description:** Every `S.log` event became an inbox message and a news story. One injury produced "Medical report", "Medical update", "Medical staff decision", "Cleared to return" and "Back in contention" (69 medical messages in a simulated season), and the newspaper printed "Medical staff decision" and "Trade offer received". Trade offers stayed as unread mail after they were accepted, declined or expired, and their subject line did not name the player. A holdout decision stayed pending after the holdout ended; a decision about a player who had been traded stayed open.
- **Fix:** injuries are one thread per episode, updated in place (treatment notes, setbacks and the return are updates on the same message, which returns to the top as unread when availability changes). Event mail and stories follow the source table: private matters are not news, receipts of the user's own moves arrive read, rumours about other clubs are news only. Trade-offer events carry the offer id; the message is titled with the player and club and closes when the offer is accepted, declined or expires. `settleMessages` closes holdout and trade-demand decisions when the cause ends and decisions about departed players (generalising the BUG-001 reminder fix). Several open offers are one attention item.
- **Status:** Verified. `test-notifications.mjs` (thread updates, private news, offers, auto-close, season audit); `test-newsroom-analysis.mjs` updated for the in-place return.

### BUG-030 — Routine notification noise

- **System:** Notifications · `newsroom.processNewsRound`, `syncOffice`
- **Severity / priority:** Low / P3.
- **Category:** Notifications
- **Description:** A 17-round season produced 174 messages: 55 rumours about other clubs, a practice standout every round, a "Reassurance needed" decision every third round for the same injured player.
- **Fix:** practice reports at most every two rounds (`routineAllowed`), one reassurance talk per injury episode, other clubs' rumours as news only. Quiet mode and category switches (BUG-031) let the user file the rest. The same season now produces about 3.8 messages a round.
- **Status:** Verified. `test-notifications.mjs` (per-round budget, practice rate limit).

### BUG-031 — The urgent-pause opt-out was ignored

- **System:** Notifications · Settings → News & workflow (`office-ui.mjs`), `calendar-ui.mjs`, legacy `F.holiday` (`ui.mjs`)
- **Severity / priority:** Low / P3.
- **Category:** Notifications
- **Description:** Settings offered "Pause simulations for urgent decisions". The calendar holiday, the only holiday path once it installs, always paused for urgent decisions and never read the setting; only the legacy holiday did. The switch promised something the game did not do, and turning it off would have let urgent decisions be auto-answered.
- **Fix:** the switch is replaced by a note that urgent items always pause the calendar; both holiday paths ask `holidayBlocker`/the urgent count. The new settings (quiet mode, contextual reminders, inbox categories) only govern Important and General items. The old `pauseOnUrgent` field is kept in saves for compatibility.
- **Status:** Verified. `test-notifications.mjs`, `test-calendar.mjs`.

### BUG-032 — Dead "League", "Transfers" and "Draft room" links

- **System:** Notifications · `newsroom.mjs` (event mail route "League"), `news-articles.mjs` (stories with "Transfers" and "Draft room"), `presentation.mjs` `ROUTE_ALIASES`
- **Severity / priority:** Medium / P2.
- **Category:** Notifications
- **Description:** "Open League", the news "Explore" button on trade-deadline and draft stories and similar links called `W.open` with route names that have no view; the franchise renderer called `views[section]()` on undefined and threw.
- **Fix:** route aliases (League → League desk, Transfers → Market, Draft room → Draft), which also repair links already stored in saves.
- **Status:** Verified. `test-notifications.mjs` checks every message and story route after a simulated season; the browser check opens `W.open('League')` and lands on the League desk.

### BUG-033 — "Sim to next drive" from halftime made no progress

- **System:** Progression · `engine/sim-targets.mjs` `simTargetPlan`
- **Severity / priority:** Medium / P2. Matchday continuation stalls at halftime.
- **Category:** Progression
- **Description:** From halftime the "drive" target compares `m.poss` with the receiving team (1). Before the second half is resumed, `m.poss` still holds the last first-half possession, so when the home team had the ball at the half the target counted as reached before the loop ran: no plays, still at halftime, every time.
- **Steps to reproduce:** found by `test-adaptive-ai` (segmented continuation looped 400 times at halftime after the BUG-023 change altered the first half). Any match at halftime with `poss = 0` and `target: "drive"`.
- **Root cause (confirmed):** `reached()` evaluated stale first-half possession at halftime.
- **Fix:** starting at halftime, nothing is reached until the second half has kicked off (`if (m.halftime) return false` after the halftime-specific targets).
- **Status:** Verified. `test-matchday-sim.mjs` plays a drive from halftime with either team holding the ball at the half; `test-adaptive-ai` segmented continuation matches the one-run game.
