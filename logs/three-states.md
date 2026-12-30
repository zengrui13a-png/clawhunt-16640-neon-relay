# Three-state verification — starter FAIL / partial FAIL / reference PASS

Generated: 2026-12-30T00:52:34.400Z

Method: each state ran the full `tools/verify.mjs` gate in a temp copy of
the package (node_modules symlinked when present). `partial` is the starter
with only `implemented: false` flipped to `true` in `starter/game.js` —
no gameplay wiring, no `__NEON_RELAY_TEST__` hook — and must still fail.

| State | Target | Expected | Observed | Verify exit | Playwright | Matches |
|-------|--------|----------|----------|-------------|------------|---------|
| starter | starter | FAIL | FAIL | 1 | 0/16 | yes |
| partial | starter | FAIL | FAIL | 1 | 0/16 | yes |
| reference | reference | PASS | PASS | 0 | 16/16 | yes |

**Pattern: PASS — starter FAIL, partial FAIL, reference PASS.**

## starter (expected FAIL, observed FAIL)

Blockers:
- playwright 16/16: 0/16 passed against target=starter; failing: 01:failed, 02:failed, 03:failed, 04:failed, 05:failed, 06:failed, 07:failed, 08:failed, 09:failed, 10:failed, 11:failed, 12:failed, 13:failed, 14:failed, 15:failed, 16:failed
- zero external / zero console / zero page errors (assertion 15 evidence): external=>0 or unreported, console=>0 or unreported, page=>0 or unreported, engineVersion=null

```
PASS  required files — 18 files present
PASS  spec contains assertions 01-16 — found [01,02,03,04,05,06,07,08,09,10,11,12,13,14,15,16]
PASS  vendor vendor/playcanvas.min.js — sha256 15b1bfec99ac… matches baseline
PASS  vendor vendor/PLAYCANVAS-LICENSE.txt — sha256 42fa51ddd556… matches baseline
PASS  node sim unit tests — 16/16 pass, 0 fail
PASS  playwright installed — @playwright/test 1.66.1
PASS  static server — http://127.0.0.1:43173
FAIL  playwright 16/16 — 0/16 passed against target=starter; failing: 01:failed, 02:failed, 03:failed, 04:failed, 05:failed, 06:failed, 07:failed, 08:failed, 09:failed, 10:failed, 11:failed, 12:failed, 13:failed, 14:failed, 15:failed, 16:failed
FAIL  zero external / zero console / zero page errors (assertion 15 evidence) — external=>0 or unreported, console=>0 or unreported, page=>0 or unreported, engineVersion=null
VERIFY FAIL (target=starter): 2 blocker(s). Evidence: logs/metrics.json, logs/playwright-output.log
```

## partial (expected FAIL, observed FAIL)

Blockers:
- playwright 16/16: 0/16 passed against target=starter; failing: 01:failed, 02:failed, 03:failed, 04:failed, 05:failed, 06:failed, 07:failed, 08:failed, 09:failed, 10:failed, 11:failed, 12:failed, 13:failed, 14:failed, 15:failed, 16:failed
- zero external / zero console / zero page errors (assertion 15 evidence): external=>0 or unreported, console=>0 or unreported, page=>0 or unreported, engineVersion=null

```
PASS  required files — 18 files present
PASS  spec contains assertions 01-16 — found [01,02,03,04,05,06,07,08,09,10,11,12,13,14,15,16]
PASS  vendor vendor/playcanvas.min.js — sha256 15b1bfec99ac… matches baseline
PASS  vendor vendor/PLAYCANVAS-LICENSE.txt — sha256 42fa51ddd556… matches baseline
PASS  node sim unit tests — 16/16 pass, 0 fail
PASS  playwright installed — @playwright/test 1.66.1
PASS  static server — http://127.0.0.1:43180
FAIL  playwright 16/16 — 0/16 passed against target=starter; failing: 01:failed, 02:failed, 03:failed, 04:failed, 05:failed, 06:failed, 07:failed, 08:failed, 09:failed, 10:failed, 11:failed, 12:failed, 13:failed, 14:failed, 15:failed, 16:failed
FAIL  zero external / zero console / zero page errors (assertion 15 evidence) — external=>0 or unreported, console=>0 or unreported, page=>0 or unreported, engineVersion=null
VERIFY FAIL (target=starter): 2 blocker(s). Evidence: logs/metrics.json, logs/playwright-output.log
```

## reference (expected PASS, observed PASS)

Blockers: none.

```
PASS  required files — 18 files present
PASS  spec contains assertions 01-16 — found [01,02,03,04,05,06,07,08,09,10,11,12,13,14,15,16]
PASS  vendor vendor/playcanvas.min.js — sha256 15b1bfec99ac… matches baseline
PASS  vendor vendor/PLAYCANVAS-LICENSE.txt — sha256 42fa51ddd556… matches baseline
PASS  node sim unit tests — 16/16 pass, 0 fail
PASS  playwright installed — @playwright/test 1.66.1
PASS  static server — http://127.0.0.1:43187
PASS  playwright 16/16 — 16/16 passed against target=reference
PASS  zero external / zero console / zero page errors (assertion 15 evidence) — external=0, console=0, page=0, engineVersion=2.25.0
VERIFY PASS (target=reference): 16/16, zero external, zero console/page errors. Evidence: logs/metrics.json
```

Temp copies were deleted after the run.
