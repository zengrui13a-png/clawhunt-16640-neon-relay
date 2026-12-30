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
  14/14, stability re-run sustained rally throw=945/catch=429).
  Vendor engine copy was pending at that point (landed later same day).
- 2026-12-30: Browser-verification round (Gemini re-review hard
  conditions). Ray judgement made genuinely 3D: seats on deck layers
  0/1/2/1, catch ray cast horizontally at the attempter's layer height
  (same-XZ different-layer miss unit-tested), obstacle-pulse sector
  occludes catch rays (`blockedByObstacle`, unit-tested),
  `lastJudgement` exposes layer numbers + ray origin/direction/end and
  the renderer draws that same ray. Bots are an additional mechanism
  for single-player/automated acceptance, not part of the contracted
  2-4 human same-screen input; `?bots=0` pure-human mode added and
  grace/multi-pointer/window assertions run in it. Vendor engine in
  package with SHA-256, CDN-free, local favicon, zero-external network
  listener hard gate. Clean `npm ci` + Playwright 16/16 PASS,
  settlement screenshot and browser agent trial recorded in `logs/`.
