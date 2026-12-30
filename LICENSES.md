# Licences and provenance

Original work: game design, code (`reference/`, `starter/`, `tools/`,
`tests/`, `agent_eval/`), procedural geometry and any procedural audio
are original to this package. Granted to the buyer perpetually and
royalty-free for AI model training and evaluation,
rewriting/modification and redistribution per platform terms. This
grant covers the original work only; third-party components below
remain under their original licences, which continue to apply to any
redistribution.

Third-party components (original licences still apply):

| Component | Version | Upstream | SPDX | Modified | Redistributed |
|-----------|---------|----------|------|----------|---------------|
| PlayCanvas Engine | 2.25.0 | https://github.com/playcanvas/engine | MIT | No | Yes, `vendor/playcanvas.min.js` (SHA-256 `15b1bfec99ac8d0387e2becb68f18446ac9a99dcb16dcd8321c64d109e62eafd`) + `vendor/PLAYCANVAS-LICENSE.txt` (SHA-256 `42fa51ddd556be151a29f381fb97ee975825dcc454e805ea3ea9c079cca04d34`) |
| Playwright (`@playwright/test`) | 1.66.1 | https://github.com/microsoft/playwright | Apache-2.0 | No | No, devDependency only via npm (`package.json`) |

No third-party images, models, fonts or audio files are used. Fonts are
the system font stack; graphics are procedural PlayCanvas primitives.
No real production data, credentials or personal information is included.
