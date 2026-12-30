// Full verification gate for Neon Relay (ClawHunt #16640).
//
// Gate = ALL of:
//   1. required package files present (incl. the 16-assertion spec)
//   2. vendor/playcanvas.min.js + vendor/PLAYCANVAS-LICENSE.txt present
//      with the exact SHA-256 of the #16636 baseline copies
//   3. Node sim unit tests pass (tests/sim.test.mjs)
//   4. Playwright suite passes 16/16 against the target
//      (NEON_TARGET=reference default; starter/partial must FAIL)
//   5. assertion 15 evidence: zero external requests, zero console
//      errors, zero page errors
// Exit 0 only if every check passes. Missing vendor / missing Playwright /
// missing browser are explicit FAILs with the blocker named; this script
// never claims 16/16 it did not observe.
//
// Evidence written to logs/: playwright-report.json (raw JSON reporter
// output, or an honest error object), playwright-output.log, metrics.json.
import { spawn, spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:net';
import { homedir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const args = process.argv.slice(2);
const targetArg = args.indexOf('--target');
const target =
  (targetArg >= 0 && args[targetArg + 1]) || process.env.NEON_TARGET || 'reference';
if (!['reference', 'starter'].includes(target)) {
  console.error(`verify: unknown --target ${target} (expected reference|starter)`);
  process.exit(2);
}

const VENDOR_SHA256 = {
  'vendor/playcanvas.min.js':
    '15b1bfec99ac8d0387e2becb68f18446ac9a99dcb16dcd8321c64d109e62eafd',
  'vendor/PLAYCANVAS-LICENSE.txt':
    '42fa51ddd556be151a29f381fb97ee975825dcc454e805ea3ea9c079cca04d34',
};

const REQUIRED_FILES = [
  'requirements.md', 'SIM-API.md', 'README.md', 'LICENSES.md', 'package.json',
  'playwright.config.ts',
  'reference/index.html', 'reference/game.js', 'reference/sim.js',
  'starter/index.html', 'starter/game.js', 'starter/sim.js',
  'tests/sim.test.mjs', 'tests/playwright/game.spec.ts',
  'tools/serve.mjs', 'tools/verify.mjs', 'tools/run-three-states.mjs',
  'agent_eval/trial-plan.md',
];

const checks = [];
const blockers = [];
function check(name, ok, detail) {
  checks.push({ name, ok: !!ok, detail: detail || '' });
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? ` — ${detail}` : ''}`);
  if (!ok && detail) blockers.push(`${name}: ${detail}`);
  return !!ok;
}

// --- 1. required files -------------------------------------------------------
const missing = REQUIRED_FILES.filter((f) => !existsSync(join(root, f)));
check(
  'required files',
  missing.length === 0,
  missing.length ? `missing: ${missing.join(', ')}` : `${REQUIRED_FILES.length} files present`,
);

// Spec must really contain assertions 01-16 (guards against a gutted suite).
let specAssertions = [];
const specPath = join(root, 'tests/playwright/game.spec.ts');
if (existsSync(specPath)) {
  const src = readFileSync(specPath, 'utf8');
  specAssertions = [...src.matchAll(/^\s*test\(\s*['"](\d\d)\b/gm)].map((m) => m[1]);
}
const expectedIds = Array.from({ length: 16 }, (_, i) => String(i + 1).padStart(2, '0'));
check(
  'spec contains assertions 01-16',
  JSON.stringify(specAssertions) === JSON.stringify(expectedIds),
  `found [${specAssertions.join(',') || 'none'}]`,
);

// --- 2. vendor hashes ----------------------------------------------------------
const vendor = {};
for (const [file, expected] of Object.entries(VENDOR_SHA256)) {
  const path = join(root, file);
  if (!existsSync(path)) {
    vendor[file] = { exists: false, sha256: null, expected, ok: false };
    check(
      `vendor ${file}`,
      false,
      'MISSING — copy PlayCanvas Engine v2.25.0 (MIT) verbatim from the ' +
        '#16636 baseline (see vendor/README.md); engine assertions 15/16 ' +
        'cannot pass without it',
    );
  } else {
    const sha256 = createHash('sha256').update(readFileSync(path)).digest('hex');
    vendor[file] = { exists: true, sha256, expected, ok: sha256 === expected };
    check(
      `vendor ${file}`,
      sha256 === expected,
      sha256 === expected ? `sha256 ${sha256.slice(0, 12)}… matches baseline` : `sha256 ${sha256} != expected ${expected}`,
    );
  }
}

// --- 3. Node sim unit tests ------------------------------------------------------
const simRun = spawnSync(
  process.execPath,
  ['--test', '--test-reporter=tap', 'tests/sim.test.mjs'],
  { cwd: root, encoding: 'utf8', timeout: 120_000, maxBuffer: 16 * 1024 * 1024 },
);
const simOut = `${simRun.stdout || ''}${simRun.stderr || ''}`;
const tapCount = (label) => {
  const m = simOut.match(new RegExp(`^# ${label} (\\d+)`, 'm'));
  return m ? Number(m[1]) : null;
};
const simTests = {
  pass: tapCount('pass'),
  fail: tapCount('fail'),
  total: tapCount('tests'),
  exitCode: simRun.status,
  ok: simRun.status === 0 && (tapCount('fail') ?? 1) === 0 && (tapCount('pass') ?? 0) > 0,
};
check(
  'node sim unit tests',
  simTests.ok,
  simTests.total !== null
    ? `${simTests.pass}/${simTests.total} pass, ${simTests.fail} fail`
    : `exit ${simRun.status}, TAP summary not found`,
);

// --- 4. Playwright 16 assertions ---------------------------------------------------
const pwCli = join(root, 'node_modules/@playwright/test/cli.js');
const pwInstalled = existsSync(pwCli);
let pwVersion = null;
if (pwInstalled) {
  try {
    pwVersion = JSON.parse(
      readFileSync(join(root, 'node_modules/@playwright/test/package.json'), 'utf8'),
    ).version;
  } catch { /* version stays null */ }
}

function freePort() {
  return new Promise((resolve, reject) => {
    const srv = createServer();
    srv.once('error', reject);
    srv.listen(0, '127.0.0.1', () => {
      const { port } = srv.address();
      srv.close(() => resolve(port));
    });
  });
}

async function waitForServer(baseURL, child, timeoutMs = 10_000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    if (child.exitCode !== null) return false;
    try {
      const res = await fetch(`${baseURL}/reference/`);
      if (res.ok) return true;
    } catch { /* not up yet */ }
    await new Promise((r) => setTimeout(r, 150));
  }
  return false;
}

