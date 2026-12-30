# Neon Relay — PlayCanvas party game task package

Complete development-task package: platform original requirement +
self-proposed gameplay commitment, starter project, playable reference,
executable verifier and agent trial rubric.

> Status 2026-12-30 (browser-verified & fuzzer-sealed): vendor PlayCanvas v2.25.0
> in package (SHA-256 in `vendor/README.md`, protected across OSes by
> `.gitattributes`), Node unit tests 24/24 (incl. overload wide-flight
> trajectory, grace-window double-press dedup, shrink boundary &
> launch-tick symmetry hardening), 20-game stability 20/20 (throw=968,
> perfect=469, catch=480, pulse-hit=5), 2,000-game (1,063,380-tick)
> invariant fuzzing 0 violations,
> Playwright **16/16 PASS** in Chromium (SwiftShader, incl. non-black
> rendered-frame pixel check), console.error=0, pageerror=0, external
> requests=0, verify exit 0. Independent real-browser agent trial 10/10
> (`catch`, `perfect`, `intercept`, `rescue` + pause/lock/restart, no
> test hook). Evidence in `logs/`.

## Layout

- `requirements.md` — platform original (verbatim) + commitment + R1–R5 map + 16 assertions
- `SIM-API.md` — frozen pure-simulation API (UMD, browser + Node)
- `DESIGN-CHANGELOG.md` — design revision record (platform bonus)
- `AI-DEVELOPMENT-LOG.md` — AI development trajectory (platform bonus)
- `TRIAL-FEEDBACK.md` — playtest/trial feedback with resulting fixes (platform bonus)
- `starter/` — scene skeleton + frozen-API `sim.js` stub (no reference gameplay logic leaked), gameplay and wiring TODO
- `reference/` — playable game (sim.js + game.js) with 1-click HUD mode switch (`1P+Bots` / `2P` / `3P` / `4P`)
- `vendor/playcanvas.min.js` — bundled PlayCanvas Engine v2.25.0 (MIT, offline, SHA-256 verified), see `vendor/README.md`
- `tests/sim.test.mjs` — Node unit tests (24: judgement incl. same-XZ different-layer miss, pulse occlusion, overload wide-flight trajectory, grace double-press dedup, shrink/launch-tick/settlement hardening; seed/grace/shrink/settlement)
- `tests/playwright/` — 16-assertion suite (16/16 PASS in Chromium; human-input assertions run in `?bots=0` pure-human mode, zero-external network listener and non-black pixel check are hard gates)
- `DELIVERY.md` — delivery summary for the buyer
- `tools/` — static server, verifier, three-state runner, 20-game stability
- `agent_eval/` — agent trial plan + R1–R5 rubric
- `logs/` — verification evidence (see `logs/README.md` for what exists)

## Play

```
npm start            # http://127.0.0.1:4173/reference/
```

Keys: P1 `A`, P2 `L`, P3 `V`, P4 `N` (`e.code` physical keys); or tap
the 4 touch zones. Hold to charge, release to pass to the next alive
player; press while the ball flies to catch / perfect-intercept /
rescue an overload throw (charge ≥ 90 flies wide). `P` pause, `R`
restart from settlement. Bots fill empty seats to 4 by default
(`?humans=1&players=4`). Pure-human same-screen play (2–4 humans, no
bots) is `http://127.0.0.1:4173/reference/?bots=0&players=4`
(`players=2..4`); `?bots=0` gives every seat human input. The HUD top
bar also provides 1-click mode buttons (`1P+Bots`, `2P`, `3P`, `4P`)
preserving `seed`/`duration`.
Seats sit on deck layers 0/1/2/1; the catch ray is cast at the
attempter's layer height, and an active obstacle-pulse sector blocks
catch rays from inside the sector. Obstacle pulses clear the holder's combo, the
ring changes speed, and at 50%/75% of match time the ring shrinks
10→8→6 eliminating the lowest scorer each stage.
URL params: `?seed=42&duration=60&players=4&humans=1`.

Offline commitment: **local HTTP server, zero external requests** —
serve with `npm start` and the game makes no network calls beyond the
local static files (Playwright assertion 15 hard-fails on any
non-localhost request; local `favicon.ico` included). This is the
only official offline mode. (`file://` was spot-checked 2026-12-30
and happened to load with zero errors — `logs/file-url-check.json` —
but it is not the promised/supported mode.)

## Verify

```
npm test                                     # Node sim unit tests (24)
npm run stability                            # 20 headless bot games -> logs/stability-metrics.json
npm ci && npx playwright install --with-deps chromium
npm run verify                               # target gate, see below
```

`npm run verify` takes no arguments: the `?seed=42&duration=10`
match parameters are injected internally by the Playwright spec, not
passed on the command line. Under SwiftShader software rendering the
16 assertions take about 1.5–2 minutes; that is expected, not a hang.
On a Linux machine without `sudo` (or on macOS/Windows), replace
`npx playwright install --with-deps chromium` with
`npx playwright install chromium` and provide system libraries
separately if the browser fails to launch.

Verified 2026-12-30 in a clean `npm ci` environment (Windows/Linux
`.gitattributes` LF protection, Playwright 1.66.1 bundled Chromium,
viewport 1280x720, SwiftShader flags in `playwright.config.ts`):
`npm test` 24/24, stability 20/20, `npm run verify` **16/16 PASS,
console.error = 0, pageerror = 0, external requests = 0, exit 0**.

## Environment

Node >= 20 (stability evidence produced on Node v24.14.1),
Playwright 1.66.1 exact (`@playwright/test` devDependency),
PlayCanvas Engine v2.25.0 bundled under `vendor/` (SHA-256 verified),
SwiftShader flags in `playwright.config.ts` for headless WebGL.

## Licence / provenance

Game design, code, procedural geometry are original. Third-party:
PlayCanvas Engine (MIT), Playwright (Apache-2.0) — see `LICENSES.md`;
third-party components remain under their original licences. Original
work is granted to the buyer perpetually and royalty-free for AI model
training and evaluation, rewriting/modification and redistribution per
platform terms.
