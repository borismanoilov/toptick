// TOP TICK Worker: builds the daily chart set from CoinGecko onchain data and serves it.
// The CoinGecko key only lives here (Worker secret). The app never calls CoinGecko.
import { ASSET_LINKS, ICON_PNG } from './identity.ts';
import { score, points, randomTotals, distribution } from './score.ts';
import { HIST, PLAY, bestReturn } from './picker.ts';
import { findStretches, pickDaily, pickPractice, type Candle, type PoolInfo, type Stretch, WIN, STEP_S, PRE } from './picker.ts';

export interface Env { TT: KVNamespace; COINGECKO_API_KEY: string; ADMIN_TOKEN: string }

const CG = 'https://api.coingecko.com/api/v3/onchain/networks/solana';
const BATCH = 6;            // pools per cron run (keeps each run small; cron runs every 10 min)
const TRENDING_MAX = 20, WATCH_MAX = 14, LIB_MAX = 8;
type Ref = PoolInfo & { start?: number }; // start set = library crash ref (re-pull that exact time range)
type Job = { date: string; queue: Ref[]; found: Stretch[]; calls: number };
type TokenInfo = { name: string; symbol: string; image: string | null };

const LAUNCH = '2026-12-14';
const dayNumber = (d: string) => Math.round((Date.parse(d) - Date.parse(LAUNCH)) / 864e5) + 1;
const today = () => new Date().toISOString().slice(0, 10);
const dayShift = (d: string, n: number) => new Date(Date.parse(d) + n * 864e5).toISOString().slice(0, 10);
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function cg(env: Env, path: string) {
  const res = await fetch(CG + path, { headers: { 'x-cg-demo-api-key': env.COINGECKO_API_KEY, accept: 'application/json' } });
  if (!res.ok) throw new Error(`CoinGecko ${res.status} ${path.split('?')[0]}`);
  return res.json<any>();
}

function poolInfo(a: any, base?: any): PoolInfo {
  const price = Number(a.base_token_price_usd), fdv = Number(a.fdv_usd);
  return {
    pool: a.address, token: base?.address ?? '', symbol: base?.symbol ?? a.name?.split(' / ')[0] ?? '?', name: base?.name ?? a.name ?? '?',
    createdAt: Math.floor(Date.parse(a.pool_created_at) / 1000), supply: price > 0 && fdv > 0 ? fdv / price : null,
  };
}

async function candles(env: Env, ref: Ref) {
  const q = ref.start
    ? `limit=${WIN + PRE + 10}&before_timestamp=${ref.start + (WIN + 5) * STEP_S}`
    : 'limit=1000';
  const j = await cg(env, `/pools/${ref.pool}/ohlcv/minute?aggregate=1&currency=usd&include_empty_intervals=true&${q}`);
  const base = j.meta?.base ?? {};
  const list: Candle[] = (j.data?.attributes?.ohlcv_list ?? []).map(([t, o, h, l, c, v]: number[]) => ({ t, o, h, l, c, v })).sort((a: Candle, b: Candle) => a.t - b.t);
  return { list, base };
}

/** Step 1 of a day: list pools, remember today's new pools for later revisits, queue everything. */
async function startJob(env: Env, date: string): Promise<Job> {
  const trending = await cg(env, '/trending_pools?page=1&duration=24h');
  await sleep(2200);
  const fresh = [...(await cg(env, '/new_pools?page=1')).data, ...(await sleep(2200), (await cg(env, '/new_pools?page=2')).data)];
  await env.TT.put(`watch:${date}`, JSON.stringify(fresh.map((p: any) => poolInfo(p.attributes))), { expirationTtl: 8 * 86400 });

  const queue: Ref[] = [];
  const add = (r: Ref) => { if (!queue.some((q) => q.pool === r.pool && q.start === r.start)) queue.push(r); };
  // Crash library first (scarce), then pools that were new 1-3 days ago (many have since fallen), then trending.
  const lib: Ref[] = (await env.TT.get('lib', 'json')) ?? [];
  lib.filter((r) => r.start! > Date.now() / 1000 - 12 * 86400).slice(-LIB_MAX).forEach(add);
  const watched: PoolInfo[] = [];
  for (const d of [1, 2, 3]) watched.push(...((await env.TT.get(`watch:${dayShift(date, -d)}`, 'json')) as PoolInfo[] ?? []));
  watched.slice(0, WATCH_MAX).forEach(add);
  trending.data.slice(0, TRENDING_MAX).map((p: any) => poolInfo(p.attributes)).forEach(add);
  return { date, queue, found: [], calls: 3 };
}

