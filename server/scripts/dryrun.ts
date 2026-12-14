// Offline: run the picker on saved CoinGecko responses in scripts/out (no API calls).
// Usage: node scripts/dryrun.ts [date]
import fs from 'node:fs';
import { findStretches, pickDaily, pickPractice, type PoolInfo, type Candle } from '../src/picker.ts';

const dir = new URL('./out/', import.meta.url);
const read = (f: string) => JSON.parse(fs.readFileSync(new URL(f, dir), 'utf8'));
const info = new Map<string, any>();
for (const f of ['trending.json', 'new.json']) for (const p of read(f).data ?? []) info.set(p.attributes.address, p.attributes);

const all = [];
for (const f of fs.readdirSync(dir).filter((f) => f.startsWith('ohlcv_'))) {
  const j = read(f), pool = f.slice(6, -5), a = info.get(pool) ?? {};
  const base = j.meta?.base ?? {};
  const price = Number(a.base_token_price_usd), fdv = Number(a.fdv_usd);
  const pi: PoolInfo = { pool, token: base.address ?? pool, symbol: base.symbol ?? '?', name: base.name ?? a.name ?? '?',
    createdAt: Date.parse(a.pool_created_at) / 1000, supply: price > 0 && fdv > 0 ? fdv / price : null };
  const candles: Candle[] = (j.data?.attributes?.ohlcv_list ?? []).map(([t, o, h, l, c, v]: number[]) => ({ t, o, h, l, c, v })).sort((x: Candle, y: Candle) => x.t - y.t);
  all.push(...findStretches(pi, candles, 1));
}
const count = (k: string) => all.filter((s) => s.kind === k).length;
console.log(`stretches (every start minute): ${all.length}  down ${count('down')}  flat ${count('flat')}  up ${count('up')}`);
const date = process.argv[2] ?? new Date().toISOString().slice(0, 10);
const daily = pickDaily(all, date);
console.log(`\nDaily ${date}:`);
for (const s of daily) console.log(`  ${s.symbol.padEnd(11)} ${s.kind.padEnd(5)} B=${(s.B * 100).toFixed(0)}%  end=${(s.end * 100).toFixed(0)}%  ${new Date(s.start * 1000).toISOString().slice(11, 16)}Z`);
const prac = pickPractice(all, daily, date);
const pk = (k: string) => prac.filter((s) => s.kind === k).length;
console.log(`\nPractice: ${prac.length} stretches, ${new Set(prac.map((s) => s.token)).size} tokens, down ${pk('down')} flat ${pk('flat')} up ${pk('up')}`);
// Crash refs to seed the Worker library: all non-overlapping crashes, pool info only (candles are re-pulled daily)
const seedFile = new URL("crash-seed.json", dir); const crashes: any[] = fs.existsSync(seedFile) ? JSON.parse(fs.readFileSync(seedFile, "utf8")) : []; for (const s of all.filter((s) => s.kind === "down")) if (!crashes.some((c) => c.token === s.token && Math.abs(c.start - s.start) < 80 * 60)) crashes.push({ pool: s.pool, token: s.token, symbol: s.symbol, name: s.name, createdAt: s.createdAt, supply: s.supply, start: s.start });
fs.writeFileSync(new URL('crash-seed.json', dir), JSON.stringify(crashes));
console.log(`\nCrash refs saved for seeding: ${crashes.length}`);
