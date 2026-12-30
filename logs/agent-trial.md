# Agent trial record — Neon Relay (independent browser round, 2026-12-30)

Independent real-browser evidence (`node tools/agent-trial.mjs`, using
ONLY physical keyboard inputs and read-only `window.__GAME_STATE__()`,
NO test hook):

- **Session A (main match, `?seed=42&duration=10&players=4&humans=1`)**:
  seat 1 (`KeyA`) vs 3 bots reached settlement (`scores: [0, 7, 2, 4]`,
  winner Player 2 bot), observed `catch`/`perfect`, `pulse`, `eliminate`,
  and `settlement`; verified `KeyP` pause froze `tick=90` across 250 ms
  and resumed cleanly; verified settlement input lock (`KeyA` changed
  nothing); verified `#restart` click reset to `playing` with all
  scores 0. Screenshot: `logs/settlement.png`.
- **Session B (pure-human `?seed=42&duration=180&players=4&bots=0`)**:
  physical keys drove a real `intercept` (`player=3`, `dtTicks=-3`,
  `closestApproach=0.4253`, `playerLayer=1`, `targetLayer=1`) and a real
  overload throw (`power=100`, `overload=true`) + `rescue` (`player=1`,
  `dtTicks=-7`, `closestApproach=0.4997`).

Environment: Chromium (SwiftShader), 1280×720, PlayCanvas `2.25.0`,
`external=0`, `consoleErrors=0`, `pageErrors=0`. Raw JSON:
`logs/agent-trial-run.json`. Supplementary executable evidence:
`npm run verify` (16/16 Playwright PASS, 17/17 Node sim tests,
20/20 stability, `logs/three-states.md` PASS).

| ID | Score | Basis |
|----|-------|-------|
| R1 | **2/2** | All 4 judgement kinds (`catch`, `perfect`, `intercept`, `rescue`) observed directly in Chromium via physical keys (`logs/agent-trial-run.json`) |
| R2 | **2/2** | Seed-42 replay & 50 ms grace verified in Node/Playwright 05–08; four physical keys (`KeyA`/`KeyL`/`KeyV`/`KeyN`) exercised in `?bots=0` without cross-talk |
| R3 | **2/2** | `pulse`, `eliminate`, `settlement` observed directly in browser trial; stability 20/20 covers `pulse=88`, `speed=80`, `eliminate=40`, `pulse-hit=6` |
| R4 | **2/2** | Bots filled 4, `KeyP` pause froze tick 90, settlement input locked, `#restart` reset all scores to 0, screenshot saved (`logs/settlement.png`) |
| R5 | **2/2** | Zero external requests, zero console/page errors, PlayCanvas `2.25.0` rendered non-black frame, HUD matches `__GAME_STATE__` (assertion 16) |

**Total: 10/10** (independent browser agent trial covering all four
judgement kinds + pause/lock/restart directly without borrowing test
assertions for R1). Superseded historical rounds below are retained
as audit history only.

---

## Superseded logic-only round (historical, 2026-12-30)

Historical record only — superseded by the browser round at the top
of this file (10/10). The numbers below (throw=945, perfect=504,
catch=429, avg best combo 15.7, pulse-hit=5) are that pre-3D-rework
round's stability run; the final stability run after the 3D layered
ray rework is throw=920, perfect=445, catch=458
(`logs/stability-metrics.json`). At the time of this round the
evidence was headless/logic only and browser rows scored 0.

| ID | Score | Basis |
|----|-------|-------|
| R1 charge/pass, catch, perfect, intercept, overload rescue | **1/2** | Sustained rally: throw=945, perfect=504, catch=429 in 20 games; overload rescue unit-tested. Intercept/rescue never occur in bot play (0 events), browser occurrence unmeasured. |
| R2 seed replay, grace, no cross-talk | **1/2** | Seed-42 replay identical; 50 ms grace + held latch unit-tested; spec logic verified in Node. Four-key/four-zone browser cross-talk unmeasured. |
| R3 pulse, speed, combo, shrink | **2/2** | Pulse=88, speed=80, shrink 10→8→6 with 40 eliminations, avg best combo 15.7, pulse-hit=5 observed headless. |
| R4 bots fill 4, pause, settlement, restart | **1/2** | Bots fill 4, 20/20 settle legal winner/tie, pause/settlement-lock/restart unit-tested. Browser pause/restart keys unmeasured. |
| R5 offline, HUD = state | **0/2** | Unmeasured: vendor missing in this package, no rendering/HUD/external-request evidence. 0 = no evidence, reviewer to run. |

**Logic total at the time: 5/10 (historical).** The browser run
(16/16, three-state reference PASS, settlement.png, browser agent
trial 10/10) has since been completed and is recorded at the top of
this file.