/** One cron run: process a batch, or finish the day's set when the queue is empty. */
async function step(env: Env): Promise<string> {
  const date = today();
  if (await env.TT.get(`set:${date}`)) return 'set exists';
  let job: Job | null = await env.TT.get('job', 'json');
  if (!job || job.date !== date) { job = await startJob(env, date); await env.TT.put('job', JSON.stringify(job)); return `started, ${job.queue.length} queued`; }

  for (const ref of job.queue.splice(0, BATCH)) {
    await sleep(2200); // stay well under 30 calls/min
    try {
      const { list, base } = await candles(env, ref);
      job.calls++;
      const info: PoolInfo = { ...ref, token: base.address ?? ref.token, symbol: base.symbol ?? ref.symbol, name: base.name ?? ref.name };
      let s = findStretches(info, list, ref.start ? 1 : 3);
      if (ref.start) s = s.filter((x) => Math.abs(x.start - ref.start!) < WIN * STEP_S).slice(0, 3);
      else s = s.filter((_, i) => i % 3 === 0).slice(-10); // keep stored job small
      job.found.push(...s);
    } catch (e) { console.log('skip', ref.pool, String(e)); }
  }
  if (job.queue.length) { await env.TT.put('job', JSON.stringify(job)); return `${job.queue.length} left`; }

  // Finish: pick, save, grow the crash library.
  const used = new Set<string>((await env.TT.get('used', 'json')) ?? []);
  const daily = pickDaily(job.found, date, 6, used);
  if (daily.length < 6) throw new Error(`only ${daily.length} daily charts; keeping last set`);
  const practice = pickPractice(job.found, daily, date);
  let tokens: Record<string, TokenInfo> = {};
  try { tokens = await tokenInfo(env, [...daily, ...practice].map((s) => s.token)); job.calls += 2; } catch (e) { console.log('token info', String(e)); }
  const built = JSON.stringify({ date, builtAt: Date.now(), daily, practice, tokens });
  await env.TT.put('last', built); // never expires: served for as long as new days fail to build
  await env.TT.put(`set:${date}`, built, { expirationTtl: 3 * 86400 });
  await env.TT.put('latest', date);
  await env.TT.put('used', JSON.stringify([...used, ...daily.map((s) => s.id)].slice(-60)));
  const lib: Ref[] = (await env.TT.get('lib', 'json')) ?? [];
  for (const s of job.found.filter((x) => x.kind === 'down'))
    if (!lib.some((r) => r.token === s.token && Math.abs(r.start! - s.start) < WIN * STEP_S))
      lib.push({ pool: s.pool, token: s.token, symbol: s.symbol, name: s.name, createdAt: s.createdAt, supply: s.supply, start: s.start });
  await env.TT.put('lib', JSON.stringify(lib.slice(-40)));
  await env.TT.delete('job');
  return `built ${date}: ${daily.map((s) => s.kind).join(',')} + ${practice.length} practice, ${job.calls} calls`;
}

