# Architecture overview and audit notes (0.33 QA, phase 1)

This is a map of how the game fits together, written for whoever fixes the bugs in
`docs/bug-log.md`. It covers the seams that break most easily. Read it alongside `AGENTS.md` and
`docs/handoff.md`.

## Modules

| Layer | Files | Notes |
| --- | --- | --- |
| Boot | `dist/index.html`, `bootstrap.mjs` | Loads the classic scripts in order (`game.js` → `match.js` → `atmosphere.js` → `stadium.js`). `stadium.js` imports `engine-bridge.mjs`, then `franchise/ui.mjs`. |
| Classic globals | `game.js`, `match.js` | Global `let state`, `view`, `render()`, `save()`, `animating`, plus legacy views. Later modules wrap these functions: `commitMatch`, `advance`, `snap`, `beginLive` and others. |
| Franchise UI shell | `franchise/ui.mjs` | `installFranchise`: the `F.*` actions, the `action()` transaction dispatcher, `settleRound`, `commitMatch`, the busy flag, then the async presentation install (calendar, career manager, guides). |
| Domain | `franchise/*.mjs` without `-ui` | Pure functions over an explicit `s`, with no DOM. `state.mjs` owns migration, validation, `transact`, the cap ledger, roles, and now the league-clock helpers. |
| Views | `franchise/*-ui.mjs`, `dist/ui/*.mjs` | String-template renderers on `views[...]`, plus `window.*` handlers (`Office`, `Ops`, `Calendar`, `MD`, `Career`, …). |
| Engine | `dist/engine/*.mjs`, `franchise/fast-worker.mjs`, `franchise/play-calling.mjs` | The live game (`engine-bridge.mjs`) and the worker share `execution.mjs`, `rules.mjs` and play calling. Rendering never feeds back into results. |
| Desktop | `desktop/main.cjs`, `protocol.cjs`, `preload.cjs`, `updater.cjs`, `smoke.cjs` | A sandboxed renderer on the `gridiron://game` protocol. The preload exposes only the update channels. The updater handles content swaps and app swaps through a helper process. |

## State shape

There is one root career object, `state`:

- **Season fields:** `year`, `week`, `phase` (`season` | `playoffs` | `offseason`), `team`, `teams[32]` (standings), `schedule[week][]`, `playoffs.rounds[]`, `live` (the current match), `lastMatch`, `interviewPending`.
- **Players:** `roster` (own players), `agents` (free agents), `prospects`.
- **`franchise`** holds everything else:
  - `clubs[32].players` (other rosters);
  - `contracts`, `dead`, `capAdjustments` and `rollover`, which make up the cap ledger;
  - `calendar` (the market stage; `leagueYear` drives `financeYear`) and `calendarSim` (the dated clock);
  - `market`, `draft`, `postseason`;
  - the narrative and support systems: `office`, `cinema`, `social`, `depth`, `medical`, `matchups`, `eventLog`, `pressRoom`, `arrivals`, `ceremonies`, `scoutDesk`, and others.

Money is integer cents. Own players are never duplicated into `clubs[team].players`.

The league clock catches people out. `s.week` counts regular-season rounds. After the last one it stays at `schedule.length` for the rest of the year: every playoff round and the whole offseason, until `rollSeason` sets it to 0 and increments `s.year`. Two other values keep moving:

- `franchise.postseason.round`, during the playoffs;
- `franchise.calendarSim.date`, all year.

Note also that `financeYear(s)` is `s.year + 1` from the championship to camp.

Use `S.periodKey(s)` for one slot per week, per playoff round or per offseason week. Use `S.seasonWeek(s)` for a week counter that advances through the playoffs. BUG-001, BUG-002, BUG-003 and BUG-005 all come from keying on `year:week`.

## Data flow: one round

1. **Calendar** (`calendar-core.mjs` is the clock authority). The holiday loop in `calendar-ui.mjs` (`Calendar.start`) asks `nextCalendarAction` for the next step: a day or a game.
   - A day runs `advanceCalendarDay`. That covers facilities, offseason stages, `frontOfficeUpkeep`, the market days and rumors, through `advanceDate`, which also handles career time, scouting reports and ceremonies.
   - A game runs `prepareCalendarGame`, then `settleRound`.
   - The loop pauses if anything is urgent: `officeCounts(...).urgent`, `interviewPending` or an active cinema scene.
