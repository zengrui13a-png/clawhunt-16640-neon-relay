// Real-browser autonomous agent trial for Neon Relay (ClawHunt #16640).
//
// Uses ONLY the read-only window.__GAME_STATE__() snapshot and real physical
// keyboard inputs (KeyA/KeyL/KeyV/KeyN/KeyP/KeyR + #restart button). Never
// touches window.__NEON_RELAY_TEST__ or sim internals.
//
// Session A: main match (?seed=42&duration=10&players=4&humans=1) — seat 1
//   vs 3 bots, verifies pause/resume tick freeze, finishes to settlement,
//   saves logs/settlement.png, checks settlement input lock and restart.
// Session B: pure-human match (?seed=42&duration=20&players=4&bots=0) —
//   demonstrates real-browser intercept (P4 KeyN steals P1->P2 pass in the
//   perfect window) and overload rescue (P1 overloads >=95 power, P3 KeyV
//   rescues the wide-flying ball).
//
// Writes logs/agent-trial-run.json and logs/settlement.png. Exit 0 only when
// all observed gates pass with zero external/console/page errors.
import { chromium } from '@playwright/test';
import { createServer } from 'node:http';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { extname, join, normalize, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(fileURLToPath(new URL('..', import.meta.url)));
const KEYS = ['KeyA', 'KeyL', 'KeyV', 'KeyN'];
const types = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.ico': 'image/x-icon',
  '.json': 'application/json',
  '.png': 'image/png',
};

const server = createServer(async (req, res) => {
  let rel = decodeURIComponent(new URL(req.url, 'http://127.0.0.1').pathname);
  if (rel.endsWith('/')) rel += 'index.html';
  try {
    const file = normalize(join(root, rel));
    if (!(file === root || file.startsWith(root + sep))) {
      res.writeHead(403).end('forbidden');
      return;
    }
    const body = await readFile(file);
    res.writeHead(200, { 'content-type': types[extname(file)] || 'application/octet-stream' });
    res.end(body);
  } catch {
    res.writeHead(404).end('not found');
  }
});

await new Promise((r) => server.listen(0, '127.0.0.1', r));
const port = server.address().port;
const baseURL = `http://127.0.0.1:${port}`;
await mkdir(join(root, 'logs'), { recursive: true });