/** Name, ticker and image for each token, cached in KV for 30 days. Up to 30 addresses per call. */
async function tokenInfo(env: Env, addrs: string[]) {
  const out: Record<string, TokenInfo> = {};
  const need: string[] = [];
  for (const a of [...new Set(addrs)]) {
    const hit = (await env.TT.get(`tok:${a}`, 'json')) as TokenInfo | null;
    if (hit) out[a] = hit; else need.push(a);
  }
  for (let i = 0; i < need.length; i += 30) {
    await sleep(2200);
    const j = await cg(env, `/tokens/multi/${need.slice(i, i + 30).join(',')}`);
    for (const d of j.data ?? []) {
      const a = d.attributes;
      const t: TokenInfo = { name: a.name, symbol: a.symbol, image: /^https:\/\//.test(a.image_url ?? '') ? a.image_url : null };
      out[a.address] = t;
      await env.TT.put(`tok:${a.address}`, JSON.stringify(t), { expirationTtl: 30 * 86400 });
    }
  }
  return out;
}

// What the app gets during play: no pool, token, symbol or name (those come at the reveal).
const hide = (s: Stretch, i: number) => ({ i, candles: s.candles, pre: s.pre ?? [], supply: s.supply, ageMin: s.createdAt > 1e9 && s.start - s.createdAt < 365 * 86400 ? Math.max(0, Math.round((s.start - s.createdAt) / 60)) : null });

type DaySet = { date: string; daily: Stretch[]; practice: Stretch[]; tokens?: Record<string, TokenInfo> };

/** Today's set, or the last good one if today's is not built (yet). */
async function currentSet(env: Env): Promise<DaySet | null> {
  return (await env.TT.get(`set:${today()}`, 'json')) ?? (await env.TT.get('last', 'json'));
}

/** The set for a given date. The last good set stays playable after its dated copy expires. */
async function setFor(env: Env, date: unknown): Promise<DaySet | null> {
  const set: DaySet | null = await env.TT.get(`set:${date}`, 'json');
  if (set) return set;
  const last: DaySet | null = await env.TT.get('last', 'json');
  return last?.date === date ? last : null;
}


const saveMessage = (date: string, device: string, total: number) => `TOP TICK #${dayNumber(date)}\n${date}\nSCORE ${total}/600\nDEVICE ${device}`;
const B58 = '123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz';
function b58(s: string) {
  let n = 0n;
  for (const c of s) { const v = B58.indexOf(c); if (v < 0) throw new Error('b58'); n = n * 58n + BigInt(v); }
  const out: number[] = [];
  while (n > 0n) { out.unshift(Number(n & 255n)); n >>= 8n; }
  for (const c of s) { if (c !== '1') break; out.unshift(0); }
  return Uint8Array.from(out);
}
const eq = (a: Uint8Array, b: Uint8Array) => a.length === b.length && a.every((x, i) => x === b[i]);
const json = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status, headers: { 'content-type': 'application/json', 'access-control-allow-origin': '*' } });

