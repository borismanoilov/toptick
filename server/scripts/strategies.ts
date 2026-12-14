// Offline: average points of simple rule-based strategies. Each decision uses only candles already shown.
import fs from 'node:fs';
import { findStretches, HIST, PLAY, type Candle, type Stretch } from '../src/picker.ts';
import { score } from '../src/score.ts';
const dir = new URL('./out/', import.meta.url);
const all: Stretch[] = [];
for (const f of fs.readdirSync(dir).filter((f) => f.startsWith('ohlcv_'))) {
  const j = JSON.parse(fs.readFileSync(new URL(f, dir), 'utf8'));
  const c: Candle[] = (j.data?.attributes?.ohlcv_list ?? []).map(([t, o, h, l, c, v]: number[]) => ({ t, o, h, l, c, v })).sort((a: Candle, b: Candle) => a.t - b.t);
  all.push(...findStretches({ pool: f, token: f, symbol: '?', name: '', createdAt: 0, supply: null }, c, 10));
}
let seed = 11; const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
const ma = (c: Candle[], i: number) => { let s = 0; for (let k = i - 9; k <= i; k++) s += c[k].c; return s / 10; }; // i = index in full window, needs i >= 9

type T = { buy: number | null; sell: number | null };
const strategies: Record<string, (c: Candle[]) => T> = {
  'a) random buy, random later sell': () => { const b = Math.floor(rnd() * (PLAY - 1)); return { buy: b, sell: b + 1 + Math.floor(rnd() * (PLAY - 1 - b)) }; },
  'b) buy close > MA10, sell close < MA10': (c) => {
    let buy: number | null = null;
    for (let j = 0; j < PLAY; j++) {
      const i = HIST + j, above = c[i].c > ma(c, i);
      if (buy === null && above) buy = j;
      else if (buy !== null && !above) return { buy, sell: j };
    }
    return { buy, sell: buy === null ? null : PLAY - 1 };
  },
  'c) buy at start, sell 15% off top': (c) => {
    let top = c[HIST].c;
    for (let j = 1; j < PLAY; j++) { const x = c[HIST + j].c; top = Math.max(top, x); if (x <= top * 0.85) return { buy: 0, sell: j }; }
    return { buy: 0, sell: PLAY - 1 };
  },
};
console.log(`${all.length} stored stretches (down ${all.filter((s) => s.kind === 'down').length}, flat ${all.filter((s) => s.kind === 'flat').length}, up ${all.filter((s) => s.kind === 'up').length})`);
for (const [name, f] of Object.entries(strategies)) {
  const reps = name.startsWith('a)') ? 50 : 1;
  const by: Record<string, number[]> = { down: [], flat: [], up: [] };
  for (const s of all) for (let r = 0; r < reps; r++) by[s.kind].push(score(s.candles, f(s.candles)).points);
  const avg = (a: number[]) => a.reduce((x, y) => x + y, 0) / Math.max(1, a.length);
  const allPts = [...by.down, ...by.flat, ...by.up];
  console.log(`${name.padEnd(40)} avg ${avg(allPts).toFixed(1).padStart(5)} | down ${avg(by.down).toFixed(0).padStart(3)} flat ${avg(by.flat).toFixed(0).padStart(3)} up ${avg(by.up).toFixed(0).padStart(3)} | per day (2/2/2 mix) ~${Math.round(2 * (avg(by.down) + avg(by.flat) + avg(by.up)))}`);
}