function collectSpecs(suites, out = []) {
  for (const suite of suites || []) {
    for (const spec of suite.specs || []) out.push(spec);
    collectSpecs(suite.suites, out);
  }
  return out;
}

const playwright = {
  installed: pwInstalled,
  version: pwVersion,
  browserExecutable: null,
  ran: false,
  exitCode: null,
  total: 0,
  passed: 0,
  failed: 0,
  assertions: {},
  zeroExternal: false,
  zeroConsoleErrors: false,
  zeroPageErrors: false,
  engineVersion: null,
};
let pwReport = null;
let pwLog = '';

if (!pwInstalled) {
  check(
    'playwright installed',
    false,
    'node_modules/@playwright/test missing — run: npm ci && npx playwright install chromium',
  );
  pwReport = {
    error: 'Playwright not installed; suite not run',
    suites: [],
    stats: { expected: 0, unexpected: 0, skipped: 0 },
  };
  pwLog = 'Playwright not installed (node_modules/@playwright/test/cli.js missing).\n' +
    'Run: npm ci && npx playwright install chromium\n';
} else {
  check('playwright installed', true, `@playwright/test ${pwVersion || '(version unknown)'}`);
  const port = Number(process.env.PORT) || (await freePort());
  const baseURL = process.env.NEON_BASE_URL || `http://127.0.0.1:${port}`;
  // Browser: explicit env wins; otherwise Playwright's bundled Chromium.
  // Some sandboxes block browser downloads and provide a system Chromium;
  // only fall back to it when no bundled browser cache exists.
  let executable = process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH || null;
  if (!executable) {
    const cacheDir = join(
      process.env.PLAYWRIGHT_BROWSERS_PATH ||
        join(process.env.HOME || '', '.cache/ms-playwright'),
    );
    let bundled = false;
    try {
      bundled = readdirSync(cacheDir).some(
        (d) =>
          d.startsWith('chromium') &&
          (existsSync(join(cacheDir, d, 'chrome-linux/chrome')) ||
            existsSync(join(cacheDir, d, 'chrome-linux64/chrome')) ||
            existsSync(join(cacheDir, d, 'chrome-headless-shell-linux64/chrome-headless-shell'))),
      );
    } catch { /* no browser cache */ }
    const sandboxChrome = '/opt/hatch/bin/hatch-chromium-sandbox';
    if (!bundled && existsSync(sandboxChrome)) executable = sandboxChrome;
  }
  playwright.browserExecutable = executable;

  const server = spawn(process.execPath, ['tools/serve.mjs'], {
    cwd: root,
    env: { ...process.env, PORT: String(port) },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  let serverLog = '';
  server.stdout.on('data', (d) => { serverLog += d; });
  server.stderr.on('data', (d) => { serverLog += d; });
  try {
    const up = await waitForServer(baseURL, server);
    if (!up) {
      check('static server', false, `did not come up at ${baseURL} — ${serverLog.trim()}`);
      pwReport = { error: `static server did not start at ${baseURL}`, suites: [] };
      pwLog = `Static server failed to start at ${baseURL}\n${serverLog}\n`;
    } else {
      check('static server', true, baseURL);
      const env = {
        ...process.env,
        PORT: String(port),
        NEON_BASE_URL: baseURL,
        NEON_TARGET: target,
      };
      if (executable) env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH = executable;
      const run = spawnSync(
        process.execPath,
        [pwCli, 'test', 'tests/playwright/game.spec.ts', '--reporter=json'],
        { cwd: root, env, encoding: 'utf8', timeout: 300_000, maxBuffer: 64 * 1024 * 1024 },
      );
      playwright.ran = true;
      playwright.exitCode = run.status;
      const stdout = run.stdout || '';
      const stderr = run.stderr || '';
      try {
        pwReport = JSON.parse(stdout.slice(stdout.indexOf('{'), stdout.lastIndexOf('}') + 1));
      } catch {
        pwReport = {
          error: 'could not parse Playwright JSON reporter output',
          suites: [],
          rawStdoutTail: stdout.slice(-4000),
        };
      }
      const specs = collectSpecs(pwReport.suites);
      const lines = [];
      for (const spec of specs) {
        const id = (spec.title.match(/^(\d\d)\b/) || [])[1] || spec.title;
        const results = (spec.tests || []).flatMap((t) => t.results || []);
        const status = results.length ? results[results.length - 1].status : 'unknown';
        playwright.assertions[id] = status;
        playwright.total += 1;
        if (status === 'passed') playwright.passed += 1;
        else playwright.failed += 1;
        lines.push(`${status === 'passed' ? 'PASS' : 'FAIL'}  ${spec.title} [${status}]`);
        const annotations = (spec.tests || []).flatMap((t) => [
          ...(t.annotations || []),
          ...(t.results || []).flatMap((r) => r.annotations || []),
        ]);
        for (const a of annotations) {
          if (a.type === 'external-requests') playwright.zeroExternal = a.description === '[]';
          if (a.type === 'console-errors') playwright.zeroConsoleErrors = a.description === '[]';
          if (a.type === 'page-errors') playwright.zeroPageErrors = a.description === '[]';
          if (a.type === 'engine-version' && a.description) playwright.engineVersion = a.description;
        }
        for (const r of results) {
          for (const e of r.errors || []) {
            lines.push(`      ${String(e.message || e).split('\n').slice(0, 6).join('\n      ')}`);
          }
        }
      }
      pwLog = [
        `Playwright @playwright/test ${pwVersion || '?'} target=${target} baseURL=${baseURL}` +
          (executable ? ` executable=${executable}` : ' executable=(playwright bundled chromium)'),
        `exit code: ${run.status}`,
        ...lines,
        stderr.trim() ? `\n--- stderr ---\n${stderr.trim()}` : '',
        specs.length === 0 ? `\n--- raw stdout (tail) ---\n${stdout.slice(-4000)}` : '',
      ].join('\n') + '\n';
    }
  } finally {
    server.kill('SIGTERM');
  }
}

check(
  'playwright 16/16',
  playwright.ran && playwright.total === 16 && playwright.passed === 16,
  playwright.ran
    ? `${playwright.passed}/${playwright.total} passed against target=${target}` +
      (playwright.failed
        ? `; failing: ${Object.entries(playwright.assertions).filter(([, s]) => s !== 'passed').sort(([a], [b]) => a.localeCompare(b)).map(([id, s]) => `${id}:${s}`).join(', ')}`
        : '')
    : 'suite not run (see blocker above)',
);
check(
  'zero external / zero console / zero page errors (assertion 15 evidence)',
  playwright.zeroExternal && playwright.zeroConsoleErrors && playwright.zeroPageErrors,
  playwright.assertions['15']
    ? `external=${playwright.zeroExternal ? 0 : '>0 or unreported'}, ` +
      `console=${playwright.zeroConsoleErrors ? 0 : '>0 or unreported'}, ` +
      `page=${playwright.zeroPageErrors ? 0 : '>0 or unreported'}, ` +
      `engineVersion=${playwright.engineVersion}`
    : 'assertion 15 did not report evidence',
);

// --- evidence files ------------------------------------------------------------------
const pass = checks.every((c) => c.ok);
const metrics = {
  generatedAt: new Date().toISOString(),
  environment: {
    node: process.version,
    playwright: pwVersion,
    viewport: '1280x720',
    chromiumArgs: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'],
  },
  target,
  pass,
  checks,
  blockers,
  missingFiles: missing,
  specAssertions,
  vendor,
  simTests,
  playwright,
};
// Evidence files must not leak this machine's absolute paths (the raw
// Playwright JSON report embeds cwd/configFile/rootDir/outputDir).
// Rewrite the package root and cwd to '.' and the home dir to '~'
// before anything is written to logs/.
function sanitizePaths(text) {
  let out = String(text);
  for (const [abs, rel] of [[root, '.'], [process.cwd(), '.'], [homedir(), '~']]) {
    if (abs && abs !== '/') out = out.split(abs).join(rel);
  }
  return out;
}
mkdirSync(join(root, 'logs'), { recursive: true });
writeFileSync(
  join(root, 'logs/playwright-report.json'),
  sanitizePaths(JSON.stringify(pwReport, null, 2)) + '\n',
);
writeFileSync(
  join(root, 'logs/playwright-output.log'),
  sanitizePaths([
    `Neon Relay verify — target=${target} — ${metrics.generatedAt}`,
    '',
    ...checks.map((c) => `${c.ok ? 'PASS' : 'FAIL'}  ${c.name}${c.detail ? ` — ${c.detail}` : ''}`),
    '',
    '--- node sim unit tests (TAP) ---',
    simOut.trim(),
    '',
    '--- playwright ---',
    pwLog.trim(),
    '',
    pass ? 'VERIFY: PASS (16/16, zero external, zero errors)' : 'VERIFY: FAIL (see blockers)',
    '',
  ].join('\n')),
);
writeFileSync(
  join(root, 'logs/metrics.json'),
  sanitizePaths(JSON.stringify(metrics, null, 2)) + '\n',
);

console.log(
  pass
    ? `VERIFY PASS (target=${target}): 16/16, zero external, zero console/page errors. Evidence: logs/metrics.json`
    : `VERIFY FAIL (target=${target}): ${blockers.length} blocker(s). Evidence: logs/metrics.json, logs/playwright-output.log`,
);
process.exit(pass ? 0 : 1);
