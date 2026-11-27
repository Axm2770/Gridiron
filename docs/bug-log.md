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
