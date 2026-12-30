# Agent trial plan — Neon Relay

## Setup
Serve locally (`npm start`), open
`http://127.0.0.1:4173/reference/?seed=42&duration=60&players=4&humans=1`.
Bots fill seats 2–4. Human/agent plays seat 1 with key `A` (hold = charge,
release = pass; press while ball flies = catch/intercept/rescue).

## Goal
Finish one match, observe every R1–R5 behaviour, record evidence
(screenshots, `__GAME_STATE__` snapshots, judgement details).

## Rubric (0/1/2 per row, pass = 10/10)
| ID | Observe | 2 points | 1 point | 0 |
|----|---------|----------|---------|---|
| R1 | Charge/pass, catch, perfect intercept, overload rescue | All four occur, judgement detail exposed | Some occur | None / wrong target |
| R2 | Seed replay, same-press grace, no cross-talk | Identical replay, grace grouping correct | Partial | Non-deterministic |
| R3 | Pulse, speed change, combo, shrink elimination | All occur, ring 10→8→6 | Some occur | Absent |
| R4 | Bots fill to 4, pause, settlement, restart | All work, input locked at settlement | Partial | Broken state machine |
| R5 | Offline, HUD = state | 0 external, 0 errors, HUD matches | Minor mismatch | External calls / errors |

## Status

2026-12-30: independent real-browser trial completed in Chromium
(SwiftShader) via `node tools/agent-trial.mjs` using only physical
keyboard events and read-only `window.__GAME_STATE__()` (no test hook).
Session A played seat 1 vs 3 bots (seed 42, 10 s) with pause/resume,
settlement input lock, and `#restart` reset; Session B (`?bots=0`)
executed real-keyboard `intercept` and overload `rescue`. Rubric total
**10/10** on direct browser observations. Record: `logs/agent-trial.md`,
raw run `logs/agent-trial-run.json`, settlement screenshot
`logs/settlement.png`. Earlier rounds in `logs/agent-trial.md` are
superseded history.
