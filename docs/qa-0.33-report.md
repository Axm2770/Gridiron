# QA 0.33 — final report

Scope: the "Game-wide improvements, AI intelligence, bug fixes & quality assurance" brief. Work ran as five
sequential phases, one builder at a time, on branch `qa-0.33`.

| Commit | Phase |
|---|---|
| 6d30eaa | BUG-001 press conference completion |
| e6d276a | Phase 1 — architecture audit, bug log, clock and practice-squad fixes |
| ac5954c | Phase 2 — adaptive AI, AI valuation fixes |
| 1f50381 | Phase 3 — one visual language |
| 138fbc4 | Phase 4 — notification priorities |
| dc32832 | Phase 5 — remaining logged bugs, passing-game engine tuning |

## 1. Bug log

`docs/bug-log.md` is the central log (ID, title, system, description, steps, expected, actual,
severity/priority, root cause, solution, feasibility, risks, status, tests). 33 entries:
31 Verified, 1 Fixed with a deferred remainder (BUG-026), 1 Open (BUG-027).

## 2. Summary of identified issues

- **Frozen season clock (root cause of BUG-001…005).** `s.week` stops at `schedule.length` through the
  playoffs and offseason, so anything keyed by week collided: press conferences, meetings, injuries, IR,
  reputation, fan reactions, board cooldowns, promises.
- **Duplicated rules that disagreed:** dead money (about seven formulas), trade cap preview, practice-squad
  pay (six paths), player valuation (quick trade vs trade desk), peak-age tables.
- **Partial state on failure:** a round that threw mid-settlement left half-applied results.
- **Double-action races:** conversation answers, career load, "Reload now" before the save finished.
- **Engine exploit:** deep-pass and play-action spam averaged 38–48 points a game.
- **Visual drift:** three pixel/body faces, 351 `!important` font overrides, blurry crests, many control heights.
- **Notification noise:** ~10 inbox items a week, 3–5 per injury, private matters shown as news.

## 3. Implemented fixes and improvements

- Round-aware period keys (`S.periodKey`, `S.seasonWeek`, `phaseKey`) used by every week-keyed system.
- Adaptive opponent coordinators (in-game tendencies + season film memory), capped and decaying.
- Transactional round settlement on a state copy.
- One dead-money rule (`acceleratedDead`), one trade cap rule (`tradeCapMove`), one practice-squad move.
- Engine: man coverage stays on top of deep/intermediate routes; play-action bite follows real run share.
- Two-face type system with size tokens, crest resampling, unified controls.
- Priority notification model (`notify.mjs`), deduped threads, contextual reminders, preferences.
- Guards on double actions, replay timers, failed snaps, update reloads.

## 4. Modified files

Per phase, see the commit for the full list. Main areas:
- **Engine:** `dist/engine/execution.mjs`, `rules.mjs`, `sim-targets.mjs`, `dist/engine-bridge.mjs`, `dist/franchise/fast-worker.mjs`.
- **New modules:** `franchise/adaptive-ai.mjs`, `age-curve.mjs`, `draft-order.mjs`, `notify.mjs`, `notify-ui.mjs`.
- **State and rules:** `franchise/state.mjs`, `contracts.mjs`, `cap-sheet.mjs`, `market.mjs`, `personnel.mjs`,
  `matchday-sim.mjs`, `lifecycle.mjs`, `conversations.mjs`, `newsroom.mjs`, `reputation.mjs`, `social-engine.mjs`.
- **UI:** `ui/design-system.css`, `ui/pixel-theme.mjs`, `ui/postgame-report.mjs`, `ui/update-banner.mjs`, and
  most stylesheets (font overrides removed).

## 5. Documentation

- `docs/architecture-audit.md` — how the systems connect, the clock model, known coupling points.
- `docs/ui-audit.md` (+ screenshots) — type scale, faces and control rules.
- `docs/handoff.md` — how to work in the codebase.
- Code comments reference bug IDs at each fix site.

## 6. Automated tests

New: `test-press-completion`, `test-league-clock`, `test-adaptive-ai`, `test-ai-valuation`,
`test-ui-consistency`, `test-notifications`, `test-dead-money`, `test-practice-squad`, `test-round-settlement`,
`test-playback-guards`, `test-update-banner-save`, `test-pick-ledger`.

Results on `qa-0.33`: **85/86 suites pass**. The failure is `test-desktop.mjs`, which always fails on this
machine (symlink EPERM) and passes in CI. `test-ui-consistency` passes; the Electron smoke test prints
`GRIDIRON_SMOKE_OK`. Calibration guards (`test-match-calibration`, `test-user-team-scoring`,
`test-tactics-depth`, `test-adaptive-ai`) pass.

## 7. Outstanding issues and known limitations

- **BUG-027 (Open, by decision):** DM Sans loads from Google Fonts, which the desktop CSP blocks; the
  desktop app and offline play show the system font for body text.
- **BUG-026 remainder (Deferred):** about 14 one-off button/chip heights.
- **BUG-020 contract pruning (Deferred):** about 1 ms per cap check at 8.5k contracts; several screens still read ended contracts.
- **Play-action spam** by the strongest club against the weakest still averages about 35 points a game.
- **Screens against man** gain only about 1.5 yards.
- League scoring dropped about 1.3 points per team (≈20 per team, median 21).

## 8. Feasibility of incomplete improvements

- **Pass rush:** the engine's sack rate is ~1% of dropbacks vs ~6.5% in the NFL. Raising it is the realistic
  fix for play-action spam and would lift screen value; medium effort, touches calibration.
- **Bundling DM Sans:** small effort, needs a font download and licence check (OFL) — awaiting your go-ahead.
- **Contract pruning:** feasible once ended-contract readers move to the transaction log.

## 9. Remaining technical risks

- Engine calibration is now tighter at the low end of the scoring range; future engine changes should keep
  the four calibration guards green.
- Old saves rely on fallbacks for period keys and cooldowns; covered by tests, but very old saves were not replayed.
- Adaptive AI adds state to saves (season film); bounded and decaying, but grows with seasons played.
- The ESM cycle between `conversations.mjs` and `newsroom.mjs` is safe at runtime but fragile to top-level use.
