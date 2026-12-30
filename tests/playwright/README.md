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

If the hook is missing (starter, partial, or reference before the hook
lands) tests fail explicitly with that reason — nothing is skipped, and
there is no headless-sim fallback (the starter ships the same complete
`sim.js`, so a fallback would let starter/partial pass). If the vendor
engine is missing, 15/16 fail on `engineVersion: null` and the visible
`#engine-error` overlay.

## Run

```
npm ci && npx playwright install chromium
npm run verify          # full gate: files + vendor hashes + sim tests + 16/16
npm run three-states    # starter FAIL / partial FAIL / reference PASS
npx playwright test     # suite only (starts tools/serve.mjs itself)
```

`NEON_TARGET=starter` runs the suite against the starter (must fail).
`PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH` points Playwright at a system
Chromium in sandboxes that block browser downloads.
