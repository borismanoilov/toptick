// Offline: how do points and tags fall on real stretches for a few simple player styles?
import fs from 'node:fs';
import { findStretches, type Candle } from '../src/picker.ts';
import { score } from '../src/score.ts';
const dir = new URL('./out/', import.meta.url);
const all = [];
for (const f of fs.readdirSync(dir).filter((f) => f.startsWith('ohlcv_'))) {
  const j = JSON.parse(fs.readFileSync(new URL(f, dir), 'utf8'));
  const c: Candle[] = (j.data?.attributes?.ohlcv_list ?? []).map(([t, o, h, l, c, v]: number[]) => ({ t, o, h, l, c, v })).sort((a: Candle, b: Candle) => a.t - b.t);
  all.push(...findStretches({ pool: f, token: f, symbol: j.meta?.base?.symbol ?? '?', name: '', createdAt: 0, supply: null }, c, 10));
}
let seed = 7; const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
const styles: Record<string, () => { buy: number | null; sell: number | null }> = {
  'buy start, hold': () => ({ buy: 0, sell: null }),
  'random in/out': () => { const b = Math.floor(rnd() * 50); return { buy: b, sell: b + 1 + Math.floor(rnd() * (59 - b)) }; },
  'quick flip (5)': () => { const b = Math.floor(rnd() * 50); return { buy: b, sell: b + 5 }; },
  'skip': () => ({ buy: null, sell: null }),
};
console.log(`${all.length} stretches`);
for (const [name, f] of Object.entries(styles)) {
  const counts: Record<string, number> = {}; let pts = 0;
  for (const s of all) { const r = score(s.candles, f()); counts[r.callout] = (counts[r.callout] ?? 0) + 1; pts += r.points; }
  console.log(`${name.padEnd(16)} avg ${(pts / all.length).toFixed(0).padStart(3)}  ` + Object.entries(counts).sort((a, b) => b[1] - a[1]).map(([k, v]) => `${k} ${Math.round((100 * v) / all.length)}%`).join(', '));
}
const tags: Record<string, number> = {};
for (const s of all) { const t = score(s.candles, { buy: null, sell: null }).tag; tags[t] = (tags[t] ?? 0) + 1; }
console.log('tags:', Object.entries(tags).sort((a, b) => b[1] - a[1]).map(([k, v]) => `${k} ${v}`).join(', '));
for (const k of ['down', 'flat', 'up']) {
  const s = all.filter((x) => x.kind === k); if (!s.length) continue;
  const hold = s.reduce((a, x) => a + score(x.candles, { buy: 0, sell: null }).points, 0) / s.length;
  const skip = s.reduce((a, x) => a + score(x.candles, { buy: null, sell: null }).points, 0) / s.length;
  console.log(`${k.padEnd(5)} n=${String(s.length).padStart(3)}  buy-start-hold avg ${hold.toFixed(0)}  skip avg ${skip.toFixed(0)}`);
}
