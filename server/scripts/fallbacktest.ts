// Simulates failed daily builds against the real Worker code, with an in-memory KV and a fake clock.
// Run: node scripts/fallbacktest.ts <a saved chart set .json>
import { readFileSync } from 'node:fs';
import worker from '../src/index.ts';

const set = JSON.parse(readFileSync(process.argv[2], 'utf8'));
const RealDate = Date, T0 = RealDate.parse(set.date + 'T01:00:00Z');
let now = T0;
globalThis.Date = class extends RealDate {
  constructor(...a: any[]) { super(...((a.length ? a : [now]) as [any])); }
  static now() { return now; }
} as DateConstructor;

const kv = new Map<string, { v: string; exp: number }>();
const TT: any = {
  async get(k: string, type?: string) { const e = kv.get(k); if (!e || e.exp <= now) return null; return type === 'json' ? JSON.parse(e.v) : e.v; },
  async put(k: string, v: string, o?: { expirationTtl?: number }) { kv.set(k, { v, exp: o?.expirationTtl ? now + o.expirationTtl * 1000 : Infinity }); },
  async delete(k: string) { kv.delete(k); },
};
const env: any = { TT, COINGECKO_API_KEY: 'test', ADMIN_TOKEN: 'test' };
globalThis.fetch = (async () => new Response('down', { status: 503 })) as typeof fetch; // CoinGecko is down

const call = (path: string, body?: unknown) => worker.fetch(new Request('https://x' + path, {
  headers: { authorization: 'Bearer test' }, ...(body ? { method: 'POST', body: JSON.stringify(body) } : {}) }), env);

// State right after a good build
await TT.put(`set:${set.date}`, JSON.stringify(set), { expirationTtl: 3 * 86400 });
await TT.put('latest', set.date);
await TT.put('last', JSON.stringify(set));

let bad = 0;
const check = (what: string, ok: boolean, info: unknown) => { if (!ok) bad++; console.log(ok ? 'PASS' : 'FAIL', what, info); };
for (const days of [0, 1, 2, 4, 14]) {
  now = T0 + days * 864e5;
  if (days) { const r = await call('/admin/step'); check(`+${days}d build fails`, r.status === 500, r.status); }
  const t = await call('/today'), tj: any = await t.json();
  check(`+${days}d /today`, t.status === 200 && tj.date === set.date && tj.charts.length === 6, [t.status, tj.date ?? tj.error]);
  const p = await call('/practice'); check(`+${days}d /practice`, p.status === 200, p.status);
  const r = await call('/reveal', { date: set.date, mode: 'daily', i: 0, buy: 3, sell: 20 }); check(`+${days}d /reveal`, r.status === 200, r.status);
  const s = await call('/submit', { date: set.date, device: 'test-device-' + days, trades: Array(6).fill({ buy: 3, sell: 20 }) }); check(`+${days}d /submit`, s.status === 200, s.status);
}
console.log(bad ? `${bad} FAILED` : 'ALL PASS');
process.exit(bad ? 1 : 0);
