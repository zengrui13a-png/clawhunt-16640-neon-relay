import { chromium } from '@playwright/test';
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join } from 'node:path';
const root = process.cwd();
const types = {'.html':'text/html','.js':'text/javascript','.ico':'image/x-icon','.json':'application/json'};
const server = createServer(async (req,res)=>{
  let rel = req.url.split('?')[0]; if (rel.endsWith('/')) rel += 'index.html';
  try { const body = await readFile(join(root, rel.replace(/^\//,'')));
    res.writeHead(200, {'content-type': types[extname(rel)]||'application/octet-stream'}); res.end(body);
  } catch { res.writeHead(404); res.end('nf'); }
});
await new Promise(r=>server.listen(0,'127.0.0.1',r));
const port = server.address().port;
const browser = await chromium.launch({args:['--no-sandbox','--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader']});
const page = await browser.newPage({viewport:{width:1280,height:720}});
const external=[], consoleErrors=[], pageErrors=[];
page.on('request',r=>{const u=new URL(r.url()); if(!['127.0.0.1','localhost'].includes(u.hostname)&&u.protocol.startsWith('http')) external.push(r.url());});
page.on('console',m=>{if(m.type()==='error')consoleErrors.push(m.text());});
page.on('pageerror',e=>pageErrors.push(String(e)));
// Agent plays seat 1 (key A) vs 3 bots, 20s match, seed 42.
await page.goto(`http://127.0.0.1:${port}/reference/?seed=42&duration=10&players=4&humans=1`);
await page.waitForFunction(()=>typeof window.__GAME_STATE__==='function');
const seen = {judgements:{}, events:{}, engineVersion:null};
let held=false;
const t0=Date.now();
while (Date.now()-t0 < 100000) {
  const s = await page.evaluate(()=>window.__GAME_STATE__());
  seen.engineVersion = s.engineVersion;
  if (s.lastJudgement) seen.judgements[s.lastJudgement.kind]=true;
  for (const e of s.events) seen.events[e.type]=true;
  if (s.phase==='settlement') break;
  // Simple agent policy: hold to charge when holder, press on arrival.
  const want = (s.ball.holder===0 && s.players[0].chargePower<55) ||
    (s.ball.flying && s.ball.target===0 && Math.abs(s.tick-s.ball.arriveTick)<=2);
  if (want && !held) { await page.keyboard.down('KeyA'); held=true; }
  if (!want && held) { await page.keyboard.up('KeyA'); held=false; }
  await page.waitForTimeout(50);
}
if (held) await page.keyboard.up('KeyA');
const final = await page.evaluate(()=>window.__GAME_STATE__());
await page.waitForTimeout(400);
await page.screenshot({path:'logs/settlement.png'});
console.log(JSON.stringify({phase:final.phase,winner:final.winner,
  scores:final.players.map(p=>p.score),bots:final.players.map(p=>p.bot),
  judgements:Object.keys(seen.judgements),events:Object.keys(seen.events),
  engineVersion:seen.engineVersion,external,consoleErrors,pageErrors},null,2));
await browser.close(); server.close();