---

## Appendix — superseded headless round (historical, do not use as current score)

The section below is the earlier 2026-12-30 headless round (4/10,
13/13 unit tests, bot-rally deadlock not yet fixed). It is kept only
as trial history and is **superseded** by the logic-only round above
(5/10, 14/14, deadlock fixed) and in turn by the browser round at
the top of this file (10/10, 16/16).

## What this round is — and is not

This is a **headless sim-layer trial**, not the browser agent trial in
`agent_eval/trial-plan.md`. `vendor/playcanvas.min.js` (PlayCanvas
Engine v2.25.0) has not landed yet, so the reference cannot render and
no browser play, screenshot, HUD check or external-request measurement
was possible. Scores below reflect only evidence actually observed;
unmeasured rendering items score 0/1, never 2. The browser trial must
be re-run after vendor + Playwright land; this file will be superseded
then, not edited into a pass retroactively.

Environment: Node v24.22.1, `reference/sim.js` (UMD pure logic),
bots fill all 4 seats (`humans=0`), 60 s matches at 60 Hz.

## Evidence run 1 — 20-game stability (`npm run stability`)

Real console output, 2026-12-30 (full per-game detail in that
round's stability metrics; final run: `logs/stability-metrics.json`):

```
stability: 20 games x 60s, bots fill 4 seats, headless sim
  run  1 seed=42 ticks=3600 winner=1 scores=0/3/0/0 catch=1 intercept=0 rescue=0 ring=10->8->6 PASS
  run  2 seed=42 ticks=3600 winner=1 scores=0/3/0/0 catch=1 intercept=0 rescue=0 ring=10->8->6 PASS
  run  3 seed=1 ticks=3600 winner=1 scores=0/3/0/0 catch=1 intercept=0 rescue=0 ring=10->8->6 PASS
  run  4 seed=2 ticks=3600 winner=1 scores=0/3/0/0 catch=1 intercept=0 rescue=0 ring=10->8->6 PASS
  run  5 seed=3 ticks=3600 winner=1 scores=0/3/0/0 catch=1 intercept=0 rescue=0 ring=10->8->6 PASS
  run  6 seed=5 ticks=3600 winner=1 scores=0/3/0/0 catch=1 intercept=0 rescue=0 ring=10->8->6 PASS
  run  7 seed=7 ticks=3600 winner=1 scores=0/3/0/0 catch=1 intercept=0 rescue=0 ring=10->8->6 PASS
  run  8 seed=11 ticks=3600 winner=1 scores=0/3/0/0 catch=1 intercept=0 rescue=0 ring=10->8->6 PASS
  run  9 seed=13 ticks=3600 winner=1 scores=0/3/0/0 catch=1 intercept=0 rescue=0 ring=10->8->6 PASS
  run 10 seed=17 ticks=3600 winner=1 scores=0/3/0/0 catch=1 intercept=0 rescue=0 ring=10->8->6 PASS
  run 11 seed=19 ticks=3600 winner=1 scores=0/3/0/0 catch=1 intercept=0 rescue=0 ring=10->8->6 PASS
  run 12 seed=23 ticks=3600 winner=1 scores=0/3/0/0 catch=1 intercept=0 rescue=0 ring=10->8->6 PASS
  run 13 seed=29 ticks=3600 winner=1 scores=0/3/0/0 catch=1 intercept=0 rescue=0 ring=10->8->6 PASS
  run 14 seed=31 ticks=3600 winner=1 scores=0/3/0/0 catch=1 intercept=0 rescue=0 ring=10->8->6 PASS
  run 15 seed=37 ticks=3600 winner=1 scores=0/3/0/0 catch=1 intercept=0 rescue=0 ring=10->8->6 PASS
  run 16 seed=101 ticks=3600 winner=1 scores=0/3/0/0 catch=1 intercept=0 rescue=0 ring=10->8->6 PASS
  run 17 seed=2024 ticks=3600 winner=1 scores=0/3/0/0 catch=1 intercept=0 rescue=0 ring=10->8->6 PASS
  run 18 seed=31337 ticks=3600 winner=1 scores=0/3/0/0 catch=1 intercept=0 rescue=0 ring=10->8->6 PASS
  run 19 seed=65535 ticks=3600 winner=1 scores=0/3/0/0 catch=1 intercept=0 rescue=0 ring=10->8->6 PASS
  run 20 seed=4294967295 ticks=3600 winner=1 scores=0/3/0/0 catch=1 intercept=0 rescue=0 ring=10->8->6 PASS
seed42 replay identical: true (sha256 dccff9f8d2b0ea3c…)
winner distribution: {"player1":20}
events total: {"start":20,"throw":20,"perfect":20,"pulse":88,"speed":80,"eliminate":40,"pulse-hit":19,"settlement":20}
STABILITY PASS: 20/20 games, 206.1ms wall
```

All 20 games satisfied every invariant (settles at tick 3600, legal
winner, ring 10→8→6 monotonic, no NaN/Infinity in snapshots, finite
non-decreasing scores, settlement event present) and the seed-42 pair
ended byte-identical.

## Evidence run 2 — Node unit tests

`node --test tests/sim.test.mjs`: 13/13 pass (ray-sphere sweep,
seed reproducibility/divergence, charge/throw, overload rescue,
catch window boundary, 50 ms grace, held latch, pause/settlement
lock/restart, shrink elimination, bot fill, frozen snapshot, config
clamping).

## Critical finding — bot rally deadlocks after the first catch

Every bot-only game is identical in outcome: one throw (tick 31),
one perfect catch by player 1 (tick 71, +3), then **no further throw
for the remaining ~59 s**. Scores freeze at 0/3/0/0, winner is always
player 1, and the seed changes only pulse/speed timing, never the
result. Root cause traced in sim (not fixed in this round — sim is
outside this task's edit scope):

- The catching bot holds `pressed=true` through the catch, so its
  `held` latch stays true.
- As new holder, `botInput` returns `pressed=true` because
  `chargeStartTick < 0`, but the held latch means no new edge-down
  ever fires, so charging never starts and the ball is never thrown.

Trace (seed 42): tick 120/600/3599 all show `holder=1, p1 held=true,
chargeStart=-1, score=0/3/0/0`. This also affects human+bot matches
whenever a bot catches. Fix direction for the sim owner: bot releases
for at least one tick after becoming holder (or sim clears the latch
on holder change), then re-run stability — a healthy run should show
many throws/catches per game and seed-dependent winners. Until then,
bot-fill is structurally present but not a playable rally.

## Rubric scoring (evidence-based, this round)

| ID | Score | Basis |
|----|-------|-------|
| R1 charge/pass, catch, perfect, intercept, overload rescue | **1/2** | Charge/pass + perfect catch observed 20/20; judgement detail exposed in snapshot/unit tests. Intercept, rescue, overload never occur in bot play (0 events in 20 games); rescue only scripted in unit tests. Rally deadlock above. |
| R2 seed replay, grace, no cross-talk | **1/2** | Seed-42 replay byte-identical (sha256 in metrics.json); 50 ms grace + held latch unit-tested. Four-key/four-zone cross-talk untested — no browser run (vendor missing). |
| R3 pulse, speed, combo, shrink | **1/2** | Pulse (88), speed changes (80), shrink 10→8→6 with 2 eliminations/game all observed. Combo never builds (bestCombo=1 in all 20 games, deadlock), so combo scoring/pulse combo-clear not meaningfully observed. |
| R4 bots fill 4, pause, settlement, restart | **1/2** | Bots fill 4 and all 20 games settle with legal winner; pause freeze / settlement input lock / restart clear unit-tested. But bot rally deadlocks after one catch, and browser pause/restart keys untested. |
| R5 offline, HUD = state | **0/2** | Not measured: `vendor/playcanvas.min.js` missing, reference cannot render, no external-request/console/HUD evidence exists. 0 = no evidence, not an observed failure. |

**Total: 4/10. Pass threshold 10/10 not met.** Blocking items:
(1) bot rally deadlock fix + stability re-run, (2) vendor engine copy,
(3) Playwright 16 assertions + browser agent trial incl.
`settlement.png`. No screenshot was fabricated for this round.

## Update 2026-12-30 (deadlock fixed, evidence re-collected)

Bot relay deadlock fixed in sim botInput: a bot that caught while holding
releases for one tick before charging (held-latch release), plus
deterministic per-flight catch-timing offset (-12..+12 ticks) so bot
catches mix perfect/ordinary. Regression test added
(`bot relay does not deadlock after a catch`), Node suite now 14/14 PASS.

Stability re-run after fix (that round, pre-3D-rework): 20/20 PASS,
events throw=945, perfect=504, catch=429, pulse=88, speed=80,
eliminate=40, drop=6, pulse-hit=5; winner distribution player0:1
player1:8 player2:2 player3:8 tie:1; seed42 replay identical.
Final stability re-run after the 3D layered-ray rework:
throw=920, perfect=445, catch=458, pulse-hit=6, avgBestCombo=15.25,
winners player1:6 player2:7 player3:5 tie:2 — see
`logs/stability-metrics.json`.
Rubric R1/R3/R4 headless evidence is now sustained-relay; browser/render
rows remain unmeasured until vendor file lands (R5 still 0, not claimed).
