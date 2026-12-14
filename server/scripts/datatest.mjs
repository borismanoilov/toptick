// Data test: can we find enough good past charts per day on the Demo plan?
// Usage: node server/scripts/datatest.mjs [maxPools]   (reads key from server/.dev.vars)
// Saves raw responses in server/scripts/out/ so analysis can be re-run with --offline.
import fs from 'node:fs';
import path from 'node:path';

const ROOT = path.dirname(new URL(import.meta.url).pathname).replace(/^\/([A-Z]:)/, '$1');
const OUT = path.join(ROOT, 'out');
fs.mkdirSync(OUT, { recursive: true });
const OFFLINE = process.argv.includes('--offline');
const MAX = Number(process.argv.find((a) => /^\d+$/.test(a)) ?? 30);

const vars = fs.readFileSync(path.join(ROOT, '..', '.dev.vars'), 'utf8');
const KEY = (vars.match(/^COINGECKO_API_KEY=(.*)$/m)?.[1] ?? '').trim();
if (!OFFLINE && (!KEY || KEY === 'PASTE_KEY_HERE')) { console.error('No key in server/.dev.vars'); process.exit(1); }

const BASE = 'https://api.coingecko.com/api/v3';
let calls = 0;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function cg(p, file) {
  const f = path.join(OUT, file);
  if (OFFLINE) return JSON.parse(fs.readFileSync(f, 'utf8'));
  if (calls) await sleep(2200); // stay under 30/min
  calls++;
  const res = await fetch(BASE + p, { headers: { 'x-cg-demo-api-key': KEY, accept: 'application/json' } });
  const body = await res.text();
  if (!res.ok) throw new Error(`${res.status} on ${p}: ${body.slice(0, 200)}`);
  fs.writeFileSync(f, body);
  return JSON.parse(body);
}

const HIST = 20, PLAY = 60, WIN = HIST + PLAY;
const MIN_PLAY_VOL = 20_000;        // USD traded during the 60 play candles
const MAX_EMPTY = 0.25;             // share of zero-volume candles allowed
const BAD_NAME = /(nigg|fag|retard|hitler|nazi|rape|kike|porn|sex|cum|jew)/i;

function bestReturn(c) { // best buy then later sell, on closes of play part
  let minP = Infinity, best = -1;
  for (const k of c) { minP = Math.min(minP, k.c); best = Math.max(best, k.c / minP - 1); }
  return best;
}

function windows(candles) {
  const res = [];
  for (let s = 0; s + WIN <= candles.length; s += 5) {
    const w = candles.slice(s, s + WIN), play = w.slice(HIST);
    const vol = play.reduce((a, k) => a + k.v, 0);
    const empty = w.filter((k) => k.v === 0).length / WIN;
    const B = bestReturn(play);
    const end = play.at(-1).c / play[0].c - 1;
    if (vol >= MIN_PLAY_VOL && empty <= MAX_EMPTY && B >= 0.5) res.push({ s, B, end, vol });
  }
  return res;
}

const lists = [
  await cg('/onchain/networks/solana/trending_pools?page=1&duration=24h', 'trending.json'),
  await cg('/onchain/networks/solana/new_pools?page=1', 'new.json'),
];
const seen = new Set(), pools = [];
for (const l of lists) for (const p of l.data ?? []) {
  const a = p.attributes;
  if (seen.has(a.address)) continue; seen.add(a.address);
  pools.push({ addr: a.address, name: a.name, created: a.pool_created_at, vol24: Number(a.volume_usd?.h24 ?? 0), fdv: Number(a.fdv_usd ?? 0) });
}
console.log(`Candidate pools: ${pools.length} (trending + new). Checking up to ${MAX}, most 24h volume first.`);
pools.sort((a, b) => b.vol24 - a.vol24);

const rows = []; let printedSample = false;
for (const p of pools.slice(0, MAX)) {
  let j;
  try { j = await cg(`/onchain/networks/solana/pools/${p.addr}/ohlcv/minute?aggregate=1&limit=1000&currency=usd&include_empty_intervals=true`, `ohlcv_${p.addr}.json`); }
  catch (e) { console.log('  skip', p.name, e.message.slice(0, 80)); continue; }
  const list = j.data?.attributes?.ohlcv_list ?? [];
  const candles = list.map(([t, o, h, l, c, v]) => ({ t, o, h, l, c, v })).sort((a, b) => a.t - b.t);
  if (!printedSample && candles.length) {
    printedSample = true;
    console.log(`\nSample: ${j.meta?.base?.symbol ?? p.name} - ${candles.length} one-minute candles. Last 3:`);
    for (const k of candles.slice(-3)) console.log(`  ${new Date(k.t * 1000).toISOString()} o=${k.o.toPrecision(4)} h=${k.h.toPrecision(4)} l=${k.l.toPrecision(4)} c=${k.c.toPrecision(4)} vol=$${Math.round(k.v)}`);
    console.log('');
  }
  const w = windows(candles);
  rows.push({ sym: j.meta?.base?.symbol ?? p.name, badName: BAD_NAME.test(p.name), ageH: ((Date.now() - Date.parse(p.created)) / 36e5).toFixed(1), candles: candles.length, good: w.length, w });
}

console.log('symbol        age_h  candles  good_windows  sample(B / end)');
for (const r of rows) {
  const ex = r.w[Math.floor(r.w.length / 2)];
  console.log(`${r.sym.slice(0, 12).padEnd(13)} ${String(r.ageH).padStart(6)} ${String(r.candles).padStart(8)} ${String(r.good).padStart(13)}  ${ex ? `B=${(ex.B * 100).toFixed(0)}% end=${(ex.end * 100).toFixed(0)}%` : '-'}${r.badName ? '  [name filtered]' : ''}`);
}
const usable = rows.filter((r) => r.good > 0 && !r.badName);
const ends = usable.map((r) => r.w[Math.floor(r.w.length / 2)].end);
console.log(`\nPools with >=1 good window: ${usable.length}/${rows.length}. API calls used: ${calls}.`);
console.log(`Outcome mix (one window per pool): down<=-30%: ${ends.filter((e) => e <= -0.3).length}, flat: ${ends.filter((e) => e > -0.3 && e < 0.5).length}, up>=+50%: ${ends.filter((e) => e >= 0.5).length}`);
fs.writeFileSync(path.join(OUT, 'summary.json'), JSON.stringify(rows, null, 1));