2. **Rounds** (`ui.mjs` `settleRound`). It builds `roundJob`s (`matchday-sim.mjs`, seeded by year, week and playoff round) for every unplayed fixture except the finished live game, and runs them in a module `Worker` (`fast-worker.mjs`, 120 s timeout).
3. **Match engine.** The worker runs the shared execution and rules reducers. Its results are scores, per-player stat records and decision logs.
4. **Settlement** (`lifecycle.finishRound`). It works through scores and standings, then:
   - `recordMatchups`, `processDevelopment`, `recordRound`, `processCoachRound`;
   - `settleCalendarRound`, which is idempotent per round key;
   - week or playoff advancement, then `reviewPromises`;
   - the news round, board round, social round, depth round and medical week.

   `commitMatch` then sets `interviewPending`, which is the postgame press conference.
5. **News and inbox.** `newsroom.mjs` (`processNewsRound`, `syncOffice`) turns the event log (`event-bus.mjs`, with idempotent `emitGameEvent` keys) and the round results into stories, messages and pending decisions. `office-ui.mjs` renders them, and `ui/message-cards.mjs` draws the cards.

## UI routing

- **Opening a screen.** `W.open(route, tab)` (`presentation.mjs`, using `NAV_GROUPS` and `ROUTE_ALIASES`) sets `view`/`section` and calls `render()`. `W.back()` follows the in-app trail. `navigation-ui.mjs` owns the tabs.
- **Applying a change.** Every mutation should go through `S.transact` (clone → mutate → validate → replace), usually via `action()` or a module's `mutate`. It is guarded by `busy`/`isBusy()`.
- **While a sim is running.** `installMatchdaySim` wraps the match controls so they refuse to run while a worker owns the clock.

## Save and load

- `career-manager.mjs` keeps careers in IndexedDB (`save-store.mjs`, database `gridiron-careers-v1`).
- `save()` sets a dirty flag and arms a 450 ms debounce.
- `flush()` serialises synchronously, so it never captures a half-done mutation, and chains writes on `writeChain` so they never overlap.
- `pagehide` and `visibilitychange` flush.
- Loading runs `S.migrate` (additive; the `franchise.version === 1` branch), then `ensureCareerRatings`.
- `game.js` keeps the old localStorage key for browsers without the career store.

## Workers

There are two workers, `settleRound` (every fixture in a round) and `MD.run` (live quick-sim to a target). Both spawn `fast-worker.mjs` per call. `MD.run` checks a match fingerprint (`applyMatchSegment`) before it applies a result; `settleRound` does not, and relies on `busy` to keep the state still.

## Desktop shell

- **Renderer.** `main.cjs` creates a sandboxed, context-isolated window. `protocol.cjs` serves `dist` with path and symlink checks.
- **Updater.** `updater.cjs` downloads content or app updates from GitHub Releases. New content must call `updates:ready` within 45 s or it is rolled back.
- **Smoke test.** `--gridiron-smoke-test` opens the workspace, runs a one-play worker and prints `GRIDIRON_SMOKE_OK`.

## Fragile seams

- **Week-keyed state.** Anything keyed or timed by `s.week` freezes from the wild card round to the next season. BUG-001 to BUG-003 and BUG-005 moved every such clock to `periodKey`/`seasonWeek`/`phaseKey`/`promiseClock` (state.mjs).
- **In-place settlement.** `settleRound` and `finishRound` mutate the global state. Every UI path now settles through `matchday-sim.commitRound`, which works on a clone and swaps it in only on success (BUG-006).
- **Duplicated rules.** Dead money (BUG-007), trade value and windows (BUG-009), practice-squad wages (BUG-010) and peak ages (BUG-011) each had more than one implementation. Fixed: `state.acceleratedDead`/`tradeCapMove` (BUG-007/008), `state.toPracticeSquad`/`fromPracticeSquad` (BUG-010), the quick-trade adapter (BUG-009), `age-curve.mjs` (BUG-011).
- **Late UI installation.** `installCalendarUI` and the career manager install asynchronously, after data fetches. Until then the legacy `F.holiday` refuses with "still loading" (BUG-017); `Career.load` holds the busy flag and is single-flight (BUG-013).
- **Wrapped globals.** Several modules wrap the same classic globals in sequence (`commitMatch`, `advance`, `startCareer`, `beginLive`). Change install order carefully. A wrapper that throws before calling `previous` silently disables the rest.

