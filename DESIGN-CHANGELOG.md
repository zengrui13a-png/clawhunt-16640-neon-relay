# Design changelog

- 2026-12-29: Research round. Gameplay commitment fixed as
  《Neon Relay 光轨接力》 2–4 player same-screen relay on a rotating
  ring/disc arena — deliberately a different mechanism from #16636
  (not a reskin). Research covered PlayCanvas offline packaging,
  analytic ray judgement vs physics engine, touch/ghosting,
  determinism, Playwright WebGL. Offline口径 defined as local HTTP
  server + zero external requests; `file://` explicitly not claimed
  unless actually tested.
- 2026-12-30: Skeleton round. Cloned #16636 no-build shape (pure JS,
  vendor PlayCanvas v2.25.0, Playwright 1.66.1 exact). Sim API frozen
  v1 (`SIM-API.md`): analytic ray-sphere swept judgement (no Ammo),
  50 ms same-press grace, bots fill to 4, shrink elimination at
  50%/75% (ring 10→8→6), mulberry32 seed, 60 Hz fixed tick.
- 2026-12-30: Stability + documentation round. Added
  `tools/stability.mjs` (20 full-length 60 s headless bot games,
  seed-42 replay pair + fixed seed table, per-tick invariants) and
  finalised README/DELIVERY/LICENSES/logs evidence set. Stability
  exposed a design-level defect: bot rally deadlocked after the first
  catch (held-latch interaction). Fixed in sim the same day (bot
  releases for one tick after becoming holder, plus deterministic
  per-flight catch-timing offset; regression test added, Node suite
  14/14 at that point, stability re-run sustained rally
  throw=945/perfect=504/catch=429 — that round's numbers).
  Vendor engine copy was pending at that point (landed later same day).
- 2026-12-30: Browser-verification round (independent re-review
  hard conditions). Ray judgement made genuinely 3D: seats on deck layers
  0/1/2/1, catch ray cast horizontally at the attempter's layer height
  (same-XZ different-layer miss unit-tested), obstacle-pulse sector
  occludes catch rays (`blockedByObstacle`, unit-tested),
  `lastJudgement` exposes layer numbers + ray origin/direction/end and
  the renderer draws that same ray. Bots are an additional mechanism
  for single-player/automated acceptance, not part of the contracted
  2-4 human same-screen input; `?bots=0` pure-human mode added and
  grace/multi-pointer/window assertions run in it. Vendor engine in
  package with SHA-256, CDN-free, local favicon, zero-external network
  listener hard gate. Node unit tests reached 16/16 (layer-miss and
  pulse-occlusion cases added) and the 20-game stability run was
  re-collected after the 3D rework: 20/20, throw=920, perfect=445,
  catch=458, pulse=88, speed=80, eliminate=40, pulse-hit=6,
  avgBestCombo=15.25, winners player1:6 player2:7 player3:5 tie:2,
  seed-42 replay identical (`logs/stability-metrics.json`; the
  earlier 945/504/429 figures belong to the pre-3D round above).
  Clean `npm ci` + Playwright 16/16 PASS, three-state pattern PASS
  (starter FAIL / partial FAIL / reference PASS), settlement
  screenshot and browser agent trial (10/10) recorded in `logs/`.
- 2026-12-30: Final polish round. Added `.gitattributes` (LF + binary
  `vendor/**`) so Windows default `autocrlf=true` clones preserve exact
  vendor SHA-256. Made overload throws visibly swing wide radially and
  off-angle (`launchRadius`, +15° angle drift, +2.0/+1.2 radial swing;
  synced to `starter/sim.js`, Node unit tests 17/17; non-overload
  20-game stability bit-identical). Strengthened assertion 16 with an
  in-memory non-black rendered-frame pixel check. Upgraded
  `tools/agent-trial.mjs` to an independent 2-session real-browser
  trial (real keys + read-only `__GAME_STATE__()`, no test hook)
  covering all 4 judgement kinds (`catch`, `perfect`, `intercept`,
  `rescue`) plus pause/lock/restart (`10/10`). Fixed cross-platform
  path sanitization and directory filtering in `tools/verify.mjs`,
  `tools/run-three-states.mjs`, `tools/stability.mjs`, `tools/serve.mjs`,
  and `tools/file-url-check.mjs`; removed hardcoded sandbox fallback
  and `#16636` strings from `tools/verify.mjs`.
- 2026-12-30: Final refinement round. Replaced `starter/sim.js` with a
  minimal non-leaking frozen-API skeleton stub (matches `SIM-API.md`
  shape so `starter/` boots cleanly with `implemented: false` and 0
  errors without giving away `reference/sim.js` logic). Added a 1-click
  HUD mode switcher (`1P+Bots` / `2P` / `3P` / `4P`) in
  `reference/index.html` and `reference/game.js`.
- 2026-12-30: Adversarial bug-hunt fixes. Fixed grace-window
  self-tie/double-score bug in `reference/sim.js` (per-player dedup in
  `step()` and `resolveAttempts()`, regression test #18, suite 18/18).
  Fixed `reference/game.js` mode-switch highlight for custom
  `humans`/`players` mixes (`1P+Bots` active only when `humans=1` and
  `players=4`). Passed `?bots=0` through in `starter/game.js`.
- 2026-12-30: Extrapolated audit & 2,000-game invariant-fuzzing seal.
  Hardened `maybeShrink()`/`resolveAttempts()` (purge eliminated
  players from `pendingAttempts`, clear `chargeStartTick`/`held`, sync
  redirected `toHeight` and held `ball.radius`), converged normal-pass
  `ball.radius` to `ringRadius`, latched `wasFlying` for same-tick
  launch symmetry, cleared charging/pending latches in `settle()`,
  cleared touch `pointers` Sets on `clearHeld()`, normalized `humans`
  when `botsFill:false`, and hardened static-server `root + sep`
  guards. Final evidence: 24/24 unit tests, 2,000-game (1,063,380-tick)
  invariant fuzzing 0 violations, stability 20/20 (`throw=968,
  perfect=469, catch=480, drop=15, pulse-hit=5, avgBestCombo=16.25`,
  Node `v24.14.1`), Playwright 16/16, three-states PASS, browser agent
  trial 10/10.
