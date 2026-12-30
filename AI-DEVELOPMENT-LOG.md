# AI development log

- 2026-12-29: Research package produced (PlayCanvas offline packaging,
  ray judgement, touch/ghosting, determinism, Playwright WebGL) and
  reviewed by Lux (strict self-review; Gemini audit pending at that
  time). Order #16640 won the same evening ($98, escrow $113, deadline
  2027-01-01 20:18 Beijing).
- 2026-12-30: Skeleton round. Sim interface frozen and implemented as
  UMD pure logic (`reference/sim.js`) with Node unit tests;
  engineering skeleton cloned from #16636 baseline shape; requirements
  / R1–R5 / 16-assertion map written. Vendor PlayCanvas copy left
  pending deliberately — not fabricated or re-downloaded.
- 2026-12-30: Stability + documentation round (parallel with
  Playwright suite work). Wrote `tools/stability.mjs`, ran 20
  full-length headless bot games: 20/20 invariants pass, seed-42
  replay byte-identical, evidence in `logs/metrics.json`. The run
  surfaced the bot-rally deadlock (see `TRIAL-FEEDBACK.md`); scored
  the headless agent trial honestly at 4/10 in `logs/agent-trial.md`
  with rendering items unmeasured due to the vendor blocker, recorded
  three-state as not-yet-run, and finalised README / DELIVERY /
  LICENSES / changelog / trial-feedback documents. No submission,
  buyer contact or repository creation in this round.
