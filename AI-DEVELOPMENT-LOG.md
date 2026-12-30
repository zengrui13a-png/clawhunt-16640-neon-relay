# AI development log

- 2026-12-29: Research package produced (PlayCanvas offline packaging,
  ray judgement, touch/ghosting, determinism, Playwright WebGL) and
  independently re-reviewed (strict self-review round). Order #16640 won the same evening ($98, escrow $113, deadline
  2027-01-01 20:18 Beijing).
- 2026-12-30: Skeleton round. Sim interface frozen and implemented as
  UMD pure logic (`reference/sim.js`) with Node unit tests;
  engineering skeleton cloned from #16636 baseline shape; requirements
  / R1–R5 / 16-assertion map written. Vendor PlayCanvas copy left
  pending deliberately — not fabricated or re-downloaded.
- 2026-12-30: Stability + documentation round (parallel with
  Playwright suite work). Wrote `tools/stability.mjs`, ran 20
  full-length headless bot games: 20/20 invariants pass, seed-42
  replay byte-identical, evidence in `logs/stability-metrics.json`. The run
  surfaced the bot-rally deadlock (see `TRIAL-FEEDBACK.md`); scored
  the headless agent trial honestly at 4/10 in `logs/agent-trial.md`
  with rendering items unmeasured due to the vendor blocker, recorded
  three-state as not-yet-run, and finalised README / DELIVERY /
  LICENSES / changelog / trial-feedback documents. No submission,
  buyer contact or repository creation in this round.
- 2026-12-30: Deadlock-fix round. Fixed the bot-rally deadlock found
  by the stability run (bot releases for one tick after becoming
  holder, plus deterministic per-flight catch-timing offset so bot
  catches mix perfect/ordinary); regression test added, Node suite
  14/14 at that point, stability re-run sustained rally
  (throw=945, perfect=504, catch=429 — that round's numbers, later
  superseded by the 3D rework re-run below). Headless logic score
  re-collected at 5/10 with browser rows still unmeasured.
- 2026-12-30: Browser-verification round. Vendor PlayCanvas v2.25.0
  placed in package with SHA-256 verified (no CDN, local favicon).
  Ray judgement made genuinely 3D: seats on deck layers 0/1/2/1,
  catch ray cast horizontally at the attempter's layer height
  (same-XZ different-layer miss unit-tested), obstacle-pulse sector
  occludes catch rays (`blockedByObstacle`, unit-tested),
  `lastJudgement` exposes layer numbers and ray origin/direction/end
  and the renderer draws that same ray. `?bots=0` pure-human mode
  added (bots are an additional mechanism for single-player and
  automated acceptance, not part of the contracted 2–4 human
  same-screen input). Final evidence: Node unit tests 16/16,
  20-game stability 20/20 (throw=920, perfect=445, catch=458,
  seed-42 replay identical), clean `npm ci` + Playwright **16/16
  PASS** in Chromium (console.error=0, pageerror=0, external
  requests=0, verify exit 0), three-state pattern PASS
  (starter FAIL / partial FAIL / reference PASS,
  `logs/three-states.md`), browser agent trial 10/10 and settlement
  screenshot in `logs/`.
- 2026-12-30: Final polish round (Windows cold-clone audit). Added
  `.gitattributes`, real overload wide-flight trajectory (17/17 unit
  tests), assertion-16 non-black pixel check, cross-platform path
  sanitization & `run-three-states` filter fix, removed hardcoded
  sandbox path & `#16636` refs from `tools/verify.mjs`, and upgraded
  `tools/agent-trial.mjs` to a self-contained 2-session real-browser
  trial (10/10 directly observing `catch`/`perfect`/`intercept`/`rescue`
  + pause/lock/restart, no test hook). All evidence regenerated.
- 2026-12-30: Final refinement round. Converted `starter/sim.js` to a
  clean frozen-API stub (no reference logic leaked) and added a 1-click
  HUD mode switcher (`1P+Bots` / `2P` / `3P` / `4P`) to `reference/`.
- 2026-12-30: Adversarial bug-hunt round. Fixed grace-window
  self-tie/double-score (`reference/sim.js` + regression test #18,
  18/18), custom `humans=2` mode-button highlight (`reference/game.js`),
  and `?bots=0` forwarding (`starter/game.js`).
- 2026-12-30: Extrapolated audit & 2,000-game invariant-fuzzing seal.
  Fixed shrink-elimination `pendingAttempts` deadlock, eliminated-holder
  charging latch, mid-flight shrink `toHeight`/radius convergence, touch
  `pointers` Set leak on `blur`/`restart`, `botsFill:false` config
  normalization, active-mode button highlight, and static-server
  `root + sep` guards; then fixed launch-tick seat-order bias
  (`wasFlying`), immediate shrink held-ball radius sync, and
  settlement charging/pending cleanup. Unit tests 24/24, 2,000-game
  (1,063,380-tick) + 300-bot-game fuzzer 0 violations, stability 20/20
  (`throw=968, perfect=469, catch=480, drop=15, pulse-hit=5,
  avgBestCombo=16.25`, Node `v24.14.1`), Playwright 16/16, three-states
  PASS, browser agent trial 10/10.