export default {
  async scheduled(_c: ScheduledController, env: Env, ctx: ExecutionContext) {
    ctx.waitUntil(step(env).then((m) => console.log(m), (e) => console.log('job error', String(e))));
  },
  async fetch(req: Request, env: Env): Promise<Response> {
    const url = new URL(req.url);
    const admin = req.headers.get('authorization') === `Bearer ${env.ADMIN_TOKEN}` && !!env.ADMIN_TOKEN;
    if (url.pathname === '/today' || url.pathname === '/practice') {
      const set = await currentSet(env);
      if (!set) return json({ error: 'no charts yet' }, 503);
      const list = url.pathname === '/today' ? set.daily : set.practice;
      return json({ date: set.date, day: dayNumber(set.date), attribution: 'Data by CoinGecko', charts: list.map(hide) });
    }
    if (url.pathname === '/reveal' && req.method === 'POST') {
      // body: { date, mode: "daily" | "practice", i, buy, sell }  (buy/sell = play candle index or null)
      const b: any = await req.json().catch(() => null);
      if (!b || typeof b.i !== 'number') return json({ error: 'bad request' }, 400);
      const set = await setFor(env, b.date);
      const s = set?.[b.mode === 'practice' ? 'practice' : 'daily']?.[b.i];
      if (!s) return json({ error: 'chart not found' }, 404);
      const num = (v: unknown) => (typeof v === 'number' && Number.isInteger(v) ? v : null);
      const tok = set?.tokens?.[s.token];
      return json({
        ...score(s.candles, { buy: num(b.buy), sell: num(b.sell) }),
        symbol: tok?.symbol ?? s.symbol, name: tok?.name ?? s.name, image: tok?.image ?? null, attribution: 'Data by CoinGecko',
      });
    }
    if (url.pathname === '/submit' && req.method === 'POST') {
      // body: { date, device, trades: [{buy, sell}] x6 }. Points are recomputed here; one score per device per day.
      const b: any = await req.json().catch(() => null);
      const set = b ? await setFor(env, b.date) : null;
      if (!set || typeof b.device !== 'string' || !/^[a-z0-9-]{8,64}$/i.test(b.device) || !Array.isArray(b.trades) || b.trades.length !== set.daily.length)
        return json({ error: 'bad request' }, 400);
      const num = (v: unknown) => (typeof v === 'number' && Number.isInteger(v) ? v : null);
      const pts = set.daily.map((s, i) => {
        const play = s.candles.slice(HIST, HIST + PLAY);
        return points(play, bestReturn(play), play[PLAY - 1].c / play[0].c - 1, { buy: num(b.trades[i]?.buy), sell: num(b.trades[i]?.sell) }).points;
      });
      const total = pts.reduce((a, x) => a + x, 0);
      const key = `scores:${b.date}`;
      const scores: Record<string, number> = (await env.TT.get(key, 'json')) ?? {};
      if (!(b.device in scores)) { scores[b.device] = total; await env.TT.put(key, JSON.stringify(scores), { expirationTtl: 30 * 86400 }); }
      const mine = scores[b.device]; // first submission of the day counts
      const real = Object.values(scores);
      let totals = real, source = 'players';
      if (real.length < 30) {
        source = 'random';
        totals = (await env.TT.get(`rand:${b.date}`, 'json')) as number[] | null ?? [];
        if (!totals.length) { totals = randomTotals(set.daily.map((s) => s.candles), b.date); await env.TT.put(`rand:${b.date}`, JSON.stringify(totals), { expirationTtl: 3 * 86400 }); }
      }
      return json({ total: mine, points: pts, source, players: real.length, sign: saveMessage(b.date, b.device, mine), ...distribution(totals, mine) });
    }
    if (url.pathname === '/save' && req.method === 'POST') {
      // body: { date, device, address (base58), signed (base64: message bytes + 64-byte ed25519 signature, or signature alone) }
      const b: any = await req.json().catch(() => null);
      if (!b || typeof b.device !== 'string' || typeof b.address !== 'string' || typeof b.signed !== 'string') return json({ error: 'bad request' }, 400);
      const total = ((await env.TT.get(`scores:${b.date}`, 'json')) as Record<string, number> | null)?.[b.device];
      if (total === undefined) return json({ error: 'no score' }, 404);
      const msg = new TextEncoder().encode(saveMessage(b.date, b.device, total));
      let pub: Uint8Array, signed: Uint8Array;
      try { pub = b58(b.address); signed = Uint8Array.from(atob(b.signed), (c) => c.charCodeAt(0)); } catch { return json({ error: 'bad encoding' }, 400); }
      if (pub.length !== 32 || signed.length < 64) return json({ error: 'bad encoding' }, 400);
      const sig = signed.slice(signed.length - 64);
      if (signed.length > 64 && !eq(signed.slice(0, signed.length - 64), msg)) return json({ error: 'message mismatch' }, 400);
      const key = await crypto.subtle.importKey('raw', pub as BufferSource, { name: 'Ed25519' }, false, ['verify']);
      if (!(await crypto.subtle.verify({ name: 'Ed25519' }, key, sig as BufferSource, msg as BufferSource))) return json({ error: 'bad signature' }, 401);
      const k = `saved:${b.date}`;
      const saved: Record<string, { device: string; total: number }> = (await env.TT.get(k, 'json')) ?? {};
      if (!saved[b.address]) { saved[b.address] = { device: b.device, total }; await env.TT.put(k, JSON.stringify(saved), { expirationTtl: 60 * 86400 }); }
      return json({ ok: true, address: b.address, total: saved[b.address].total });
    }
    if (url.pathname === '/admin/step' && admin) {
      try { return json({ ok: true, msg: await step(env) }); } catch (e) { return json({ ok: false, msg: String(e) }, 500); }
    }
    if (url.pathname === '/admin/seed' && admin && req.method === 'POST') {
      const add: Ref[] = await req.json(); const lib: Ref[] = (await env.TT.get('lib', 'json')) ?? [];
      for (const r of add) if (!lib.some((x) => x.token === r.token && x.start === r.start)) lib.push(r);
      await env.TT.put('lib', JSON.stringify(lib)); return json({ ok: true, lib: lib.length });
    }
    if (url.pathname === '/.well-known/assetlinks.json') return json(ASSET_LINKS);
    if (url.pathname === '/icon.png') return new Response(Uint8Array.from(atob(ICON_PNG), (c) => c.charCodeAt(0)), { headers: { 'content-type': 'image/png', 'cache-control': 'public, max-age=86400' } });
    if (url.pathname === '/') return json({ ok: true, name: 'toptick', data: 'CoinGecko' });
    return json({ error: 'not found' }, 404);
  },
} satisfies ExportedHandler<Env>;
