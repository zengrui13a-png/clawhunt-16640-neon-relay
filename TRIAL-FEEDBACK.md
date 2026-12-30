# Trial feedback

## Round 1 — headless agent trial (2026-12-30)

Method: 20 full-length (60 s) bot-only games via
`tools/stability.mjs` + 13 Node unit tests (that round's count;
current suite is 24/24). No browser play was
possible (`vendor/playcanvas.min.js` pending), so this round says
nothing about rendering, HUD, touch feel or human playability.
Full record and R1–R5 scoring (4/10, pass = 10/10 not met):
`logs/agent-trial.md`.

### Finding F1 (critical): bot rally deadlocks after first catch

All 20 games: one throw, one perfect catch (+3), then the holding bot
never throws again; scores freeze at 0/3/0/0 and player 1 always
wins regardless of seed. Root cause: the catching bot's `held` latch
stays true through the catch, and as holder `botInput` keeps
returning `pressed=true` while `chargeStartTick < 0`, so no edge-down
ever starts charging. Affects human+bot matches too whenever a bot
catches.

Fix direction (sim owner, not applied in this round — sim was outside
this task's edit scope): bot releases for ≥1 tick after becoming
holder, or sim clears the latch on holder change. Acceptance check
after fix: re-run `npm run stability` and confirm many throws/catches
per game, intercept/rescue events occurring, seed-dependent winners,
bestCombo > 1; then re-score R1/R3/R4.

### Finding F2: seed currently does not diversify outcomes

Consequence of F1: seeds change pulse/speed timing only (pulse 88,
speed 80, pulse-hit 19 across 20 games) while scores/winner are
constant. Re-check after F1 fix; if winners still concentrate, bot
skill/target-hold variance needs widening.

### Finding F3: rendering trial blocked on vendor copy

R5 (offline zero-external, HUD = state) and all visual items are
unmeasured. `settlement.png` intentionally not produced. Next trial
round runs in browser once vendor + Playwright land, following
`agent_eval/trial-plan.md`, and supersedes the headless scores.

No human trial has been recorded yet; none is claimed.

- 2026-12-30 stability round found bot relay deadlock (catch held-latch);
  fixed in botInput with regression test, stability re-collected 20/20
  with sustained throws/catches. See logs/agent-trial.md update.

## Round 2 — browser agent trial (2026-12-30, superseded by Round 3)

Agent played seat 1 (key A) vs 3 bots in Chromium (SwiftShader),
seed 42, 10 s match, to settlement: seat scores P1=0, P2=5, P3=2,
P4=4 (Player 2 bot won), Node unit tests 16/16 at that round,
catch/perfect judgements and pulse/eliminate/settlement events
observed, engine 2.25.0, external requests 0, console/page errors 0.

## Round 3 — independent two-session browser agent trial (2026-12-30)

`node tools/agent-trial.mjs` using physical keyboard events and
read-only `window.__GAME_STATE__()` only (no test hook):
- Session A (seed 42, 10 s, seat 1 vs 3 bots): `scores [0, 7, 2, 4]`
  (Player 2 bot won), `KeyP` pause froze `tick=94` across 250 ms,
  settlement input locked, `#restart` reset scores to 0
  (`logs/settlement.png`).
- Session B (`?bots=0`, pure-human real keys): triggered `intercept`
  (`dtTicks=0`, `closestApproach=0.4`, same layer 1) and overload
  `rescue` (`power=98`, `dtTicks=-8`, `closestApproach=0.5321`).
All four judgement kinds observed directly in browser (`10/10`),
Node unit tests 24/24 (incl. grace double-press dedup, shrink boundary,
launch-tick symmetry, and settlement latch regressions),
2,000-game invariant fuzzing 0 violations,
external/console/page errors all 0 (`logs/agent-trial-run.json`).

Note on bot behaviour: the rule bots play a conservative pass/catch
strategy and do not actively overload, intercept or rescue
(20-game stability: avgIntercepts=0, avgRescues=0); Session B in
`tools/agent-trial.mjs` and Playwright assertions 03/04 exercise
those mechanisms directly in `?bots=0` pure-human mode.