## Notifications

Audited in QA phase 4 (bug log BUG-028 to BUG-032, category Notifications).

**Sources.** Inbox mail comes from `newsroom.postMessage` (decisions, interview and promise reminders, injury threads, practice reports, rehab talks) and from every `S.log` event, which `syncOffice` used to turn into both a message and a news story. Other posters: board meetings and checkpoints (`board-meetings.mjs`), ceremonies (combine, Hall of Fame, honours), press consequences, scouting reports, staff retirements and growth. Live signals with no mail: compliance (`complianceReport`), medical treatment decisions (`medicalBoard`), the trade desk's open offers, locker-room dilemmas (Club overview desk), rumours about your club (League desk), the press conference (`interviewPending`, Continue button). Surfaces: header bell, sidebar Inbox chip, inbox tiles, Club overview desk and attention strip, calendar pause banner, toasts (action feedback only), cutscenes (press, ceremonies).

**What the audit found.** A simulated 17-week season produced 174 inbox messages (156 unread) and ~10 per round: every injury arrived as three to five messages ("Medical report", "Medical update", "Medical staff decision", "Cleared to return", "Back in contention"); 55 rumours about other clubs; a practice report every week; private matters (trade offers to you, staff interviews, "Medical staff decision") printed in the newspaper; trade offers stayed in the inbox after they were accepted, declined or expired; a press-consequence priority "high" outside the model; the "Pause simulations for urgent decisions" switch that the calendar ignored; and links to "League", "Transfers" and "Draft room", which have no screen. Badges disagreed: the bell counted every unread message, the sidebar counted decisions, the desk counted three different numbers.

**Model.** `franchise/notify.mjs` is the one priority model. `SOURCES` maps every source to a tier (Urgent, Important, General, or `stored` when the poster decides from state it just read), a preference category, whether event mail and news are produced, the screens a contextual nudge may appear on and a `resolve` function that closes the message when the matter is settled elsewhere. `EVENT_RULES` maps every `S.log` title to a source; `messageSource` classifies messages from older saves by key prefix, decision type or title. The table tier is a floor; a poster may raise it (`postedTier`). Messages keep the legacy `priority` field in step so older code reads the same values. `alerts(s)` derives live items (compliance, injured starters before the next game, treatment decisions, dilemmas, contracts ending this league year, the trade deadline, combine/tampering/free agency/draft within seven days) from the state on every call, so they cannot go stale. `attention(s)` merges open urgent/important messages and alerts, folds several open trade offers into one item and drops an injury report when an alert already covers that player; every badge, the inbox tiles and groups (`attentionIndex`) and the desk read it.

**Delivery.** `notify-ui.mjs`: the header bell shows urgent + important (red when anything is urgent); one urgent strip and up to two important nudges render under the page title on the screens they concern (urgent ones also on the Club overview), never modal, hideable for the session, never during a live game, and not on Inbox/Calendar/Settings, which have their own lists. The inbox opens with "Needs attention now" (live alerts) and groups messages into Urgent / Important / Everything else. Medical mail is one thread per injury, updated in place. `holidayBlocker` is the single rule for the calendar: it pauses only for the press conference, a conversation in progress or an urgent pending decision; compliance stops game days through `assertCanAdvance`; important items never pause it.

**Preferences.** `office.preferences` gains `quiet`, `nudges` and `categories` (lazy-initialised by `ensurePreferences`, additive for old saves). Quiet mode files General items; a category switch mutes that category's information messages. Urgent items and open tasks are never muted, and the settings panel says so.

**Limits.** Category switches apply to the inbox only; the News page keeps every story and has its own sections and Following filter. Strip/nudge dismissal is per session (not saved). Important decisions that are not answered are still answered with option A at the due round, as before (they never pause the calendar). Fresh careers start with every contract running to 2029, so the expiring-contract reminder first appears in later seasons.
