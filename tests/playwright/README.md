# Playwright suite — 16 assertions

`game.spec.ts` implements the 16 assertions mapped in
`../../requirements.md` section 4 (R1–R5), one test per assertion,
titles numbered 01–16.

## How determinism works

Logic assertions drive the live reference sim synchronously inside one
`page.evaluate()` through the test hook
`window.__NEON_RELAY_TEST__ = { state, sim, stepOnce, setHeld }`
(`state()` = same snapshot as `__GAME_STATE__()`;
`setHeld(playerId, pressed)`;
`stepOnce(inputs?)` with `inputs = [{pressed}, ...]`, or no argument for
held humans + bot inputs; the first `stepOnce` latches off wall-clock
auto-stepping).
The synchronous evaluate cannot interleave with the rAF/setInterval game
loop; sub-scenarios reset via a fresh goto with fixed seed/duration/
humans URL params, and the determinism assertion aligns both runs to
tick 300 before applying scripted inputs, so tick counts are exact with
no wall-clock waiting. Assertions 08/13/14/16
additionally exercise the real keyboard, touch zones, pause, restart
button, and HUD DOM. Assertion 15 registers the zero-external route
guard plus console/pageerror collectors before `goto`.

If the hook is missing (starter, or a build without the hook) tests
fail explicitly with that reason — nothing is skipped, and
there is no headless-sim fallback (`starter/sim.js` is a frozen-API
stub without gameplay logic, and `starter` has no test hook or wiring,
so starter/partial must fail honestly). If the vendor
engine is missing, 15/16 fail on `engineVersion: null` and the visible
`#engine-error` overlay.

## Run

```
npm ci && npx playwright install --with-deps chromium
npm run verify          # full gate: files + vendor hashes + sim tests + 16/16
npm run three-states    # starter 0/16 FAIL / partial (reference, grace+shrink broken) FAIL / reference 16/16 PASS
npx playwright test     # suite only (starts tools/serve.mjs itself)
```

On a Linux machine without `sudo` (or on macOS/Windows), use
`npx playwright install chromium` instead of `--with-deps` and
provide system libraries separately if the browser fails to launch.
`npm run verify` takes no arguments — `?seed=42&duration=10` is
injected internally by the spec — and takes about 1.5–2 minutes
under SwiftShader.
`NEON_TARGET=starter` runs the suite against the starter (must fail).
`PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH` points Playwright at a system
Chromium in sandboxes that block browser downloads.