const browser = await chromium.launch({
  args: ['--no-sandbox', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'],
});

function attachCollectors(page) {
  const external = [];
  const consoleErrors = [];
  const pageErrors = [];
  page.on('request', (r) => {
    try {
      const u = new URL(r.url());
      if ((u.protocol === 'http:' || u.protocol === 'https:') &&
          !['127.0.0.1', 'localhost', '::1'].includes(u.hostname) &&
          !external.includes(r.url())) {
        external.push(r.url());
      }
    } catch { /* data:/blob: */ }
  });
  page.on('console', (m) => { if (m.type() === 'error') consoleErrors.push(m.text()); });
  page.on('pageerror', (e) => pageErrors.push(String(e)));
  return { external, consoleErrors, pageErrors };
}

async function runSessionA() {
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
  const c = attachCollectors(page);
  await page.goto(`${baseURL}/reference/?seed=42&duration=10&players=4&humans=1`);
  await page.waitForFunction(() => typeof window.__GAME_STATE__ === 'function');

  const judgements = {};
  const events = {};
  let engineVersion = null;
  let held = false;
  let pauseTested = false;
  let pauseCheck = { ok: false };

  const t0 = Date.now();
  while (Date.now() - t0 < 120_000) {
    const s = await page.evaluate(() => window.__GAME_STATE__());
    engineVersion = s.engineVersion;
    if (s.lastJudgement) judgements[s.lastJudgement.kind] = true;
    for (const e of s.events) events[e.type] = true;
    if (s.phase === 'settlement') break;

    if (!pauseTested && s.tick >= 90) {
      pauseTested = true;
      if (held) { await page.keyboard.up('KeyA'); held = false; }
      await page.keyboard.press('KeyP');
      await page.waitForFunction(() => window.__GAME_STATE__().phase === 'paused', undefined, { timeout: 5000 });
      const tPause = await page.evaluate(() => window.__GAME_STATE__().tick);
      await page.waitForTimeout(250);
      const tAfter = await page.evaluate(() => window.__GAME_STATE__().tick);
      await page.keyboard.press('KeyP');
      await page.waitForFunction(() => window.__GAME_STATE__().phase === 'playing', undefined, { timeout: 5000 });
      pauseCheck = { ok: tAfter === tPause, pausedTick: tPause, after250msTick: tAfter };
      continue;
    }

    const want =
      (s.ball.holder === 0 && s.players[0].chargePower < 55) ||
      (s.ball.flying && s.ball.target === 0 && Math.abs(s.tick - s.ball.arriveTick) <= 2);
    if (want && !held) { await page.keyboard.down('KeyA'); held = true; }
    if (!want && held) { await page.keyboard.up('KeyA'); held = false; }
    await page.waitForTimeout(30);
  }
  if (held) await page.keyboard.up('KeyA');

  const settled = await page.evaluate(() => window.__GAME_STATE__());
  await page.waitForTimeout(300);
  await page.screenshot({ path: join(root, 'logs/settlement.png') });

  // Verify settlement input lock using real key presses.
  const scoresBeforeLock = settled.players.map((p) => p.score);
  await page.keyboard.down('KeyA');
  await page.waitForTimeout(200);
  await page.keyboard.up('KeyA');
  const afterLock = await page.evaluate(() => window.__GAME_STATE__());
  const inputLocked =
    afterLock.phase === 'settlement' &&
    JSON.stringify(afterLock.players.map((p) => p.score)) === JSON.stringify(scoresBeforeLock);

  // Verify restart via real UI button clears scores and resets to playing.
  await page.click('#restart');
  await page.waitForFunction(
    () => {
      const s = window.__GAME_STATE__();
      return s.phase === 'playing' && s.players.every((p) => p.score === 0);
    },
    undefined,
    { timeout: 5000 },
  );
  const restarted = await page.evaluate(() => window.__GAME_STATE__());
  await page.close();

  return {
    url: '/reference/?seed=42&duration=10&players=4&humans=1',
    phase: settled.phase,
    winner: settled.winner,
    scores: scoresBeforeLock,
    bots: settled.players.map((p) => p.bot),
    judgements: Object.keys(judgements).sort(),
    events: Object.keys(events).sort(),
    pauseCheck,
    inputLocked,
    restartOk: restarted.phase === 'playing' && restarted.players.every((p) => p.score === 0),
    engineVersion,
    external: c.external,
    consoleErrors: c.consoleErrors,
    pageErrors: c.pageErrors,
  };
}

async function runSessionB() {
  // Real-keyboard high-skill mechanics in ?bots=0 pure-human mode:
  // 1) Intercept: P1 (KeyA) throws ~25-65 power (non-overload) toward P2
  //    (layer 1); P4 (KeyN, also layer 1) steals in the perfect window
  //    (dt in [-6, +6]).
  // 2) Rescue: overload throw (chargePower >= 95), another alive player
  //    presses inside the rescue window (|dt| <= 24).
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
  const c = attachCollectors(page);
  await page.goto(`${baseURL}/reference/?seed=42&duration=180&players=4&bots=0`);
  await page.waitForFunction(() => typeof window.__GAME_STATE__ === 'function');

  async function tap(code) {
    await page.keyboard.down(code);
    await page.waitForTimeout(30);
    await page.keyboard.up(code);
  }

  async function waitLaunched(fromId) {
    await page.waitForFunction(
      (id) => {
        const st = window.__GAME_STATE__();
        return st.ball.flying && st.ball.from === id;
      },
      fromId,
      { timeout: 5000, polling: 16 },
    );
    return page.evaluate(() => {
      const st = window.__GAME_STATE__();
      return {
        flying: st.ball.flying,
        overload: st.ball.overload,
        power: st.ball.power,
        target: st.ball.target,
        tick: st.tick,
        arriveTick: st.ball.arriveTick,
      };
    });
  }

  async function pressUntilResolved(code, launchTick) {
    await page.keyboard.down(code);
    try {
      await page.waitForFunction(
        (lt) => {
          const st = window.__GAME_STATE__();
          return !st.ball.flying || (st.lastJudgement && st.lastJudgement.tick >= lt);
        },
        launchTick,
        { timeout: 600, polling: 16 },
      );
    } catch { /* release cleanly below */ }
    await page.keyboard.up(code);
  }

  let interceptDetail = null;
  let rescueDetail = null;
  const judgements = {};
  const events = {};
  const attemptLog = [];
  let engineVersion = null;

  const t0 = Date.now();
  while (Date.now() - t0 < 90_000 && (!interceptDetail || !rescueDetail)) {
    const s = await page.evaluate(() => window.__GAME_STATE__());
    engineVersion = s.engineVersion;
    if (s.lastJudgement) {
      judgements[s.lastJudgement.kind] = true;
      if (s.lastJudgement.kind === 'intercept' && !interceptDetail) {
        interceptDetail = {
          player: s.lastJudgement.player,
          dtTicks: s.lastJudgement.dtTicks,
          closestApproach: +s.lastJudgement.closestApproach.toFixed(4),
          playerLayer: s.lastJudgement.playerLayer,
          targetLayer: s.lastJudgement.targetLayer,
        };
      }
      if (s.lastJudgement.kind === 'rescue' && !rescueDetail) {
        rescueDetail = {
          player: s.lastJudgement.player,
          dtTicks: s.lastJudgement.dtTicks,
          overload: s.lastJudgement.overload,
          closestApproach: +s.lastJudgement.closestApproach.toFixed(4),
        };
      }
    }
    for (const e of s.events) events[e.type] = true;
    if (s.phase !== 'playing') break;

    if (!interceptDetail) {
      if (s.ball.holder === 0) {
        // Short real hold (~15-50 power, safely below overload=90).
        await page.keyboard.down('KeyA');
        await page.waitForFunction(
          () => {
            const st = window.__GAME_STATE__();
            return st.ball.holder !== 0 || st.players[0].chargePower >= 15;
          },
          undefined,
          { timeout: 5000, polling: 16 },
        );
        await page.keyboard.up('KeyA');
        const launched = await waitLaunched(0);
        if (!launched.overload && launched.target === 1) {
          await page.waitForFunction(
            () => {
              const st = window.__GAME_STATE__();
              return !st.ball.flying || st.tick >= st.ball.arriveTick - 5;
            },
            undefined,
            { timeout: 5000, polling: 16 },
          );
          await pressUntilResolved('KeyN', launched.tick);
        }
        await page.waitForTimeout(180);
        const after = await page.evaluate(() => window.__GAME_STATE__().lastJudgement);
        attemptLog.push({ goal: 'intercept', launched, lastJudgement: after ? { player: after.player, kind: after.kind, dtTicks: after.dtTicks, closestApproach: +after.closestApproach.toFixed(3), blocked: after.blockedByObstacle, overload: after.overload } : null });
      } else if (s.ball.holder !== null) {
        // Pass quickly around to P1 (seat 0).
        const holder = s.ball.holder;
        const target = (holder + 1) % s.players.length;
        await page.keyboard.down(KEYS[holder]);
        await page.waitForTimeout(120);
        await page.keyboard.up(KEYS[holder]);
        const launched = await waitLaunched(holder);
        await page.waitForFunction(
          () => {
            const st = window.__GAME_STATE__();
            return !st.ball.flying || st.tick >= st.ball.arriveTick - 6;
          },
          undefined,
          { timeout: 5000, polling: 16 },
        );
        await pressUntilResolved(KEYS[target], launched.tick);
        await page.waitForTimeout(180);
      } else {
        await page.waitForTimeout(25);
      }
    } else if (!rescueDetail) {
      if (s.ball.holder !== null) {
        const holder = s.ball.holder;
        const rescuer = (holder + 2) % s.players.length;
        await page.keyboard.down(KEYS[holder]);
        await page.waitForFunction(
          (id) => {
            const st = window.__GAME_STATE__();
            return st.ball.holder !== id || st.players[id].chargePower >= 95;
          },
          holder,
          { timeout: 8000, polling: 16 },
        );
        await page.keyboard.up(KEYS[holder]);
        const launched = await waitLaunched(holder);
        await page.waitForFunction(
          () => {
            const st = window.__GAME_STATE__();
            return !st.ball.flying || st.tick >= st.ball.arriveTick - 12;
          },
          undefined,
          { timeout: 5000, polling: 16 },
        );
        await pressUntilResolved(KEYS[rescuer], launched.tick);
        await page.waitForTimeout(180);
        const after = await page.evaluate(() => window.__GAME_STATE__().lastJudgement);
        attemptLog.push({ goal: 'rescue', holder, rescuer, launched, lastJudgement: after ? { player: after.player, kind: after.kind, dtTicks: after.dtTicks, closestApproach: +after.closestApproach.toFixed(3), blocked: after.blockedByObstacle, overload: after.overload } : null });
      } else {
        await page.waitForTimeout(25);
      }
    }
  }

  const final = await page.evaluate(() => window.__GAME_STATE__());
  await page.close();

  return {
    url: '/reference/?seed=42&duration=180&players=4&bots=0',
    bots: final.players.map((p) => p.bot),
    judgements: Object.keys(judgements).sort(),
    events: Object.keys(events).sort(),
    interceptDetail,
    rescueDetail,
    attemptLog: attemptLog.slice(-6),
    scores: final.players.map((p) => p.score),
    engineVersion,
    external: c.external,
    consoleErrors: c.consoleErrors,
    pageErrors: c.pageErrors,
  };
}

let exitCode = 0;
try {
  const sessionA = await runSessionA();
  const sessionB = await runSessionB();
  const allJudgements = Array.from(new Set([...sessionA.judgements, ...sessionB.judgements])).sort();
  const allEvents = Array.from(new Set([...sessionA.events, ...sessionB.events])).sort();
  const external = [...sessionA.external, ...sessionB.external];
  const consoleErrors = [...sessionA.consoleErrors, ...sessionB.consoleErrors];
  const pageErrors = [...sessionA.pageErrors, ...sessionB.pageErrors];
  const pass =
    sessionA.phase === 'settlement' &&
    sessionA.pauseCheck.ok &&
    sessionA.inputLocked &&
    sessionA.restartOk &&
    !!sessionB.interceptDetail &&
    !!sessionB.rescueDetail &&
    /^2\./.test(String(sessionA.engineVersion)) &&
    external.length === 0 &&
    consoleErrors.length === 0 &&
    pageErrors.length === 0;

  const out = {
    generatedAt: new Date().toISOString(),
    method: 'real Chromium browser + physical keyboard events + read-only __GAME_STATE__ (no test hook)',
    engineVersion: sessionA.engineVersion,
    phase: sessionA.phase,
    winner: sessionA.winner,
    scores: sessionA.scores,
    bots: sessionA.bots,
    judgements: allJudgements,
    events: allEvents,
    sessionA_mainMatch: sessionA,
    sessionB_pureHumanMechanics: sessionB,
    external,
    consoleErrors,
    pageErrors,
    pass,
  };
  await writeFile(join(root, 'logs/agent-trial-run.json'), JSON.stringify(out, null, 2) + '\n');
  console.log(JSON.stringify(out, null, 2));
  if (!pass) exitCode = 1;
} finally {
  await browser.close();
  server.close();
}
process.exit(exitCode);
